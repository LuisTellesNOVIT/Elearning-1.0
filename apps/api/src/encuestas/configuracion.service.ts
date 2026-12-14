import { Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  claveCategoria,
  ENCUESTA_INICIAL,
  ERROR_CATEGORIA_EN_USO,
  errorCategoriaRepetida,
  validarEnvio,
  validarNombreCategoria,
  validarPreguntas,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { exigirEmpresaEnAlcance } from '../certificacion/calificaciones/calificaciones.service.js';
import { errorDeRegla, errorValidacion, esViolacionUnica } from '../comun/errores-negocio.js';
import { empresaDeLaExportacion } from '../reportes/exportaciones-reporte.service.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type {
  CategoriaRespuesta,
  EncuestaGuardadaRespuesta,
  EncuestaRespuesta,
  GuardarEncuestaDto,
} from './encuestas.dto.js';

const SELECCION_ENCUESTA = {
  id: true,
  empresa_id: true,
  nombre: true,
  activa: true,
  disparadores: true,
  canales: true,
  recordatorio_dias: true,
  vigencia_enlace_dias: true,
  creado_en: true,
  preguntas: {
    orderBy: { orden: 'asc' },
    select: {
      id: true,
      texto: true,
      tipo_respuesta: true,
      categoria_id: true,
      orden: true,
      categoria: { select: { nombre: true } },
    },
  },
} as const;

type EncuestaLeida = Awaited<ReturnType<typeof leerActual>>;

/**
 * Encuesta actual de la empresa (P-115, #214): la activa o, si ninguna lo está, la más reciente.
 */
async function leerActual(tx: TransaccionPrisma, empresaId: string) {
  return tx.encuesta.findFirst({
    where: { empresa_id: empresaId },
    orderBy: [{ activa: 'desc' }, { creado_en: 'desc' }, { id: 'desc' }],
    select: SELECCION_ENCUESTA,
  });
}

/**
 * RN-ENC-01 (P-115, #214): toda empresa tiene su encuesta inicial, inactiva hasta que el admin la
 * active, con las 5 categorías semilla y una pregunta sugerida por categoría. Idempotente y en fila
 * por empresa (candado de la transacción). La llaman Encuestas al primer uso y, al crear empresas,
 * la consola (HU-S01) y Emifast (HU-E01). Devuelve la encuesta actual.
 */
export async function asegurarEncuestaInicial(
  tx: TransaccionPrisma,
  empresaId: string,
): Promise<{ id: string }> {
  const e = await encuestaActual(tx, empresaId);
  return { id: e.id };
}

async function encuestaActual(
  tx: TransaccionPrisma,
  empresaId: string,
): Promise<NonNullable<EncuestaLeida>> {
  const existente = await leerActual(tx, empresaId);
  if (existente !== null) return existente;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`encuesta-inicial:${empresaId}`}))`;
  const otra = await leerActual(tx, empresaId);
  if (otra !== null) return otra;

  const categorias = await tx.categoriaEvaluacion.findMany({
    where: { empresa_id: empresaId },
    select: { id: true, nombre: true, orden: true },
  });
  const porClave = new Map(categorias.map((c) => [claveCategoria(c.nombre), c.id]));
  let orden = categorias.reduce((m, c) => Math.max(m, c.orden), 0);
  const ids: string[] = [];
  for (const c of ENCUESTA_INICIAL.categorias) {
    let id = porClave.get(claveCategoria(c.nombre));
    if (id === undefined) {
      orden += 1;
      id = (
        await tx.categoriaEvaluacion.create({
          data: { empresa_id: empresaId, nombre: c.nombre, orden },
          select: { id: true },
        })
      ).id;
    }
    ids.push(id);
  }
  await tx.encuesta.create({
    data: {
      empresa_id: empresaId,
      nombre: ENCUESTA_INICIAL.nombre,
      activa: false,
      disparadores: [...ENCUESTA_INICIAL.disparadores],
      canales: [...ENCUESTA_INICIAL.canales],
      recordatorio_dias: ENCUESTA_INICIAL.recordatorio_dias,
      vigencia_enlace_dias: ENCUESTA_INICIAL.vigencia_enlace_dias,
      preguntas: {
        create: ENCUESTA_INICIAL.categorias.map((c, i) => ({
          categoria_id: ids[i] as string,
          texto: c.pregunta,
          tipo_respuesta: c.tipo,
          orden: i + 1,
        })),
      },
    },
  });
  const creada = await leerActual(tx, empresaId);
  if (creada === null) throw new Error('No se pudo crear la encuesta inicial.');
  return creada;
}

/**
 * Configuración de la encuesta y categorías (07 §10, HU-A11 #82): GET · PUT /encuestas/actual
 * (RN-ENC-01, RN-ENC-03, RN-ENC-04, RN-ENC-07; versiones de P-115 #214) y GET · POST · PATCH ·
 * DELETE /encuestas/categorias (RN-ENC-02). AE su empresa; SA indica empresa_id.
 */
@Injectable()
export class ConfiguracionEncuestaService {
  constructor(private readonly bd: BaseDatos) {}

  async obtener(alcance: AlcanceSolicitud, empresaPedida?: string): Promise<EncuestaRespuesta> {
    const empresaId = empresaDeLaExportacion(alcance, empresaPedida);
    return this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresaEnAlcance(tx, alcance, empresaId);
      return vista(tx, await encuestaActual(tx, empresaId));
    });
  }

  /**
   * PUT /encuestas/actual. Sin respuestas se edita en el lugar; con respuestas no se toca: se crea
   * una versión nueva con lo enviado y la anterior queda inactiva con sus preguntas y respuestas
   * (RN-ENC-03, CP-ENC-15). Cambiar solo «activa» no crea versión. Queda auditado (RN-SEG-12).
   */
  async guardar(
    alcance: AlcanceSolicitud,
    empresaPedida: string | undefined,
    dto: GuardarEncuestaDto,
    ip: string | null,
  ): Promise<EncuestaGuardadaRespuesta> {
    const empresaId = empresaDeLaExportacion(alcance, empresaPedida);
    return this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresaEnAlcance(tx, alcance, empresaId);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`encuesta:${empresaId}`}))`;
      const actual = await encuestaActual(tx, empresaId);
      const categorias = await tx.categoriaEvaluacion.findMany({
        where: { empresa_id: empresaId },
        select: { id: true },
      });
      const p = validarPreguntas(dto.preguntas, new Set(categorias.map((c) => c.id)));
      const e = validarEnvio({
        disparadores: dto.disparadores,
        canales: dto.canales,
        recordatorio_dias: dto.recordatorio_dias,
      });
      const errores = [...p.errores, ...e.errores];
      if (errores.length > 0) {
        throw errorValidacion(
          errores.map((x) => ({ campo: x.campo, codigo: x.regla, mensaje: x.mensaje })),
        );
      }
      const datos = {
        disparadores: e.disparadores,
        canales: e.canales,
        recordatorio_dias: e.recordatorio_dias,
      };
      const mismoContenido =
        mismaLista(actual.disparadores, datos.disparadores) &&
        mismaLista(actual.canales, datos.canales) &&
        actual.recordatorio_dias === datos.recordatorio_dias &&
        actual.preguntas.length === p.preguntas.length &&
        actual.preguntas.every((q, i) => {
          const n = p.preguntas[i];
          return (
            n !== undefined &&
            q.texto === n.texto &&
            q.tipo_respuesta === n.tipo_respuesta &&
            q.categoria_id === n.categoria_id
          );
        });
      const conRespuestas =
        (await tx.respuestaEncuesta.count({ where: { envio: { encuesta_id: actual.id } } })) > 0;
      const versionNueva = conRespuestas && !mismoContenido;
      const preguntas = p.preguntas.map((q, i) => ({ ...q, orden: i + 1 }));

      let id = actual.id;
      if (versionNueva) {
        // P-115: una sola activa por empresa; la anterior se conserva intacta.
        await tx.encuesta.updateMany({
          where: { empresa_id: empresaId, activa: true },
          data: { activa: false },
        });
        id = (
          await tx.encuesta.create({
            data: {
              empresa_id: empresaId,
              nombre: actual.nombre,
              activa: dto.activa,
              vigencia_enlace_dias: actual.vigencia_enlace_dias,
              ...datos,
              preguntas: { create: preguntas },
            },
            select: { id: true },
          })
        ).id;
      } else {
        if (dto.activa) {
          await tx.encuesta.updateMany({
            where: { empresa_id: empresaId, activa: true, id: { not: actual.id } },
            data: { activa: false },
          });
        }
        await tx.encuesta.update({
          where: { id: actual.id },
          data: { activa: dto.activa, ...datos },
        });
        if (!mismoContenido) {
          // Sin respuestas, ningún respuesta_item apunta a estas preguntas.
          await tx.preguntaEncuesta.deleteMany({ where: { encuesta_id: actual.id } });
          await tx.preguntaEncuesta.createMany({
            data: preguntas.map((q) => ({ ...q, encuesta_id: actual.id })),
          });
        }
      }
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        accion: 'encuesta.configurar',
        entidad: 'encuesta',
        entidad_id: id,
        antes: {
          id: actual.id,
          activa: actual.activa,
          preguntas: actual.preguntas.length,
          disparadores: actual.disparadores,
          canales: actual.canales,
          recordatorio_dias: actual.recordatorio_dias,
        },
        despues: {
          activa: dto.activa,
          preguntas: preguntas.length,
          ...datos,
          version_nueva: versionNueva,
        },
        ip,
      });
      const guardada = await tx.encuesta.findUniqueOrThrow({
        where: { id },
        select: SELECCION_ENCUESTA,
      });
      return Object.assign(await vista(tx, guardada), { version_nueva: versionNueva });
    });
  }

  // ── Categorías (RN-ENC-02) ─────────────────────────────────────────────────

  async listarCategorias(
    alcance: AlcanceSolicitud,
    empresaPedida?: string,
  ): Promise<{ datos: CategoriaRespuesta[] }> {
    const empresaId = empresaDeLaExportacion(alcance, empresaPedida);
    return this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresaEnAlcance(tx, alcance, empresaId);
      const actual = await encuestaActual(tx, empresaId);
      const categorias = await tx.categoriaEvaluacion.findMany({
        where: { empresa_id: empresaId },
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
        select: { id: true },
      });
      return {
        datos: await vistasCategorias(
          tx,
          actual.id,
          categorias.map((c) => c.id),
        ),
      };
    });
  }

  async crearCategoria(
    alcance: AlcanceSolicitud,
    empresaPedida: string | undefined,
    nombre: unknown,
    ip: string | null,
  ): Promise<CategoriaRespuesta> {
    const empresaId = empresaDeLaExportacion(alcance, empresaPedida);
    const valido = validarNombreCategoria(nombre);
    if (!valido.ok) throw errorDeRegla(valido.error, 'nombre');
    return this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresaEnAlcance(tx, alcance, empresaId);
      const actual = await encuestaActual(tx, empresaId);
      await exigirNombreLibre(tx, empresaId, valido.valor);
      const orden = await tx.categoriaEvaluacion.aggregate({
        where: { empresa_id: empresaId },
        _max: { orden: true },
      });
      const creada = await conUnico(valido.valor, () =>
        tx.categoriaEvaluacion.create({
          data: { empresa_id: empresaId, nombre: valido.valor, orden: (orden._max.orden ?? 0) + 1 },
          select: { id: true },
        }),
      );
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        accion: 'encuesta.categoria_crear',
        entidad: 'categoria_evaluacion',
        entidad_id: creada.id,
        despues: { nombre: valido.valor },
        ip,
      });
      const [vistaCreada] = await vistasCategorias(tx, actual.id, [creada.id]);
      if (vistaCreada === undefined) throw noEncontrado();
      return vistaCreada;
    });
  }

  async editarCategoria(
    alcance: AlcanceSolicitud,
    id: string,
    nombre: unknown,
    ip: string | null,
  ): Promise<CategoriaRespuesta> {
    const valido = validarNombreCategoria(nombre);
    if (!valido.ok) throw errorDeRegla(valido.error, 'nombre');
    return this.bd.conAlcance(alcance, async (tx) => {
      const c = await categoriaEnAlcance(tx, alcance, id);
      await exigirNombreLibre(tx, c.empresa_id, valido.valor, c.id);
      await conUnico(valido.valor, () =>
        tx.categoriaEvaluacion.update({ where: { id: c.id }, data: { nombre: valido.valor } }),
      );
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        accion: 'encuesta.categoria_editar',
        entidad: 'categoria_evaluacion',
        entidad_id: c.id,
        antes: { nombre: c.nombre },
        despues: { nombre: valido.valor },
        ip,
      });
      const actual = await encuestaActual(tx, c.empresa_id);
      const [editada] = await vistasCategorias(tx, actual.id, [c.id]);
      if (editada === undefined) throw noEncontrado();
      return editada;
    });
  }

  /** RN-ENC-02: no se elimina si la usa una pregunta de cualquier versión (409, CP-ENC-14). */
  async eliminarCategoria(alcance: AlcanceSolicitud, id: string, ip: string | null): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const c = await categoriaEnAlcance(tx, alcance, id);
      if ((await tx.preguntaEncuesta.count({ where: { categoria_id: c.id } })) > 0) {
        throw errorDeRegla(ERROR_CATEGORIA_EN_USO);
      }
      await tx.categoriaEvaluacion.delete({ where: { id: c.id } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        accion: 'encuesta.categoria_eliminar',
        entidad: 'categoria_evaluacion',
        entidad_id: c.id,
        antes: { nombre: c.nombre },
        ip,
      });
    });
  }
}

const mismaLista = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** Categoría de la empresa del alcance (AE la suya, SA cualquiera); otra o inexistente, 404. */
async function categoriaEnAlcance(tx: TransaccionPrisma, alcance: AlcanceSolicitud, id: string) {
  const c = await tx.categoriaEvaluacion.findFirst({
    where: {
      id,
      ...(alcance.alcance === 'todo' ? {} : { empresa_id: alcance.empresa_id ?? '' }),
    },
    select: { id: true, empresa_id: true, nombre: true },
  });
  if (c === null) throw noEncontrado();
  return c;
}

/** RN-ENC-02 (409): única por empresa sin mayúsculas ni tildes (CP-ENC-14). */
async function exigirNombreLibre(
  tx: TransaccionPrisma,
  empresaId: string,
  nombre: string,
  excepto?: string,
): Promise<void> {
  const clave = claveCategoria(nombre);
  const todas = await tx.categoriaEvaluacion.findMany({
    where: { empresa_id: empresaId, ...(excepto === undefined ? {} : { id: { not: excepto } }) },
    select: { nombre: true },
  });
  const igual = todas.find((c) => claveCategoria(c.nombre) === clave);
  if (igual !== undefined) throw errorDeRegla(errorCategoriaRepetida(igual.nombre));
}

/** La carrera entre dos altas iguales la resuelve el índice único de la base (RN-ENC-02). */
async function conUnico<T>(nombre: string, trabajo: () => Promise<T>): Promise<T> {
  try {
    return await trabajo();
  } catch (error) {
    if (esViolacionUnica(error)) throw errorDeRegla(errorCategoriaRepetida(nombre));
    throw error;
  }
}

async function vistasCategorias(
  tx: TransaccionPrisma,
  encuestaActualId: string,
  ids: readonly string[],
): Promise<CategoriaRespuesta[]> {
  if (ids.length === 0) return [];
  const filas = await tx.categoriaEvaluacion.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, nombre: true, orden: true },
  });
  const usos = await tx.preguntaEncuesta.groupBy({
    by: ['categoria_id'],
    where: { categoria_id: { in: [...ids] } },
    _count: { _all: true },
  });
  const actuales = await tx.preguntaEncuesta.groupBy({
    by: ['categoria_id'],
    where: { categoria_id: { in: [...ids] }, encuesta_id: encuestaActualId },
    _count: { _all: true },
  });
  const usadas = new Set(usos.map((u) => u.categoria_id));
  const enActual = new Map(actuales.map((u) => [u.categoria_id, u._count._all]));
  const porId = new Map(filas.map((f) => [f.id, f]));
  return ids.flatMap((id) => {
    const f = porId.get(id);
    if (f === undefined) return [];
    return [
      {
        id: f.id,
        nombre: f.nombre,
        orden: f.orden,
        preguntas: enActual.get(f.id) ?? 0,
        en_uso: usadas.has(f.id),
      },
    ];
  });
}

async function vista(
  tx: TransaccionPrisma,
  e: NonNullable<EncuestaLeida>,
): Promise<EncuestaRespuesta> {
  const version = await tx.encuesta.count({
    where: { empresa_id: e.empresa_id, creado_en: { lte: e.creado_en } },
  });
  const respuestas = await tx.respuestaEncuesta.count({ where: { envio: { encuesta_id: e.id } } });
  return {
    id: e.id,
    empresa_id: e.empresa_id,
    nombre: e.nombre,
    activa: e.activa,
    version,
    tiene_respuestas: respuestas > 0,
    disparadores: e.disparadores,
    canales: e.canales,
    recordatorio_dias: e.recordatorio_dias,
    vigencia_enlace_dias: e.vigencia_enlace_dias,
    preguntas: e.preguntas.map((p) => ({
      id: p.id,
      texto: p.texto,
      tipo_respuesta: p.tipo_respuesta,
      categoria_id: p.categoria_id,
      categoria: p.categoria.nombre,
      orden: p.orden,
    })),
  };
}
