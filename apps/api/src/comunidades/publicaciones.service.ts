import { Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  debeOcultarse,
  MENSAJES_COMUNIDAD,
  porcentajeLectura,
  puedeAsistir,
  puedePublicarTipo,
  puedeVotar,
  type TipoPublicacion,
  transicionPublicacionValida,
  validarComentario,
  validarPublicacion,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import {
  conflicto,
  errorDeRegla,
  errorValidacion,
  esViolacionUnica,
} from '../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
  VIGENCIA_URL_SEGUNDOS,
} from '../infraestructura/archivos/almacen-archivos.js';
import { LogrosService } from '../logros/logros.service.js';
import { PuntosService } from '../logros/puntos.service.js';
import { urlsFotos } from '../acceso/foto-perfil.js';
import { ErrorApi } from '../comun/error-api.js';
import { noEncontrado } from '../seguridad/alcance.js';
import { cursoReservado, politicaDe } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  type AccesoComunidad,
  accesoA,
  autorVisible,
  comunidadVisible,
  exigirActiva,
  inicialesDe,
  nombreDe,
  SELECCION_COMUNIDAD,
  sinNombre,
  sinPermisoComunidad,
  supervisaComunidad,
} from './acceso-comunidad.js';
import type {
  AccionRespuesta,
  AutorRespuesta,
  ComentarioRespuesta,
  CrearComentarioDto,
  CrearPublicacionDto,
  CrearReporteDto,
  FeedRespuesta,
  FiltroPublicacionesDto,
  PublicacionRespuesta,
  ReporteContenidoRespuesta,
} from './comunidades.dto.js';
import { ComunidadesService, prefijoImagenes } from './comunidades.service.js';
import { ArchivosMuestra } from '../infraestructura/archivos/muestras.js';
import { cursosDeLaEmpresa } from '../cursos/alcance-marca.js';

const TIPO_AVISO = 'comunidad';
const ENLACE = (comunidadId: string, publicacionId: string) =>
  `/comunidades?comunidad=${comunidadId}&publicacion=${publicacionId}`;
const recortar = (texto: string, max: number) =>
  texto.length <= max ? texto : `${texto.slice(0, max - 1)}…`;

const SELECCION_AUTOR = {
  id: true,
  nombres: true,
  apellido_paterno: true,
  /** P-185 (#464): foto de perfil (clave); se entrega firmada. */
  foto_url: true,
  roles: { select: { sede_id: true, rol: { select: { clave: true } } } },
} as const;

interface FilaAutor {
  id: string;
  nombres: string;
  apellido_paterno: string;
  foto_url: string | null;
  roles: { sede_id: string | null; rol: { clave: string } }[];
}

interface Aviso {
  usuario_id: string;
  titulo: string;
  enlace: string;
}

/** Publicación con su comunidad, para validar quién actúa sobre ella. */
interface ContextoPublicacion {
  acceso: AccesoComunidad;
  publicacion: {
    id: string;
    comunidad_id: string;
    autor_id: string;
    tipo: TipoPublicacion;
    texto: string;
    estado: 'publicada' | 'oculta' | 'eliminada';
    opciones_encuesta: unknown;
    cierra_en: Date | null;
    evento_fecha: Date | null;
    evento_cupos: number | null;
    requiere_confirmacion: boolean;
    resuelta: boolean;
  };
}

/**
 * Publicaciones, comentarios e interacciones de una comunidad (HU-T09 #87; RN-COM-01 a RN-COM-09;
 * P-132 #253, P-142 #271, P-158 #322):
 * - feed con los filtros tipo, sin_responder, curso_id y autor=yo (P-178 #433); lo oculto solo lo ve su autor («Oculto por
 *   moderación») y lo eliminado no lo ve nadie;
 * - publicar (RN-COM-01, 02, 04, 05), comentar con un nivel de respuesta (RN-COM-08), «útil», voto,
 *   «Asistiré», «Leído» y mejor respuesta (RN-COM-03 a RN-COM-06);
 * - eliminar lo propio o lo que se modera (máquina de publicacion.estado de 08);
 * - reportar (RN-COM-07): con 3 reportes abiertos el contenido se oculta;
 * - +15 puntos por publicación o comentario, hasta 5 por día de Lima (RN-LOG-03) e insignia
 *   «Mentor» (RN-LOG-06, HU-T10 #88); avisos solo en la campana (P-132, punto 10).
 * En una comunidad archivada, publicar, comentar, votar, «Asistiré», «Leído» y reportar responden
 * 409 «Esta comunidad está archivada.» también para quien ya no la ve (decisión #112, CP-COM-14).
 */
@Injectable()
export class PublicacionesService {
  private readonly logger = new Logger('Comunidades');

  constructor(
    private readonly bd: BaseDatos,
    private readonly comunidades: ComunidadesService,
    private readonly puntos: PuntosService,
    private readonly logros: LogrosService,
    private readonly muestras: ArchivosMuestra,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
  ) {}

  // ── Feed ─────────────────────────────────────────────────────────────────

  async feed(
    alcance: AlcanceSolicitud,
    comunidadId: string,
    filtro: FiltroPublicacionesDto,
    ahora = new Date(),
  ): Promise<FeedRespuesta> {
    const page = filtro.page ?? 1;
    const porPagina = filtro.por_pagina ?? 20;
    return this.bd.conAlcance(alcance, async (tx) => {
      const acceso = await comunidadVisible(tx, alcance, comunidadId);
      // P-178 (#433, T-84 #439): curso_id deja lo de ese curso (su curso relacionado; en la comunidad
      // de tipo curso de ese curso, todo) y autor=yo, lo que publicó la persona. Los conteos de las
      // pestañas siguen estos dos filtros.
      const c = acceso.comunidad;
      const delCurso =
        filtro.curso_id === undefined || (c.tipo === 'curso' && c.curso_id === filtro.curso_id)
          ? {}
          : { curso_id: filtro.curso_id };
      // RN-SEG-15: filtrar por un curso reservado diría quién escribe sobre él.
      const reservado =
        filtro.curso_id !== undefined &&
        cursoReservado(await politicaDe(tx, alcance), filtro.curso_id);
      const visibles = {
        comunidad_id: comunidadId,
        ...delCurso,
        ...(reservado ? { id: { in: [] } } : {}),
        ...(filtro.autor === 'yo' ? { autor_id: alcance.usuario_id } : {}),
        OR: [
          { estado: 'publicada' as const },
          { estado: 'oculta' as const, autor_id: alcance.usuario_id },
        ],
      };
      const where = {
        ...visibles,
        ...(filtro.tipo !== undefined ? { tipo: filtro.tipo } : {}),
        ...(filtro.sin_responder === true ? { tipo: 'pregunta' as const, resuelta: false } : {}),
      };
      const [total, porTipo, sinResponder, filas] = await Promise.all([
        tx.publicacion.count({ where }),
        tx.publicacion.groupBy({ by: ['tipo'], where: visibles, _count: { _all: true } }),
        tx.publicacion.count({ where: { ...visibles, tipo: 'pregunta', resuelta: false } }),
        tx.publicacion.findMany({
          where,
          select: { id: true },
          orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * porPagina,
          take: porPagina,
        }),
      ]);
      const conteo = (t: TipoPublicacion) => porTipo.find((p) => p.tipo === t)?._count._all ?? 0;
      const datos: PublicacionRespuesta[] = [];
      for (const f of filas) datos.push(await this.respuesta(tx, alcance, acceso, f.id, ahora));
      return {
        comunidad: await this.comunidades.respuesta(tx, acceso, alcance),
        datos,
        total,
        page,
        por_pagina: porPagina,
        conteos: {
          todo: porTipo.reduce((s, p) => s + p._count._all, 0),
          pregunta: conteo('pregunta'),
          anuncio: conteo('anuncio'),
          encuesta: conteo('encuesta'),
          evento: conteo('evento'),
          practica: conteo('practica'),
          sin_responder: sinResponder,
        },
      };
    });
  }

  /** Una publicación como la ve la persona (con sus comentarios y lo que puede hacer). */
  private async respuesta(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    acceso: AccesoComunidad,
    id: string,
    ahora: Date,
  ): Promise<PublicacionRespuesta> {
    const yo = alcance.usuario_id;
    const p = await tx.publicacion.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        comunidad_id: true,
        tipo: true,
        texto: true,
        estado: true,
        creado_en: true,
        imagen_key: true,
        resuelta: true,
        mejor_respuesta_id: true,
        opciones_encuesta: true,
        cierra_en: true,
        evento_fecha: true,
        evento_lugar: true,
        evento_cupos: true,
        requiere_confirmacion: true,
        autor_id: true,
        autor: { select: SELECCION_AUTOR },
        curso: { select: { id: true, titulo: true } },
        _count: { select: { reacciones: true, asistencias: true } },
      },
    });
    const [reaccion, reporte, comentarios, moderadores] = await Promise.all([
      tx.reaccion.findUnique({
        where: { usuario_id_publicacion_id: { usuario_id: yo, publicacion_id: id } },
        select: { id: true },
      }),
      tx.reporteContenido.findFirst({
        where: { usuario_id: yo, publicacion_id: id },
        select: { id: true },
      }),
      tx.comentario.findMany({
        where: {
          publicacion_id: id,
          OR: [{ estado: 'publicada' }, { estado: 'oculta', autor_id: yo }],
        },
        select: {
          id: true,
          padre_id: true,
          texto: true,
          estado: true,
          creado_en: true,
          autor_id: true,
          autor: { select: SELECCION_AUTOR },
        },
        orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
      }),
      tx.miembroComunidad.findMany({
        where: { comunidad_id: acceso.comunidad.id, rol: 'moderador' },
        select: { usuario_id: true },
      }),
    ]);
    const idsModeradores = new Set(moderadores.map((m) => m.usuario_id));
    // P-185 (#464): la foto del autor con URL firmada; la ven solo los de la comunidad (su empresa).
    const fotos = await urlsFotos(
      this.almacen,
      [p.autor, ...comentarios.map((c) => c.autor)],
      this.logger,
    );
    const politica = await politicaDe(tx, alcance);
    const ocultos = await sinNombre(tx, alcance, [
      p.autor.id,
      ...comentarios.map((c) => c.autor.id),
    ]);
    const autor = (a: FilaAutor): AutorRespuesta =>
      autorVisible(
        {
          id: a.id,
          nombre: nombreDe(a),
          iniciales: inicialesDe(a),
          distintivo: distintivo(a, acceso, idsModeradores),
          foto_url: fotos.get(a.id) ?? null,
        },
        ocultos,
      );
    const misReportes = new Set(
      (
        await tx.reporteContenido.findMany({
          where: { usuario_id: yo, comentario_id: { in: comentarios.map((c) => c.id) } },
          select: { comentario_id: true },
        })
      ).map((r) => r.comentario_id),
    );
    const activa = acceso.comunidad.estado === 'activa';
    const esPregunta = p.tipo === 'pregunta';
    const puedeMarcar = activa && esPregunta && (p.autor_id === yo || acceso.modera);
    const aComentario = (c: (typeof comentarios)[number]): ComentarioRespuesta => {
      const oculto = c.estado === 'oculta';
      return {
        id: c.id,
        padre_id: c.padre_id,
        autor: autor(c.autor),
        texto: oculto ? '' : c.texto,
        estado: c.estado,
        creado_en: c.creado_en.toISOString(),
        es_mejor_respuesta: p.mejor_respuesta_id === c.id,
        propio: c.autor_id === yo,
        puede_eliminar: activa && (c.autor_id === yo || acceso.modera),
        puede_reportar: activa && !oculto && c.autor_id !== yo && !misReportes.has(c.id),
        reportado: misReportes.has(c.id),
        puede_marcar_mejor: puedeMarcar && !oculto && p.mejor_respuesta_id !== c.id,
        respuestas: [],
      };
    };
    const raiz = comentarios.filter((c) => c.padre_id === null).map(aComentario);
    for (const c of comentarios.filter((x) => x.padre_id !== null)) {
      raiz.find((r) => r.id === c.padre_id)?.respuestas.push(aComentario(c));
    }
    const oculta = p.estado === 'oculta';
    return {
      id: p.id,
      comunidad_id: p.comunidad_id,
      tipo: p.tipo,
      autor: autor(p.autor),
      texto: oculta ? '' : p.texto,
      estado: p.estado,
      creado_en: p.creado_en.toISOString(),
      imagen_url: oculta ? null : await this.urlImagen(p.imagen_key),
      curso: cursoReservado(politica, p.curso?.id ?? null) ? null : p.curso,
      resuelta: p.resuelta,
      mejor_respuesta_id: p.mejor_respuesta_id,
      utiles: p._count.reacciones,
      marque_util: reaccion !== null,
      total_comentarios: comentarios.length,
      comentarios: raiz,
      encuesta: p.tipo === 'encuesta' ? await this.encuesta(tx, p, yo, ahora) : null,
      evento:
        p.tipo === 'evento' && p.evento_fecha !== null
          ? {
              fecha: p.evento_fecha.toISOString(),
              lugar: p.evento_lugar,
              cupos: p.evento_cupos,
              inscritos: p._count.asistencias,
              asistire:
                (await tx.asistenciaEvento.count({
                  where: { publicacion_id: id, usuario_id: yo },
                })) > 0,
              pasado: ahora.getTime() >= p.evento_fecha.getTime(),
            }
          : null,
      anuncio: p.tipo === 'anuncio' ? await this.anuncio(tx, acceso, p, yo) : null,
      propia: p.autor_id === yo,
      puede_eliminar: activa && (p.autor_id === yo || acceso.modera),
      puede_reportar: activa && !oculta && p.autor_id !== yo && reporte === null,
      reportada: reporte !== null,
    };
  }

  private async encuesta(
    tx: TransaccionPrisma,
    p: { id: string; opciones_encuesta: unknown; cierra_en: Date | null },
    yo: string,
    ahora: Date,
  ) {
    const opciones = Array.isArray(p.opciones_encuesta) ? (p.opciones_encuesta as string[]) : [];
    const votos = await tx.votoEncuesta.groupBy({
      by: ['opcion'],
      where: { publicacion_id: p.id },
      _count: { _all: true },
    });
    const mio = await tx.votoEncuesta.findUnique({
      where: { publicacion_id_usuario_id: { publicacion_id: p.id, usuario_id: yo } },
      select: { opcion: true },
    });
    const total = votos.reduce((s, v) => s + v._count._all, 0);
    const cierra = p.cierra_en ?? ahora;
    return {
      opciones: opciones.map((texto, i) => {
        const n = votos.find((v) => v.opcion === i)?._count._all ?? 0;
        return { texto, votos: n, porcentaje: total === 0 ? 0 : Math.round((n * 100) / total) };
      }),
      total_votos: total,
      mi_voto: mio?.opcion ?? null,
      cierra_en: cierra.toISOString(),
      cerrada: ahora.getTime() >= cierra.getTime(),
    };
  }

  /** RN-COM-06 (P-132): el % lo ven el admin, el autor y quien modera. */
  private async anuncio(
    tx: TransaccionPrisma,
    acceso: AccesoComunidad,
    p: { id: string; autor_id: string; requiere_confirmacion: boolean },
    yo: string,
  ) {
    const [miembros, lecturas, leido] = await Promise.all([
      tx.miembroComunidad.count({
        where: { comunidad_id: acceso.comunidad.id, usuario_id: { not: p.autor_id } },
      }),
      tx.lecturaAnuncio.count({ where: { publicacion_id: p.id, usuario_id: { not: p.autor_id } } }),
      tx.lecturaAnuncio.count({ where: { publicacion_id: p.id, usuario_id: yo } }),
    ]);
    const ve = acceso.esAdmin || acceso.modera || p.autor_id === yo;
    return {
      requiere_confirmacion: p.requiere_confirmacion,
      leido: leido > 0,
      lecturas,
      miembros,
      porcentaje_lectura: ve ? porcentajeLectura(lecturas, miembros) : null,
    };
  }

  private async urlImagen(clave: string | null): Promise<string | null> {
    if (clave === null) return null;
    await this.muestras.asegurar(clave);
    return this.almacen.urlFirmada(clave, VIGENCIA_URL_SEGUNDOS);
  }

  // ── Publicar y comentar ──────────────────────────────────────────────────

  /** POST /comunidades/{id}/publicaciones (RN-COM-01, RN-COM-02, RN-COM-04, RN-COM-05). */
  async publicar(
    alcance: AlcanceSolicitud,
    comunidadId: string,
    dto: CrearPublicacionDto,
    ahora = new Date(),
  ): Promise<PublicacionRespuesta> {
    const avisos: Aviso[] = [];
    const respuesta = await this.bd.conAlcance(alcance, async (tx) => {
      const acceso = await this.paraEscribir(tx, alcance, comunidadId);
      if (!puedePublicarTipo(dto.tipo, acceso.modera)) {
        throw sinPermisoComunidad(MENSAJES_COMUNIDAD.tipoDeModerador);
      }
      const v = validarPublicacion(
        {
          tipo: dto.tipo,
          texto: dto.texto,
          opciones: dto.opciones,
          cierre_dias: dto.cierre_dias,
          evento_fecha: dto.evento_fecha === undefined ? undefined : new Date(dto.evento_fecha),
          evento_lugar: dto.evento_lugar,
          evento_cupos: dto.evento_cupos,
        },
        ahora,
      );
      if (!v.ok) {
        throw errorValidacion(
          v.campos.map((c) => ({ campo: c.campo, codigo: c.regla, mensaje: c.mensaje })),
        );
      }
      const imagen = dto.imagen_key ?? null;
      if (imagen !== null) await this.exigirImagen(acceso, imagen);
      let cursoId: string | null = null;
      if (dto.curso_id !== undefined) {
        const curso = await tx.curso.findFirst({
          where: {
            id: dto.curso_id,
            eliminado_en: null,
            ...(await cursosDeLaEmpresa(tx, acceso.comunidad.empresa_id)),
          },
          select: { id: true },
        });
        if (curso === null) throw noEncontrado();
        cursoId = curso.id;
      }
      const requiere = dto.tipo === 'anuncio' ? (dto.requiere_confirmacion ?? true) : false;
      const creada = await tx.publicacion.create({
        data: {
          comunidad_id: comunidadId,
          autor_id: alcance.usuario_id,
          tipo: dto.tipo,
          texto: v.valor.texto,
          imagen_key: imagen,
          curso_id: cursoId,
          opciones_encuesta: v.valor.opciones ?? undefined,
          cierra_en: v.valor.cierra_en,
          evento_fecha: v.valor.evento_fecha,
          evento_lugar: v.valor.evento_lugar,
          evento_cupos: v.valor.evento_cupos,
          requiere_confirmacion: requiere,
          creado_en: ahora,
        },
        select: { id: true },
      });
      await this.sumarPuntos(tx, alcance.usuario_id, creada.id, ahora);
      // P-132 (punto 10): el anuncio con confirmación avisa a los miembros solo en la campana.
      if (requiere) {
        const miembros = await tx.miembroComunidad.findMany({
          where: { comunidad_id: comunidadId, usuario_id: { not: alcance.usuario_id } },
          select: { usuario_id: true },
        });
        const titulo = recortar(
          `Nuevo anuncio en ${acceso.comunidad.nombre}: confirma tu lectura.`,
          120,
        );
        for (const m of miembros) {
          avisos.push({ usuario_id: m.usuario_id, titulo, enlace: ENLACE(comunidadId, creada.id) });
        }
      }
      return this.respuesta(tx, alcance, acceso, creada.id, ahora);
    });
    await this.avisar(avisos);
    return respuesta;
  }

  /** POST /publicaciones/{id}/comentarios (RN-COM-08): comentar o responder (un nivel). */
  async comentar(
    alcance: AlcanceSolicitud,
    publicacionId: string,
    dto: CrearComentarioDto,
    ahora = new Date(),
  ): Promise<PublicacionRespuesta> {
    const avisos: Aviso[] = [];
    const respuesta = await this.bd.conAlcance(alcance, async (tx) => {
      const { acceso, publicacion } = await this.publicacionParaEscribir(
        tx,
        alcance,
        publicacionId,
      );
      let padre: { padre_id: string | null } | null = null;
      if (dto.padre_id !== undefined) {
        padre = await tx.comentario.findFirst({
          where: { id: dto.padre_id, publicacion_id: publicacion.id, estado: 'publicada' },
          select: { padre_id: true },
        });
        if (padre === null) throw noEncontrado();
      }
      const campos = validarComentario(dto.texto, padre);
      if (campos.length > 0) {
        throw errorValidacion(
          campos.map((c) => ({ campo: c.campo, codigo: c.regla, mensaje: c.mensaje })),
        );
      }
      const creado = await tx.comentario.create({
        data: {
          publicacion_id: publicacion.id,
          autor_id: alcance.usuario_id,
          padre_id: dto.padre_id ?? null,
          texto: (dto.texto ?? '').trim(),
          creado_en: ahora,
        },
        select: { id: true },
      });
      await this.sumarPuntos(tx, alcance.usuario_id, creado.id, ahora);
      // RN-COM-03 (P-132): responden la pregunta → aviso al autor solo en la campana.
      if (publicacion.tipo === 'pregunta' && publicacion.autor_id !== alcance.usuario_id) {
        const yo = await tx.usuario.findUniqueOrThrow({
          where: { id: alcance.usuario_id },
          select: { nombres: true, apellido_paterno: true },
        });
        avisos.push({
          usuario_id: publicacion.autor_id,
          titulo: recortar(`${nombreDe(yo)} respondió tu pregunta.`, 120),
          enlace: ENLACE(acceso.comunidad.id, publicacion.id),
        });
      }
      return this.respuesta(tx, alcance, acceso, publicacion.id, ahora);
    });
    await this.avisar(avisos);
    // RN-LOG-06: «Mentor» (HU-T10 #88), después de confirmar el comentario.
    await this.logros.trasComentar(alcance.usuario_id, ahora);
    return respuesta;
  }

  /** RN-LOG-03: +15 por la publicación o el comentario, hasta 5 por día de Lima, con el aviso de nivel. */
  private async sumarPuntos(
    tx: TransaccionPrisma,
    usuarioId: string,
    referenciaId: string,
    ahora: Date,
  ): Promise<void> {
    await this.logros.conNivel(tx, usuarioId, async () => {
      await this.puntos.otorgarPuntos(tx, usuarioId, { motivo: 'comunidad', referenciaId }, ahora);
    });
  }

  /** La imagen debe ser una de las subidas a esta comunidad (POST /comunidades/{id}/imagenes). */
  private async exigirImagen(acceso: AccesoComunidad, clave: string): Promise<void> {
    const valida =
      clave.startsWith(prefijoImagenes(acceso.comunidad)) && (await this.almacen.existe(clave));
    if (!valida) {
      throw errorValidacion([
        { campo: 'imagen_key', codigo: 'RN-COM-01', mensaje: MENSAJES_COMUNIDAD.imagen },
      ]);
    }
  }

  // ── Interacciones ────────────────────────────────────────────────────────

  /** POST /publicaciones/{id}/reaccion: «útil» (no suma puntos, RN-LOG-03). */
  async reaccionar(
    alcance: AlcanceSolicitud,
    id: string,
    marcar: boolean,
  ): Promise<AccionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const { publicacion } = await this.publicacionParaEscribir(tx, alcance, id);
      if (marcar) {
        await tx.reaccion.createMany({
          data: [{ publicacion_id: publicacion.id, usuario_id: alcance.usuario_id }],
          skipDuplicates: true,
        });
      } else {
        await tx.reaccion.deleteMany({
          where: { publicacion_id: publicacion.id, usuario_id: alcance.usuario_id },
        });
      }
      return { ok: true };
    });
  }

  /** POST /publicaciones/{id}/voto (RN-COM-04): un voto por persona, modificable hasta el cierre. */
  async votar(
    alcance: AlcanceSolicitud,
    id: string,
    opcion: number,
    ahora = new Date(),
  ): Promise<AccionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const { publicacion } = await this.publicacionParaEscribir(tx, alcance, id, 'encuesta');
      const opciones = Array.isArray(publicacion.opciones_encuesta)
        ? publicacion.opciones_encuesta.length
        : 0;
      const r = puedeVotar(publicacion.cierra_en, opciones, opcion, ahora);
      if (!r.ok) throw errorDeRegla(r.error, 'opcion');
      await tx.votoEncuesta.upsert({
        where: {
          publicacion_id_usuario_id: {
            publicacion_id: publicacion.id,
            usuario_id: alcance.usuario_id,
          },
        },
        create: { publicacion_id: publicacion.id, usuario_id: alcance.usuario_id, opcion },
        update: { opcion },
      });
      return { ok: true };
    });
  }

  /** POST · DELETE /publicaciones/{id}/asistencia (RN-COM-05): «Asistiré» y su retiro. */
  async asistencia(
    alcance: AlcanceSolicitud,
    id: string,
    marcar: boolean,
    ahora = new Date(),
  ): Promise<AccionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const { publicacion } = await this.publicacionParaEscribir(tx, alcance, id, 'evento');
      const yo = { publicacion_id: publicacion.id, usuario_id: alcance.usuario_id };
      if (!marcar) {
        const error = puedeAsistir(publicacion.evento_fecha, ahora, null);
        if (error !== null) throw errorDeRegla(error);
        await tx.asistenciaEvento.deleteMany({ where: yo });
        return { ok: true };
      }
      // Pone en fila a quienes marcan a la vez para no pasar los cupos.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`asistencia:${publicacion.id}`}))`;
      const ya = await tx.asistenciaEvento.count({ where: yo });
      const fecha = puedeAsistir(publicacion.evento_fecha, ahora, null);
      if (fecha !== null) throw errorDeRegla(fecha);
      if (ya > 0) return { ok: true };
      const inscritos = await tx.asistenciaEvento.count({
        where: { publicacion_id: publicacion.id },
      });
      const error = puedeAsistir(publicacion.evento_fecha, ahora, {
        evento_cupos: publicacion.evento_cupos,
        inscritos,
      });
      if (error !== null) throw errorDeRegla(error);
      await tx.asistenciaEvento.create({ data: yo });
      return { ok: true };
    });
  }

  /** POST /publicaciones/{id}/lectura (RN-COM-06): «Leído» repetido no duplica (CP-COM-07). */
  async leer(alcance: AlcanceSolicitud, id: string, ahora = new Date()): Promise<AccionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const { publicacion } = await this.publicacionParaEscribir(tx, alcance, id, 'anuncio');
      await tx.lecturaAnuncio.createMany({
        data: [{ publicacion_id: publicacion.id, usuario_id: alcance.usuario_id, leido_en: ahora }],
        skipDuplicates: true,
      });
      return { ok: true };
    });
  }

  /**
   * POST /publicaciones/{id}/mejor-respuesta (RN-COM-03): la elige el autor de la pregunta o quien
   * modera (el supervisor, en las comunidades de tipo sede de sus sedes, P-158). Avisa al autor.
   */
  async mejorRespuesta(
    alcance: AlcanceSolicitud,
    id: string,
    comentarioId: string,
    ahora = new Date(),
  ): Promise<PublicacionRespuesta> {
    const avisos: Aviso[] = [];
    const respuesta = await this.bd.conAlcance(alcance, async (tx) => {
      const { acceso, publicacion } = await this.publicacionParaEscribir(tx, alcance, id);
      if (publicacion.tipo !== 'pregunta') {
        throw errorValidacion([
          {
            campo: 'publicacion',
            codigo: 'RN-COM-03',
            mensaje: MENSAJES_COMUNIDAD.mejorRespuestaSoloPreguntas,
          },
        ]);
      }
      if (publicacion.autor_id !== alcance.usuario_id && !acceso.modera)
        throw sinPermisoComunidad();
      const comentario = await tx.comentario.findFirst({
        where: { id: comentarioId, publicacion_id: publicacion.id, estado: 'publicada' },
        select: { id: true },
      });
      if (comentario === null) {
        throw errorValidacion([
          {
            campo: 'comentario_id',
            codigo: 'RN-COM-03',
            mensaje: MENSAJES_COMUNIDAD.comentarioDeOtraPublicacion,
          },
        ]);
      }
      await tx.publicacion.update({
        where: { id: publicacion.id },
        data: { mejor_respuesta_id: comentario.id, resuelta: true },
      });
      if (publicacion.autor_id !== alcance.usuario_id) {
        avisos.push({
          usuario_id: publicacion.autor_id,
          titulo: 'Tu pregunta quedó resuelta.',
          enlace: ENLACE(acceso.comunidad.id, publicacion.id),
        });
      }
      return this.respuesta(tx, alcance, acceso, publicacion.id, ahora);
    });
    await this.avisar(avisos);
    return respuesta;
  }

  // ── Eliminar (RN-COM-09, máquina de publicacion.estado) ──────────────────

  /** DELETE /publicaciones/{id}: el autor, el admin y quien modera. Los puntos se mantienen. */
  async eliminarPublicacion(alcance: AlcanceSolicitud, id: string): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const p = await tx.publicacion.findUnique({
        where: { id },
        select: { id: true, comunidad_id: true, autor_id: true, estado: true },
      });
      const acceso = p === null ? null : await this.accesoOpcional(tx, alcance, p.comunidad_id);
      if (p === null || acceso === null) return this.noVisible(alcance, { publicacionId: id });
      await this.eliminar(tx, alcance, acceso, 'publicacion', p);
    });
  }

  /** DELETE /comentarios/{id}: mismas reglas que la publicación. */
  async eliminarComentario(alcance: AlcanceSolicitud, id: string): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const k = await tx.comentario.findUnique({
        where: { id },
        select: {
          id: true,
          autor_id: true,
          estado: true,
          publicacion: { select: { comunidad_id: true, estado: true } },
        },
      });
      const acceso =
        k === null ? null : await this.accesoOpcional(tx, alcance, k.publicacion.comunidad_id);
      if (k === null || acceso === null || k.publicacion.estado === 'eliminada') {
        return this.noVisible(alcance, { comentarioId: id });
      }
      await this.eliminar(tx, alcance, acceso, 'comentario', k);
    });
  }

  private async eliminar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    acceso: AccesoComunidad,
    entidad: 'publicacion' | 'comentario',
    fila: { id: string; autor_id: string; estado: 'publicada' | 'oculta' | 'eliminada' },
  ): Promise<void> {
    const propio = fila.autor_id === alcance.usuario_id;
    // Lo eliminado u oculto de otra persona no existe para quien no modera.
    if (!propio && !acceso.modera && fila.estado !== 'publicada') throw noEncontrado();
    if (!propio && !acceso.modera) throw sinPermisoComunidad();
    exigirActiva(acceso);
    if (!transicionPublicacionValida(fila.estado, 'eliminada')) {
      throw conflicto('Este contenido ya fue eliminado.', 'TRANSICION_INVALIDA');
    }
    const data = { estado: 'eliminada' as const, eliminado_en: new Date() };
    if (entidad === 'publicacion') await tx.publicacion.update({ where: { id: fila.id }, data });
    else await tx.comentario.update({ where: { id: fila.id }, data });
    if (!propio) {
      await registrarAuditoria(tx, {
        accion: `${entidad}.eliminar`,
        entidad,
        entidad_id: fila.id,
        usuario_id: alcance.usuario_id,
        empresa_id: acceso.comunidad.empresa_id,
        antes: { estado: fila.estado, autor_id: fila.autor_id },
        despues: { estado: 'eliminada' },
      });
    }
  }

  // ── Reportar (RN-COM-07) ─────────────────────────────────────────────────

  /**
   * POST /reportes-contenido: un reporte por persona y contenido (409 «Ya reportaste este
   * contenido.»); lo propio no se reporta (403). Con 3 reportes abiertos el contenido se oculta.
   * Contar los reportes de otros y ocultar lo hace el sistema: la RLS solo deja leer los propios.
   */
  async reportar(
    alcance: AlcanceSolicitud,
    dto: CrearReporteDto,
  ): Promise<ReporteContenidoRespuesta> {
    if ((dto.publicacion_id === undefined) === (dto.comentario_id === undefined)) {
      throw errorValidacion([
        {
          campo: 'publicacion_id',
          codigo: 'RN-COM-07',
          mensaje: 'Indica la publicación o el comentario que reportas.',
        },
      ]);
    }
    const objetivo = await this.objetivoDelReporte(alcance, dto);
    if (objetivo.autor_id === alcance.usuario_id) {
      throw sinPermisoComunidad('No puedes reportar tu propio contenido.');
    }
    return this.guardarReporte(alcance, dto, objetivo);
  }

  /**
   * El contenido a reportar, visible para quien reporta. Si el contenido ya está oculto y la persona
   * lo había reportado, responde 409 «Ya reportaste este contenido.» (CP-COM-18) en vez de 404.
   */
  private async objetivoDelReporte(
    alcance: AlcanceSolicitud,
    dto: CrearReporteDto,
  ): Promise<{ publicacion_id?: string; comentario_id?: string; autor_id: string }> {
    try {
      return await this.leerObjetivo(alcance, dto);
    } catch (error) {
      if (error instanceof ErrorApi && error.codigo === 'NO_ENCONTRADO') {
        const previo = await this.bd.conSistema((tx) =>
          tx.reporteContenido.count({
            where: {
              usuario_id: alcance.usuario_id,
              ...(dto.publicacion_id !== undefined
                ? { publicacion_id: dto.publicacion_id, publicacion: { estado: 'oculta' } }
                : { comentario_id: dto.comentario_id, comentario: { estado: 'oculta' } }),
            },
          }),
        );
        if (previo > 0) throw conflicto(MENSAJES_COMUNIDAD.yaReportaste);
      }
      throw error;
    }
  }

  private leerObjetivo(alcance: AlcanceSolicitud, dto: CrearReporteDto) {
    return this.bd.conAlcance(alcance, async (tx) => {
      if (dto.publicacion_id !== undefined) {
        const { publicacion } = await this.publicacionParaEscribir(tx, alcance, dto.publicacion_id);
        if (publicacion.estado !== 'publicada') throw noEncontrado();
        return { publicacion_id: publicacion.id, autor_id: publicacion.autor_id };
      }
      const k = await tx.comentario.findUnique({
        where: { id: dto.comentario_id },
        select: { id: true, autor_id: true, estado: true, publicacion_id: true },
      });
      if (k === null) return this.noVisible(alcance, { comentarioId: dto.comentario_id });
      await this.publicacionParaEscribir(tx, alcance, k.publicacion_id);
      if (k.estado !== 'publicada' && k.autor_id !== alcance.usuario_id) throw noEncontrado();
      return { comentario_id: k.id, autor_id: k.autor_id };
    });
  }

  private guardarReporte(
    alcance: AlcanceSolicitud,
    dto: CrearReporteDto,
    objetivo: { publicacion_id?: string; comentario_id?: string; autor_id: string },
  ): Promise<ReporteContenidoRespuesta> {
    return this.bd.conSistema(async (tx) => {
      const clave = 'publicacion_id' in objetivo ? objetivo.publicacion_id : objetivo.comentario_id;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reportes:${clave ?? ''}`}))`;
      const where =
        'publicacion_id' in objetivo
          ? { publicacion_id: objetivo.publicacion_id }
          : { comentario_id: objetivo.comentario_id };
      let creado: { id: string; estado: string };
      try {
        creado = await tx.reporteContenido.create({
          data: { ...where, usuario_id: alcance.usuario_id, motivo: dto.motivo },
          select: { id: true, estado: true },
        });
      } catch (error) {
        if (esViolacionUnica(error)) throw conflicto(MENSAJES_COMUNIDAD.yaReportaste);
        throw error;
      }
      const abiertos = await tx.reporteContenido.count({ where: { ...where, estado: 'abierto' } });
      if ('publicacion_id' in objetivo && objetivo.publicacion_id !== undefined) {
        const p = await tx.publicacion.findUniqueOrThrow({
          where: { id: objetivo.publicacion_id },
          select: { estado: true },
        });
        if (debeOcultarse(p.estado, abiertos)) {
          await tx.publicacion.update({
            where: { id: objetivo.publicacion_id },
            data: { estado: 'oculta' },
          });
        }
      } else {
        const k = await tx.comentario.findUniqueOrThrow({
          where: { id: objetivo.comentario_id },
          select: { estado: true },
        });
        if (debeOcultarse(k.estado, abiertos)) {
          await tx.comentario.update({
            where: { id: objetivo.comentario_id },
            data: { estado: 'oculta' },
          });
        }
      }
      return creado;
    });
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  /**
   * Comunidad donde la persona va a escribir. Si no la ve, distingue la archivada de la que no existe
   * para ella: si es de su empresa y era miembro (o la supervisa), 409 «Esta comunidad está
   * archivada.» (CP-COM-14); si no, 404 (decisión #9).
   */
  private async paraEscribir(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    comunidadId: string,
  ): Promise<AccesoComunidad> {
    const acceso = await this.accesoOpcional(tx, alcance, comunidadId);
    if (acceso === null) return this.noVisible(alcance, { comunidadId });
    exigirActiva(acceso);
    return acceso;
  }

  private async accesoOpcional(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    comunidadId: string,
  ): Promise<AccesoComunidad | null> {
    const c = await tx.comunidad.findUnique({
      where: { id: comunidadId },
      select: SELECCION_COMUNIDAD,
    });
    if (c === null || c.empresa_id !== alcance.empresa_id) return null;
    const acceso = await accesoA(tx, alcance, c);
    return acceso.participa ? acceso : null;
  }

  private async publicacionParaEscribir(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
    tipo?: TipoPublicacion,
  ): Promise<ContextoPublicacion> {
    const p = await tx.publicacion.findUnique({
      where: { id },
      select: {
        id: true,
        comunidad_id: true,
        autor_id: true,
        tipo: true,
        texto: true,
        estado: true,
        opciones_encuesta: true,
        cierra_en: true,
        evento_fecha: true,
        evento_cupos: true,
        requiere_confirmacion: true,
        resuelta: true,
      },
    });
    if (p === null) return this.noVisible(alcance, { publicacionId: id });
    const acceso = await this.paraEscribir(tx, alcance, p.comunidad_id);
    const visible =
      p.estado === 'publicada' || (p.estado === 'oculta' && p.autor_id === alcance.usuario_id);
    if (!visible) throw noEncontrado();
    if (tipo !== undefined && p.tipo !== tipo) throw noEncontrado();
    return { acceso, publicacion: p };
  }

  /**
   * La persona no ve el contenido: 409 si es de una comunidad archivada de su empresa donde era
   * miembro (o que supervisa); si no, 404 sin revelar que existe.
   */
  private async noVisible(
    alcance: AlcanceSolicitud,
    ref: { comunidadId?: string; publicacionId?: string; comentarioId?: string },
  ): Promise<never> {
    const archivada = await this.bd.conSistema(async (tx) => {
      let comunidadId = ref.comunidadId ?? null;
      if (ref.publicacionId !== undefined) {
        comunidadId =
          (
            await tx.publicacion.findUnique({
              where: { id: ref.publicacionId },
              select: { comunidad_id: true },
            })
          )?.comunidad_id ?? null;
      }
      if (ref.comentarioId !== undefined) {
        comunidadId =
          (
            await tx.comentario.findUnique({
              where: { id: ref.comentarioId },
              select: { publicacion: { select: { comunidad_id: true } } },
            })
          )?.publicacion.comunidad_id ?? null;
      }
      if (comunidadId === null) return false;
      const c = await tx.comunidad.findUnique({
        where: { id: comunidadId },
        select: { id: true, empresa_id: true, estado: true, tipo: true, sede_id: true },
      });
      if (c === null || c.estado !== 'archivada' || c.empresa_id !== alcance.empresa_id)
        return false;
      if (supervisaComunidad(alcance, c)) return true;
      const miembro = await tx.miembroComunidad.count({
        where: { comunidad_id: c.id, usuario_id: alcance.usuario_id },
      });
      return miembro > 0;
    });
    if (archivada) throw conflicto(MENSAJES_COMUNIDAD.archivada);
    throw noEncontrado();
  }

  /** Avisos de la campana (P-132, punto 10), sin correo ni WhatsApp. Un fallo no deshace lo hecho. */
  private async avisar(avisos: readonly Aviso[]): Promise<void> {
    if (avisos.length === 0) return;
    try {
      await this.bd.conSistema((tx) =>
        tx.notificacion.createMany({
          data: avisos.map((a) => ({
            usuario_id: a.usuario_id,
            tipo: TIPO_AVISO,
            titulo: a.titulo,
            enlace: a.enlace,
          })),
        }),
      );
    } catch (error) {
      this.logger.error('No se pudieron dejar los avisos de la comunidad.', error);
    }
  }
}

/** Distintivo del autor en la comunidad: Admin, Supervisor (de la sede) o Moderador. */
function distintivo(
  a: FilaAutor,
  acceso: AccesoComunidad,
  moderadores: ReadonlySet<string>,
): string | null {
  if (a.roles.some((r) => r.rol.clave === 'admin_empresa')) return 'Admin';
  const c = acceso.comunidad;
  if (
    c.tipo === 'sede' &&
    a.roles.some(
      (r) => r.rol.clave === 'supervisor' && r.sede_id !== null && r.sede_id === c.sede_id,
    )
  ) {
    return 'Supervisor';
  }
  if (moderadores.has(a.id)) return 'Moderador';
  return null;
}
