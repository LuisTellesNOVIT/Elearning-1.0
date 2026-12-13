import { Inject, Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  avanceRecalculado,
  ESTADOS_QUE_TOMAN_VERSION_NUEVA,
  MENSAJES_LECCION,
  MIMES,
  normalizarTituloLeccion,
  TIPOS_CON_RECURSO,
  type TipoLeccion,
  validarEnlaceHttps,
  validarTextoLeccion,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { conflicto, errorDeRegla, errorValidacion } from '../../comun/errores-negocio.js';
import { noEncontrado } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  type ContenidoPrincipal,
  type CursoEnEdicion,
  cursoParaEditar,
  huellaContenido,
  INCLUIR_LECCION,
  mismoContenido,
  moduloParaEditar,
  respuestaLeccion,
  yaPublicado,
} from './apoyo.js';
import { FIRMA_CONTENIDO_SCORM, type FirmaContenidoScorm } from './contenido-scorm.js';
import type {
  CrearLeccionDto,
  CrearModuloDto,
  EditarLeccionDto,
  EditarModuloDto,
  LeccionEditadaRespuesta,
  MaterialDto,
  ModuloEditadoRespuesta,
  ResultadoEdicionRespuesta,
} from './cursos-gestion.dto.js';
import { SUBIDAS_FIRMADAS, type SubidasFirmadas } from './subidas-firmadas.js';

/** Propuestos en la pregunta de HU-A03. */
export const MENSAJES_ESTRUCTURA = {
  recursoTipo: 'El archivo no corresponde al tipo de lección.',
  recursoSinSubir: 'El archivo aún no termina de subirse. Confírmalo antes de usarlo.',
  scormNoListo: 'El paquete SCORM no está listo: revisa su estado en el editor.',
  materialTipo: 'Los materiales de apoyo son imágenes, PDF u otros archivos.',
  leccionConAvanceCerrado:
    'La lección tiene avance o notas de trabajadores que ya terminaron el curso: edítala en lugar de eliminarla.',
} as const;

const ABIERTAS = { estado: { in: [...ESTADOS_QUE_TOMAN_VERSION_NUEVA] } };

/**
 * Módulos y lecciones del editor (07 §4, RN-CUR-09) y versiones del curso (RN-CUR-05, decisión #23,
 * propuesta de P-80 #158): en un curso ya publicado, crear, eliminar o cambiar el contenido principal
 * de una lección crea la versión N+1 en la misma operación. Las matrículas no_iniciado y en_curso
 * pasan a ella: conservan el avance de las lecciones con el mismo hash_contenido, las lecciones
 * nuevas o cambiadas quedan pendientes y avance_pct se recalcula. completado, aprobado y
 * desaprobado no se tocan. El título, la duración, el orden y los materiales no crean versión.
 */
@Injectable()
export class EstructuraService {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(SUBIDAS_FIRMADAS) private readonly subidas: SubidasFirmadas,
    @Inject(FIRMA_CONTENIDO_SCORM) private readonly firmaScorm: FirmaContenidoScorm,
  ) {}

  // ── Módulos ───────────────────────────────────────────────────────────────

  async crearModulo(
    alcance: AlcanceSolicitud,
    cursoId: string,
    dto: CrearModuloDto,
  ): Promise<ModuloEditadoRespuesta> {
    const titulo = valor(normalizarTituloLeccion(dto.titulo), 'titulo');
    return this.bd.conAlcance(alcance, async (tx) => {
      const curso = await cursoParaEditar(tx, alcance, cursoId);
      const ultimo = await tx.modulo.aggregate({
        where: { curso_id: cursoId },
        _max: { orden: true },
      });
      const m = await tx.modulo.create({
        data: { curso_id: cursoId, titulo, orden: (ultimo._max.orden ?? 0) + 1 },
      });
      return {
        ...sinVersion(curso),
        modulo: { id: m.id, curso_id: m.curso_id, titulo: m.titulo, orden: m.orden, lecciones: [] },
      };
    });
  }

  async editarModulo(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarModuloDto,
  ): Promise<ModuloEditadoRespuesta> {
    const titulo =
      dto.titulo === undefined ? undefined : valor(normalizarTituloLeccion(dto.titulo), 'titulo');
    return this.bd.conAlcance(alcance, async (tx) => {
      const m = await moduloParaEditar(tx, alcance, id);
      if (titulo !== undefined) await tx.modulo.update({ where: { id }, data: { titulo } });
      if (dto.orden !== undefined) await this.reordenarModulos(tx, m.curso.id, id, dto.orden);
      return { ...sinVersion(m.curso), modulo: await this.leerModulo(tx, id) };
    });
  }

  /** Elimina el módulo con sus lecciones; en un curso publicado crea versión (RN-CUR-05). */
  async eliminarModulo(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<ResultadoEdicionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const m = await moduloParaEditar(tx, alcance, id);
      const lecciones = await tx.leccion.findMany({
        where: { modulo_id: id },
        select: { id: true },
      });
      const ids = lecciones.map((l) => l.id);
      const r = await this.cambiarContenido(
        tx,
        alcance,
        m.curso,
        { cambiadas: [], eliminadas: ids },
        ip,
      );
      await tx.modulo.delete({ where: { id } });
      await this.renumerarModulos(tx, m.curso.id);
      return r;
    });
  }

  // ── Lecciones ─────────────────────────────────────────────────────────────

  async crearLeccion(
    alcance: AlcanceSolicitud,
    moduloId: string,
    dto: CrearLeccionDto,
    ip: string | null,
  ): Promise<LeccionEditadaRespuesta> {
    const titulo = valor(normalizarTituloLeccion(dto.titulo), 'titulo');
    return this.bd.conAlcance(alcance, async (tx) => {
      const m = await moduloParaEditar(tx, alcance, moduloId);
      const contenido = await this.contenido(tx, m.curso, dto.tipo, dto, null);
      const ultimo = await tx.leccion.aggregate({
        where: { modulo_id: moduloId },
        _max: { orden: true },
      });
      const l = await tx.leccion.create({
        data: {
          modulo_id: moduloId,
          titulo,
          tipo: dto.tipo,
          duracion_min: dto.duracion_min ?? 0,
          orden: (ultimo._max.orden ?? 0) + 1,
          ...contenido,
          permite_offline: dto.permite_offline ?? false,
          hash_contenido: huellaContenido({ tipo: dto.tipo, ...contenido }),
        },
      });
      if (dto.materiales !== undefined)
        await this.guardarMateriales(tx, m.curso, l.id, dto.materiales);
      // Una lección nueva queda pendiente para quien está cursando: avance recalculado.
      const r = await this.cambiarContenido(
        tx,
        alcance,
        m.curso,
        { cambiadas: [l.id], eliminadas: [] },
        ip,
      );
      return { ...r, leccion: await this.leerLeccion(tx, l.id) };
    });
  }

  async editarLeccion(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarLeccionDto,
    ip: string | null,
  ): Promise<LeccionEditadaRespuesta> {
    const titulo =
      dto.titulo === undefined ? undefined : valor(normalizarTituloLeccion(dto.titulo), 'titulo');
    return this.bd.conAlcance(alcance, async (tx) => {
      const actual = await tx.leccion.findFirst({ where: { id } });
      if (actual === null) throw noEncontrado();
      const m = await moduloParaEditar(tx, alcance, actual.modulo_id);
      if (actual.tipo === 'sesion_vivo' && dto.tipo === undefined) {
        throw errorValidacion([
          { campo: 'tipo', codigo: 'RN-CUR-09', mensaje: MENSAJES_LECCION.sesionVivo },
        ]);
      }
      const tipo = dto.tipo ?? (actual.tipo as TipoLeccion);
      const tocaContenido =
        dto.tipo !== undefined ||
        dto.recurso_id !== undefined ||
        dto.contenido_texto !== undefined ||
        dto.url !== undefined;
      const anterior: ContenidoPrincipal = {
        tipo: actual.tipo,
        recurso_id: actual.recurso_id,
        contenido_texto: actual.contenido_texto,
        url: actual.url,
      };
      const nuevo = tocaContenido ? await this.contenido(tx, m.curso, tipo, dto, actual) : null;
      const datosNuevos =
        nuevo !== null && !mismoContenido(anterior, { tipo, ...nuevo })
          ? { tipo, ...nuevo, hash_contenido: huellaContenido({ tipo, ...nuevo }) }
          : null;
      const cambio = datosNuevos !== null;
      await tx.leccion.update({
        where: { id },
        data: {
          ...(titulo === undefined ? {} : { titulo }),
          ...(dto.duracion_min === undefined ? {} : { duracion_min: dto.duracion_min }),
          ...(dto.permite_offline === undefined ? {} : { permite_offline: dto.permite_offline }),
          ...(datosNuevos ?? {}),
        },
      });
      if (dto.materiales !== undefined)
        await this.guardarMateriales(tx, m.curso, id, dto.materiales);
      if (dto.orden !== undefined)
        await this.reordenarLecciones(tx, actual.modulo_id, id, dto.orden);
      const r = cambio
        ? await this.cambiarContenido(tx, alcance, m.curso, { cambiadas: [id], eliminadas: [] }, ip)
        : sinVersion(m.curso);
      return { ...r, leccion: await this.leerLeccion(tx, id) };
    });
  }

  async eliminarLeccion(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<ResultadoEdicionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const l = await tx.leccion.findFirst({ where: { id }, select: { modulo_id: true } });
      if (l === null) throw noEncontrado();
      const m = await moduloParaEditar(tx, alcance, l.modulo_id);
      const r = await this.cambiarContenido(
        tx,
        alcance,
        m.curso,
        { cambiadas: [], eliminadas: [id] },
        ip,
      );
      await this.renumerarLecciones(tx, l.modulo_id);
      return r;
    });
  }

  // ── Contenido de la lección (RN-CUR-09) ───────────────────────────────────

  /**
   * Contenido principal según el tipo: texto en contenido_texto (saneado), enlace en url (https) y
   * los demás en recurso_id. Lo que no corresponde al tipo queda nulo. Si un campo no viene y el
   * tipo no cambia, se conserva el que tenía.
   */
  private async contenido(
    tx: TransaccionPrisma,
    curso: CursoEnEdicion,
    tipo: TipoLeccion,
    dto: Pick<EditarLeccionDto, 'recurso_id' | 'contenido_texto' | 'url'>,
    actual: {
      tipo: string;
      recurso_id: string | null;
      contenido_texto: string | null;
      url: string | null;
    } | null,
  ): Promise<Omit<ContenidoPrincipal, 'tipo'>> {
    const mismoTipo = actual !== null && actual.tipo === tipo;
    if (tipo === 'texto') {
      const texto = dto.contenido_texto ?? (mismoTipo ? actual.contenido_texto : null) ?? '';
      // Lo que ya está guardado ya está saneado: se vuelve a sanear igual (idempotente).
      return {
        recurso_id: null,
        contenido_texto: valor(validarTextoLeccion(texto), 'contenido_texto'),
        url: null,
      };
    }
    if (tipo === 'enlace') {
      const url = dto.url ?? (mismoTipo ? actual.url : null) ?? '';
      return {
        recurso_id: null,
        contenido_texto: null,
        url: valor(validarEnlaceHttps(url), 'url'),
      };
    }
    if (!TIPOS_CON_RECURSO.includes(tipo)) {
      throw errorValidacion([
        { campo: 'tipo', codigo: 'RN-CUR-09', mensaje: MENSAJES_LECCION.sesionVivo },
      ]);
    }
    const recursoId = dto.recurso_id ?? (mismoTipo ? actual.recurso_id : null);
    if (recursoId === null) {
      throw errorValidacion([
        { campo: 'recurso_id', codigo: 'RN-CUR-09', mensaje: MENSAJES_LECCION.recursoFalta },
      ]);
    }
    if (recursoId !== actual?.recurso_id || !mismoTipo) {
      await this.exigirRecursoDeLeccion(tx, curso, tipo, recursoId);
    }
    return { recurso_id: recursoId, contenido_texto: null, url: null };
  }

  /** El recurso es del mismo curso (empresa), ya está subido y corresponde al tipo de lección. */
  private async exigirRecursoDeLeccion(
    tx: TransaccionPrisma,
    curso: CursoEnEdicion,
    tipo: TipoLeccion,
    recursoId: string,
  ): Promise<void> {
    const campo = 'recurso_id';
    const r = await tx.recurso.findFirst({
      where: { id: recursoId },
      include: { paquetes: { orderBy: { creado_en: 'desc' }, take: 1 } },
    });
    if (r === null || r.empresa_id !== curso.empresa_id) throw noEncontrado();
    const coincide =
      (tipo === 'video' && r.tipo === 'video') ||
      (tipo === 'pdf' && r.tipo === 'pdf') ||
      (tipo === 'presentacion' && MIMES.presentacion.includes(r.mime)) ||
      (tipo === 'scorm' && r.tipo === 'scorm');
    if (!coincide) {
      throw errorValidacion([
        { campo, codigo: 'RN-CUR-09', mensaje: MENSAJES_ESTRUCTURA.recursoTipo },
      ]);
    }
    if (tipo === 'scorm') {
      // CP-CUR-14: un paquete con error (sin manifiesto, xAPI) no se puede usar en la lección.
      if (r.paquetes[0]?.estado !== 'listo') {
        throw errorValidacion([
          { campo, codigo: 'RN-CUR-10', mensaje: MENSAJES_ESTRUCTURA.scormNoListo },
        ]);
      }
      return;
    }
    if ((await this.subidas.tamano(r.s3_key)) === null) {
      throw errorValidacion([
        { campo, codigo: 'RN-CUR-06', mensaje: MENSAJES_ESTRUCTURA.recursoSinSubir },
      ]);
    }
  }

  /** RN-CUR-09 · Materiales de apoyo: reemplaza la lista. No crea versión ni cambia el avance. */
  private async guardarMateriales(
    tx: TransaccionPrisma,
    curso: CursoEnEdicion,
    leccionId: string,
    materiales: readonly MaterialDto[],
  ): Promise<void> {
    for (const [i, mat] of materiales.entries()) {
      const r = await tx.recurso.findFirst({ where: { id: mat.recurso_id } });
      if (r === null || r.empresa_id !== curso.empresa_id) throw noEncontrado();
      const campo = `materiales.${i}.recurso_id`;
      if (!['imagen', 'pdf', 'otro'].includes(r.tipo)) {
        throw errorValidacion([
          { campo, codigo: 'RN-CUR-09', mensaje: MENSAJES_ESTRUCTURA.materialTipo },
        ]);
      }
      if ((await this.subidas.tamano(r.s3_key)) === null) {
        throw errorValidacion([
          { campo, codigo: 'RN-CUR-06', mensaje: MENSAJES_ESTRUCTURA.recursoSinSubir },
        ]);
      }
      if (mat.nombre.trim() === '') {
        throw errorValidacion([
          {
            campo: `materiales.${i}.nombre`,
            codigo: 'RN-CUR-09',
            mensaje: 'Escribe el nombre del material.',
          },
        ]);
      }
    }
    await tx.leccionMaterial.deleteMany({ where: { leccion_id: leccionId } });
    if (materiales.length > 0) {
      await tx.leccionMaterial.createMany({
        data: materiales.map((mat, i) => ({
          leccion_id: leccionId,
          recurso_id: mat.recurso_id,
          nombre: mat.nombre.trim(),
          orden: i + 1,
        })),
      });
    }
  }

  // ── RN-CUR-05 · Versión nueva ─────────────────────────────────────────────

  /**
   * Aplica un cambio de contenido. `cambiadas`: lecciones nuevas o con otro contenido principal;
   * `eliminadas`: lecciones que se borran aquí. En un curso que nunca se publicó solo borra.
   */
  private async cambiarContenido(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    curso: CursoEnEdicion,
    cambio: { cambiadas: string[]; eliminadas: string[] },
    ip: string | null,
  ): Promise<Edicion> {
    const publicado = yaPublicado(curso);
    if (cambio.eliminadas.length > 0) {
      if (publicado) {
        // Quien ya terminó conserva su avance y sus notas (RN-CUR-05): esas lecciones no se borran.
        const cerradas = await tx.progresoLeccion.count({
          where: {
            leccion_id: { in: cambio.eliminadas },
            matricula: { estado: { notIn: [...ESTADOS_QUE_TOMAN_VERSION_NUEVA] } },
          },
        });
        const notas = await tx.notaPersonal.count({
          where: { leccion_id: { in: cambio.eliminadas } },
        });
        if (cerradas > 0 || notas > 0) throw conflicto(MENSAJES_ESTRUCTURA.leccionConAvanceCerrado);
        await tx.scormEjecucion.deleteMany({ where: { leccion_id: { in: cambio.eliminadas } } });
        await tx.progresoLeccion.deleteMany({ where: { leccion_id: { in: cambio.eliminadas } } });
      }
      await tx.leccionMaterial.deleteMany({ where: { leccion_id: { in: cambio.eliminadas } } });
      await tx.leccion.deleteMany({ where: { id: { in: cambio.eliminadas } } });
    }
    if (!publicado) return sinVersion(curso);

    const version = curso.version + 1;
    const matriculas = await tx.matricula.findMany({
      where: { curso_id: curso.id, ...ABIERTAS },
      select: { id: true },
    });
    const ids = matriculas.map((x) => x.id);
    if (ids.length > 0 && cambio.cambiadas.length > 0) {
      // Las lecciones cambiadas quedan pendientes para quien está cursando.
      await tx.scormEjecucion.deleteMany({
        where: { matricula_id: { in: ids }, leccion_id: { in: cambio.cambiadas } },
      });
      await tx.progresoLeccion.updateMany({
        where: { matricula_id: { in: ids }, leccion_id: { in: cambio.cambiadas } },
        data: { estado: 'pendiente', posicion_seg: 0, pct_visto: 0, completada_en: null },
      });
    }
    if (ids.length > 0) {
      const lecciones = await tx.leccion.findMany({
        where: { modulo: { curso_id: curso.id } },
        select: { id: true },
      });
      const completadas = await tx.progresoLeccion.groupBy({
        by: ['matricula_id'],
        where: {
          matricula_id: { in: ids },
          estado: 'completada',
          leccion_id: { in: lecciones.map((l) => l.id) },
        },
        _count: { _all: true },
      });
      const porMatricula = new Map(completadas.map((c) => [c.matricula_id, c._count._all]));
      for (const id of ids) {
        await tx.matricula.update({
          where: { id },
          data: {
            version_curso: version,
            avance_pct: avanceRecalculado(lecciones.length, porMatricula.get(id) ?? 0),
          },
        });
      }
    }
    await tx.curso.update({ where: { id: curso.id }, data: { version } });
    await registrarAuditoria(tx, {
      usuario_id: alcance.usuario_id,
      empresa_id: curso.empresa_id,
      accion: 'curso.version',
      entidad: 'curso',
      entidad_id: curso.id,
      antes: { version: curso.version },
      despues: {
        version,
        lecciones_cambiadas: cambio.cambiadas,
        lecciones_eliminadas: cambio.eliminadas,
        matriculas_actualizadas: ids.length,
      },
      ip,
    });
    curso.version = version;
    return { version, version_nueva: true, matriculas_actualizadas: ids.length };
  }

  // ── Orden ─────────────────────────────────────────────────────────────────

  /** Mueve el módulo a la posición pedida; el orden es único en el curso. */
  private async reordenarModulos(
    tx: TransaccionPrisma,
    cursoId: string,
    id: string,
    posicion: number,
  ) {
    const modulos = await tx.modulo.findMany({
      where: { curso_id: cursoId },
      orderBy: { orden: 'asc' },
      select: { id: true },
    });
    const resto = modulos.filter((x) => x.id !== id).map((x) => x.id);
    resto.splice(Math.min(posicion, modulos.length) - 1, 0, id);
    await this.aplicarOrdenModulos(tx, resto);
  }

  private async renumerarModulos(tx: TransaccionPrisma, cursoId: string) {
    const modulos = await tx.modulo.findMany({
      where: { curso_id: cursoId },
      orderBy: { orden: 'asc' },
      select: { id: true },
    });
    await this.aplicarOrdenModulos(
      tx,
      modulos.map((x) => x.id),
    );
  }

  /** Dos pasos (negativos y luego finales) para no chocar con el índice único (curso_id, orden). */
  private async aplicarOrdenModulos(tx: TransaccionPrisma, ids: readonly string[]) {
    for (const [i, id] of ids.entries())
      await tx.modulo.update({ where: { id }, data: { orden: -(i + 1) } });
    for (const [i, id] of ids.entries())
      await tx.modulo.update({ where: { id }, data: { orden: i + 1 } });
  }

  private async reordenarLecciones(
    tx: TransaccionPrisma,
    moduloId: string,
    id: string,
    posicion: number,
  ) {
    const lecciones = await tx.leccion.findMany({
      where: { modulo_id: moduloId },
      orderBy: { orden: 'asc' },
      select: { id: true },
    });
    const resto = lecciones.filter((x) => x.id !== id).map((x) => x.id);
    resto.splice(Math.min(posicion, lecciones.length) - 1, 0, id);
    for (const [i, lid] of resto.entries())
      await tx.leccion.update({ where: { id: lid }, data: { orden: i + 1 } });
  }

  private async renumerarLecciones(tx: TransaccionPrisma, moduloId: string) {
    const lecciones = await tx.leccion.findMany({
      where: { modulo_id: moduloId },
      orderBy: { orden: 'asc' },
      select: { id: true },
    });
    for (const [i, l] of lecciones.entries())
      await tx.leccion.update({ where: { id: l.id }, data: { orden: i + 1 } });
  }

  // ── Lectura ───────────────────────────────────────────────────────────────

  private vista = (p: { id: string; punto_entrada: string }) =>
    this.firmaScorm.url(p.id, p.punto_entrada);

  private async leerLeccion(tx: TransaccionPrisma, id: string) {
    const l = await tx.leccion.findUniqueOrThrow({ where: { id }, include: INCLUIR_LECCION });
    return respuestaLeccion(l, this.vista);
  }

  private async leerModulo(tx: TransaccionPrisma, id: string) {
    const m = await tx.modulo.findUniqueOrThrow({
      where: { id },
      include: { lecciones: { orderBy: { orden: 'asc' }, include: INCLUIR_LECCION } },
    });
    return {
      id: m.id,
      curso_id: m.curso_id,
      titulo: m.titulo,
      orden: m.orden,
      lecciones: m.lecciones.map((l) => respuestaLeccion(l, this.vista)),
    };
  }
}

/** Resultado de un cambio (objeto plano de ResultadoEdicionRespuesta). */
interface Edicion {
  version: number;
  version_nueva: boolean;
  matriculas_actualizadas: number;
}

function sinVersion(curso: CursoEnEdicion): Edicion {
  return { version: curso.version, version_nueva: false, matriculas_actualizadas: 0 };
}

function valor<T>(
  r: { ok: true; valor: T } | { ok: false; error: Parameters<typeof errorDeRegla>[0] },
  campo: string,
): T {
  if (!r.ok) throw errorDeRegla(r.error, campo);
  return r.valor;
}
