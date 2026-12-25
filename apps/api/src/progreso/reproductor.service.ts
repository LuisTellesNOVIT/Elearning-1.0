import { Inject, Injectable, Logger } from '@nestjs/common';
import { BaseDatos } from '../base-datos/base-datos.js';
import {
  FIRMA_CONTENIDO_SCORM,
  type FirmaContenidoScorm,
} from '../cursos/gestion/contenido-scorm.js';
import type { Lector } from '../cursos/catalogo/visibilidad.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
  VIGENCIA_URL_SEGUNDOS,
} from '../infraestructura/archivos/almacen-archivos.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { permiteReinicioPrueba } from '../matricula/permite-reinicio.js';
import { ArchivosMuestra, urlWebDeVideo } from '../infraestructura/archivos/muestras.js';
import { abrirLeccion } from './acceso-leccion.js';
import type { ProgresoLeccionRespuesta, ReproducirRespuesta } from './progreso.dto.js';

const ETIQUETA_IDIOMA: Readonly<Record<string, string>> = { es: 'Español', qu: 'Quechua' };
/** Español primero; la interfaz sigue en español (decisión #47). */
const ORDEN_IDIOMA: Readonly<Record<string, number>> = { es: 0, qu: 1 };

export function respuestaProgreso(
  p: {
    estado: string;
    posicion_seg: number;
    pct_visto: unknown;
    completada_en: Date | null;
  },
  tipo: string,
): ProgresoLeccionRespuesta {
  return {
    estado: p.estado,
    posicion_seg: p.posicion_seg,
    pct_visto: Number(p.pct_visto),
    completada_en: p.completada_en?.toISOString() ?? null,
    enlace_abierto: tipo === 'enlace' && p.completada_en !== null,
  };
}

/**
 * GET /lecciones/{id}/reproducir (07 §4, propuesta de P-81 #159): lo que necesita el reproductor
 * para cada tipo de lección, con URL firmadas de 15 minutos (03 §1). Video: MP4 y subtítulos (la
 * lista HLS de RN-CUR-07 espera a #161); PDF y presentación: el archivo; SCORM: el punto de entrada
 * en el mismo origen y su estado guardado (RN-CUR-10); texto y enlace: su contenido. Además, los
 * materiales de la lección, mi progreso y la lección anterior y siguiente del temario.
 */
@Injectable()
export class ReproductorService {
  private readonly logger = new Logger('ReproductorService');

  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    private readonly muestras: ArchivosMuestra,
    @Inject(FIRMA_CONTENIDO_SCORM) private readonly firmaScorm: FirmaContenidoScorm,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async reproducir(lector: Lector, leccionId: string): Promise<ReproducirRespuesta> {
    const datos = await this.bd.conAlcance(lector.alcance, async (tx) => {
      const abierta = await abrirLeccion(tx, lector, leccionId, {
        vistaPrevia: true,
        tras_reinicio: permiteReinicioPrueba(this.config),
      });
      const l = await tx.leccion.findUniqueOrThrow({
        where: { id: abierta.leccion.id },
        select: {
          id: true,
          titulo: true,
          tipo: true,
          duracion_min: true,
          contenido_texto: true,
          url: true,
          permite_offline: true,
          recurso: {
            select: {
              s3_key: true,
              bytes: true,
              nombre: true,
              mime: true,
              tipo: true,
              duracion_seg: true,
              subtitulos: {
                select: { idioma: true, vtt_key: true, transcripcion: true },
              },
              paquetes: {
                where: { estado: 'listo' },
                orderBy: { creado_en: 'desc' },
                take: 1,
                select: { id: true, version_scorm: true, punto_entrada: true },
              },
            },
          },
          materiales: {
            orderBy: { orden: 'asc' },
            select: {
              id: true,
              nombre: true,
              recurso: { select: { s3_key: true, mime: true, bytes: true } },
            },
          },
        },
      });
      const m = abierta.matricula;
      const progreso =
        m === null
          ? null
          : await tx.progresoLeccion.findUnique({
              where: { matricula_id_leccion_id: { matricula_id: m.id, leccion_id: l.id } },
              select: { estado: true, posicion_seg: true, pct_visto: true, completada_en: true },
            });
      const ejecucion =
        m === null || l.tipo !== 'scorm'
          ? null
          : await tx.scormEjecucion.findUnique({
              where: { matricula_id_leccion_id: { matricula_id: m.id, leccion_id: l.id } },
              select: {
                lesson_location: true,
                suspend_data: true,
                completion_status: true,
                success_status: true,
                score_raw: true,
                total_time: true,
              },
            });
      const orden = await tx.leccion.findMany({
        where: { modulo: { curso_id: abierta.curso.id } },
        orderBy: [{ modulo: { orden: 'asc' } }, { orden: 'asc' }],
        select: { id: true },
      });
      const i = orden.findIndex((x) => x.id === l.id);
      return {
        abierta,
        l,
        progreso,
        ejecucion,
        anterior: i > 0 ? (orden[i - 1]?.id ?? null) : null,
        siguiente: i >= 0 ? (orden[i + 1]?.id ?? null) : null,
      };
    });

    const { abierta, l, progreso, ejecucion } = datos;
    const firmar = async (clave: string) => {
      await this.muestras.asegurar(clave);
      return this.almacen.urlFirmada(clave, VIGENCIA_URL_SEGUNDOS);
    };
    /** El texto viaja con la lección: el almacenamiento es otro dominio y puede no dejar leerlo (T-153). */
    const leerVtt = async (clave: string): Promise<string | null> => {
      try {
        const contenido = (await this.muestras.leer(clave)) ?? (await this.almacen.leer(clave));
        if (contenido === null) this.logger.warn(`El subtítulo «${clave}» no está guardado.`);
        return contenido?.toString('utf8') ?? null;
      } catch (error) {
        this.logger.warn(`No se pudo leer el subtítulo «${clave}».`, error);
        return null;
      }
    };
    const vence = new Date(Date.now() + VIGENCIA_URL_SEGUNDOS * 1000);
    const r = l.recurso;

    const video =
      l.tipo === 'video' && r !== null
        ? {
            url: urlWebDeVideo(r.s3_key, this.config) ?? (await firmar(r.s3_key)),
            // RN-CUR-07: sin servicio de video elegido (#161) no hay lista HLS; se usa el MP4.
            hls: null,
            duracion_seg: r.duracion_seg,
            bytes: Number(r.bytes),
            subtitulos: await Promise.all(
              [...r.subtitulos]
                .sort((a, b) => (ORDEN_IDIOMA[a.idioma] ?? 9) - (ORDEN_IDIOMA[b.idioma] ?? 9))
                .map(async (s) => ({
                  idioma: s.idioma,
                  etiqueta: ETIQUETA_IDIOMA[s.idioma] ?? s.idioma,
                  url: await firmar(s.vtt_key),
                  vtt: await leerVtt(s.vtt_key),
                  transcripcion: s.transcripcion,
                })),
            ),
          }
        : null;
    const archivo =
      (l.tipo === 'pdf' || l.tipo === 'presentacion') && r !== null
        ? {
            url: await firmar(r.s3_key),
            nombre: r.nombre,
            mime: r.mime,
            visible_en_linea: r.mime === 'application/pdf',
            bytes: Number(r.bytes),
          }
        : null;
    const paquete = l.tipo === 'scorm' ? r?.paquetes[0] : undefined;
    const scorm =
      paquete === undefined
        ? null
        : {
            version: paquete.version_scorm === 'v1_2' ? '1.2' : '2004',
            url: this.firmaScorm.url(paquete.id, paquete.punto_entrada),
            estado:
              ejecucion === null
                ? null
                : {
                    ...ejecucion,
                    score_raw: ejecucion.score_raw === null ? null : Number(ejecucion.score_raw),
                  },
          };
    const materiales = await Promise.all(
      l.materiales.map(async (mat) => ({
        id: mat.id,
        nombre: mat.nombre,
        mime: mat.recurso.mime,
        bytes: Number(mat.recurso.bytes),
        url: await firmar(mat.recurso.s3_key),
      })),
    );

    return {
      leccion: {
        id: l.id,
        titulo: l.titulo,
        tipo: l.tipo,
        duracion_min: l.duracion_min,
        contenido_texto: l.tipo === 'texto' ? l.contenido_texto : null,
        url: l.tipo === 'enlace' ? l.url : null,
        permite_offline: l.permite_offline,
      },
      curso: abierta.curso,
      matricula_id: abierta.matricula?.id ?? null,
      progreso:
        abierta.matricula === null
          ? null
          : respuestaProgreso(
              progreso ?? {
                estado: 'pendiente',
                posicion_seg: 0,
                pct_visto: 0,
                completada_en: null,
              },
              l.tipo,
            ),
      video,
      archivo,
      scorm,
      materiales,
      anterior_id: datos.anterior,
      siguiente_id: datos.siguiente,
      vence_en: vence.toISOString(),
    };
  }
}
