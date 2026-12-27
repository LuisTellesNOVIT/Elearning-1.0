import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type ContextoRls, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  type EstadoTrabajo,
  fechaDeLima,
  MENSAJES_EXPORTACION,
  transicionExportacion,
  VIGENCIA_EXPORTACION_HORAS,
} from '@novit/reglas';
import { marcaDeEmpresa } from '../marcas/marca-documento.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { exigirEmpresaEnAlcance } from '../certificacion/calificaciones/calificaciones.service.js';
import type { ExportacionRespuesta } from '../certificacion/calificaciones/calificaciones.dto.js';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { errorDeRegla } from '../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import {
  type MetadatosTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../infraestructura/colas/servicio-colas.js';
import { empresaDeLaExportacion, slugEmpresa } from '../reportes/exportaciones-reporte.service.js';
import { TIPO_PDF } from '../reportes/pdf-reporte-avance.js';
import { noEncontrado } from '../seguridad/alcance.js';
import { esDePlataforma } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { InformeEncuestaDto } from './encuestas.dto.js';
import { type CargaEncuestas, ENTREGAS_ENCUESTAS, TEMA_ENCUESTAS } from './envios.service.js';
import { generarPdfInformeEncuesta } from './pdf-informe-encuesta.js';
import { calcularResultados } from './resultados.service.js';

const HORA_MS = 3_600_000;
const TIPO = 'informe_encuesta_pdf';

/** Lo que el trabajo necesita para armar el mismo informe que vio quien lo pidió. */
interface FiltrosInforme {
  desde: string | null;
  hasta: string | null;
  /** Decisión #58: el del admin de aseguradora va sin comentarios. */
  con_comentarios: boolean;
}

const SELECCION = {
  id: true,
  empresa_id: true,
  usuario_id: true,
  tipo: true,
  filtros: true,
  estado: true,
  archivo_key: true,
  filas: true,
  expira_en: true,
  creado_en: true,
} as const;

type Leida = NonNullable<Awaited<ReturnType<typeof leer>>>;

function leer(tx: TransaccionPrisma, id: string) {
  return tx.exportacion.findFirst({ where: { id }, select: SELECCION });
}

/** informe-encuesta-<empresa>-<aaaa-mm-dd>.pdf */
export const nombreArchivoInforme = (razon: string, corte: string): string =>
  `informe-encuesta-${slugEmpresa(razon)}-${corte}.pdf`;

/**
 * POST /encuestas/informe (07 §10; RN-REP-01, P-101 #199): igual que el PDF del reporte de avance,
 * crea la exportación informe_encuesta_pdf «pendiente», la audita (RN-SEG-12) y la encola; el
 * trabajo arma el PDF y la deja «lista» por 24 horas. Se consulta con GET /exportaciones/{id}. AE
 * su empresa; AA y SA indican empresa_id. El del admin de aseguradora va sin comentarios.
 */
@Injectable()
export class InformeEncuestaService {
  private readonly logger = new Logger(InformeEncuestaService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
  ) {}

  async crear(
    alcance: AlcanceSolicitud,
    dto: InformeEncuestaDto,
    ip: string | null,
  ): Promise<ExportacionRespuesta> {
    const empresaId = empresaDeLaExportacion(alcance, dto.empresa_id);
    const id = randomUUID();
    const filtros: FiltrosInforme = {
      desde: dto.desde ?? null,
      hasta: dto.hasta ?? null,
      con_comentarios: alcance.alcance !== 'aseguradora',
    };
    const exportacion = await this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresaEnAlcance(tx, alcance, empresaId);
      const creada = await tx.exportacion.create({
        data: {
          id,
          empresa_id: empresaId,
          usuario_id: alcance.usuario_id,
          tipo: TIPO,
          filtros: { ...filtros },
          estado: 'pendiente',
          expira_en: new Date(Date.now() + VIGENCIA_EXPORTACION_HORAS * HORA_MS),
        },
        select: SELECCION,
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        accion: 'encuesta.informe',
        entidad: 'exportacion',
        entidad_id: id,
        despues: { tipo: TIPO, ...filtros },
        ip,
      });
      return creada;
    });
    const carga: CargaEncuestas = { tipo: 'informe', exportacion_id: id };
    await encolarTrasConfirmar(
      () => this.colas.encolar(TEMA_ENCUESTAS, carga, { claveIdempotencia: `informe:${id}` }),
      () =>
        this.bd.conAlcance(alcance, async (tx) => {
          await tx.exportacion.deleteMany({ where: { id, estado: 'pendiente' } });
        }),
      this.logger,
      `el informe de encuesta ${id}`,
    );
    return respuesta(exportacion);
  }

  /** Trabajo en cola: pendiente → procesando → lista; en la última entrega fallida, «fallida». */
  async procesar(
    id: string,
    meta: Pick<MetadatosTrabajo, 'intento'> = { intento: ENTREGAS_ENCUESTAS },
  ): Promise<void> {
    const leida = await this.bd.conSistema((tx) => leer(tx, id));
    if (leida === null || leida.tipo !== TIPO) return;
    if (leida.estado === 'lista' || leida.estado === 'fallida') return;
    const contexto: ContextoRls = {
      nivel: 'empresa',
      empresaId: leida.empresa_id,
      usuarioId: leida.usuario_id,
    };
    try {
      const actual =
        leida.estado === 'pendiente'
          ? await this.bd.conContexto(contexto, (tx) => cambiarEstado(tx, leida, 'procesando'))
          : leida;
      const f = (actual.filtros ?? {}) as Partial<FiltrosInforme>;
      const ahora = new Date();
      const alcanceEmpresa: AlcanceSolicitud = {
        alcance: 'empresa',
        usuario_id: actual.usuario_id,
        empresa_id: actual.empresa_id,
        aseguradora_id: null,
        sedes: [],
      };
      const sinRestriccion = await this.bd.conSistema((tx) =>
        esDePlataforma(tx, actual.usuario_id),
      );
      const resultados = await this.bd.conContexto(contexto, (tx) =>
        calcularResultados(
          tx,
          alcanceEmpresa,
          {
            ...(f.desde ? { desde: f.desde } : {}),
            ...(f.hasta ? { hasta: f.hasta } : {}),
          },
          ahora,
          { conComentarios: f.con_comentarios === true, sinRestriccion },
        ),
      );
      const corte = fechaDeLima(ahora).toISOString().slice(0, 10);
      const marca = await this.bd.conContexto(contexto, (tx) =>
        marcaDeEmpresa(tx, actual.empresa_id),
      );
      const pdf = await generarPdfInformeEncuesta(resultados, corte, marca);
      const nombre = nombreArchivoInforme(resultados.empresa?.razon_social ?? 'empresa', corte);
      const clave = `exportaciones/${actual.empresa_id}/${actual.id}/${nombre}`;
      await this.archivos.guardar(clave, pdf.contenido, TIPO_PDF);
      await this.bd.conContexto(contexto, (tx) =>
        cambiarEstado(tx, actual, 'lista', { archivo_key: clave, filas: resultados.respondidas }),
      );
    } catch (error) {
      this.logger.error(
        `El informe de encuesta ${id} falló (entrega ${meta.intento}).`,
        error instanceof Error ? error.stack : String(error),
      );
      if (meta.intento < ENTREGAS_ENCUESTAS) throw error;
      await this.bd
        .conContexto(contexto, async (tx) => {
          const e = await leer(tx, id);
          if (e?.estado === 'procesando') await cambiarEstado(tx, e, 'fallida');
        })
        .catch(() => undefined);
    }
  }
}

async function cambiarEstado(
  tx: TransaccionPrisma,
  e: Leida,
  a: EstadoTrabajo,
  datos: { archivo_key?: string; filas?: number } = {},
): Promise<Leida> {
  const r = transicionExportacion(e.estado, a);
  if (!r.ok) throw errorDeRegla(r.error);
  const { count } = await tx.exportacion.updateMany({
    where: { id: e.id, estado: e.estado },
    data: { ...datos, estado: a },
  });
  if (count === 0) {
    throw errorDeRegla({
      regla: '08',
      codigo: 'TRANSICION_INVALIDA',
      mensaje: MENSAJES_EXPORTACION.transicion,
    });
  }
  const actual = await leer(tx, e.id);
  if (actual === null) throw noEncontrado();
  return actual;
}

function respuesta(e: Leida): ExportacionRespuesta {
  return {
    id: e.id,
    tipo: e.tipo,
    estado: e.estado,
    filas: e.filas,
    por_correo: false,
    mensaje: null,
    expira_en: e.expira_en.toISOString(),
    archivo: e.archivo_key === null ? null : (e.archivo_key.split('/').pop() ?? null),
    url: null,
    creado_en: e.creado_en.toISOString(),
  };
}
