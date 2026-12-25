import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  avisoSorteo,
  LIMITES_EVALUACION,
  MENSAJES_EVALUACION,
  MOSTRAR_RESPUESTAS_POR_DEFECTO,
  NOTA_MINIMA_EVALUACION_POR_DEFECTO,
  OPCIONES_SORTEO,
  origenNotaMinima,
  validarEvaluacion,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { permiteReinicioPrueba } from '../matricula/reinicio-prueba.service.js';
import { ErrorApi } from '../comun/error-api.js';
import { conflicto, esViolacionUnica } from '../comun/errores-negocio.js';
import { exigirEnAlcance, noEncontrado, sinPermiso } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type {
  CantidadPreguntasRespuesta,
  EvaluacionDto,
  EvaluacionRespuesta,
} from './evaluacion.dto.js';

const numero = (d: { toString(): string }): number => Number(d.toString());

const SELECCION_CURSO = {
  id: true,
  empresa_id: true,
  titulo: true,
  codigo: true,
  estado: true,
  empresa: { select: { nota_minima: true } },
  banco: { select: { id: true, nombre: true } },
  evaluacion: {
    select: {
      id: true,
      banco_id: true,
      cantidad_sorteo: true,
      nota_minima: true,
      intentos_max: true,
      espera_horas: true,
      tiempo_limite_min: true,
      mostrar_respuestas: true,
    },
  },
} as const;

/**
 * Evaluación final de un curso (HU-A05, #69; 07 §8 `GET · PUT /cursos/{id}/evaluacion`,
 * `evaluacion.configurar`): sorteo, nota mínima, intentos, espera, tiempo límite y si se muestran
 * las respuestas (RN-EVA-01, RN-EVA-04 a RN-EVA-06, RN-EVA-09). La de un curso del catálogo general
 * es de NOVIT: el admin de empresa recibe 403 (RN-BAN-01, decisión #21). No cambia estados.
 */
@Injectable()
export class EvaluacionService {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** GET: la configuración vigente o, si aún no hay, los valores por defecto (P-91 #176, punto 5). */
  async obtener(alcance: AlcanceSolicitud, cursoId: string): Promise<EvaluacionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const curso = await cursoConfigurable(tx, alcance, cursoId);
      return respuesta(
        curso,
        await preguntasVigentes(tx, curso.banco?.id ?? null),
        await cantidadSugerida(tx),
      );
    });
  }

  /**
   * PUT: crea o reemplaza la configuración. RN-BAN-01: solo el banco del propio curso (409); la FK
   * compuesta evaluacion(banco_id, curso_id) lo garantiza también en la base. RN-EVA-01: el sorteo
   * se compara con las preguntas vigentes en la misma transacción.
   */
  async guardar(
    alcance: AlcanceSolicitud,
    cursoId: string,
    dto: EvaluacionDto,
  ): Promise<EvaluacionRespuesta> {
    try {
      return await this.bd.conAlcance(alcance, async (tx) => {
        const curso = await cursoConfigurable(tx, alcance, cursoId);
        if (curso.banco === null) throw conflicto(MENSAJES_EVALUACION.sinBanco);
        if (dto.banco_id !== undefined && dto.banco_id.toLowerCase() !== curso.banco.id) {
          throw conflicto(MENSAJES_EVALUACION.bancoAjeno);
        }
        const preguntas = await preguntasVigentes(tx, curso.banco.id);
        const r = validarEvaluacion(
          dto,
          preguntas,
          notaPorDefecto(curso),
          permiteReinicioPrueba(this.config),
        );
        if (!r.ok) {
          throw new ErrorApi(
            'VALIDACION',
            'Hay campos inválidos.',
            HttpStatus.UNPROCESSABLE_ENTITY,
            r.errores.map((e) => ({ campo: e.campo, codigo: e.regla, mensaje: e.mensaje })),
          );
        }
        const datos = { banco_id: curso.banco.id, ...r.evaluacion };
        const evaluacion = await tx.evaluacion.upsert({
          where: { curso_id: curso.id },
          create: { curso_id: curso.id, ...datos },
          update: datos,
          select: SELECCION_CURSO.evaluacion.select,
        });
        return respuesta({ ...curso, evaluacion }, preguntas, await cantidadSugerida(tx));
      });
    } catch (error) {
      // Dos primeras configuraciones a la vez: la segunda choca con evaluacion_curso_id_key.
      if (esViolacionUnica(error)) {
        throw conflicto('Otra persona guardó la evaluación al mismo tiempo. Vuelve a intentarlo.');
      }
      throw error;
    }
  }

  /** GET /evaluaciones/cantidad-preguntas: la de los cursos del catálogo general. */
  async cantidadGeneral(alcance: AlcanceSolicitud): Promise<CantidadPreguntasRespuesta> {
    if (alcance.alcance !== 'todo') throw sinPermiso();
    return this.bd.conAlcance(alcance, async (tx) => resumenGeneral(await generales(tx), []));
  }

  /**
   * PUT: la misma cantidad en todos los cursos del catálogo general (NOVIT, 24/12/2026, #565). Los
   * intentos ya iniciados conservan sus preguntas (RN-EVA-02). Un banco que no alcanza no cambia.
   */
  async cambiarCantidadGeneral(
    alcance: AlcanceSolicitud,
    cantidad: number,
  ): Promise<CantidadPreguntasRespuesta> {
    if (alcance.alcance !== 'todo') throw sinPermiso();
    return this.bd.conAlcance(alcance, async (tx) => {
      const antes = await generales(tx);
      const alcanza = antes.filter((e) => e.banco._count.preguntas >= cantidad);
      await tx.evaluacion.updateMany({
        where: { id: { in: alcanza.map((e) => e.id) } },
        data: { cantidad_sorteo: cantidad },
      });
      const sinCambio = antes
        .filter((e) => e.banco._count.preguntas < cantidad)
        .map((e) => ({
          id: e.curso.id,
          titulo: e.curso.titulo,
          preguntas: e.banco._count.preguntas,
        }));
      return resumenGeneral(await generales(tx), sinCambio);
    });
  }
}

function generales(tx: TransaccionPrisma) {
  return tx.evaluacion.findMany({
    where: { curso: { empresa_id: null, eliminado_en: null } },
    select: {
      id: true,
      cantidad_sorteo: true,
      curso: { select: { id: true, titulo: true } },
      banco: { select: { _count: { select: { preguntas: { where: { eliminado_en: null } } } } } },
    },
    orderBy: { curso: { titulo: 'asc' } },
  });
}

function resumenGeneral(
  evaluaciones: { cantidad_sorteo: number }[],
  sinCambio: CantidadPreguntasRespuesta['sin_cambio'],
): CantidadPreguntasRespuesta {
  const distintas = new Set(evaluaciones.map((e) => e.cantidad_sorteo));
  return {
    cursos: evaluaciones.length,
    cantidad_sorteo: distintas.size === 1 ? (evaluaciones[0]?.cantidad_sorteo ?? null) : null,
    sin_cambio: sinCambio,
  };
}

/** Para un curso nuevo: la que más usan los cursos del catálogo general (#565). */
async function cantidadSugerida(tx: TransaccionPrisma): Promise<number> {
  const grupos = await tx.evaluacion.groupBy({
    by: ['cantidad_sorteo'],
    where: { curso: { empresa_id: null, eliminado_en: null } },
    _count: { _all: true },
  });
  grupos.sort((a, b) => b._count._all - a._count._all || a.cantidad_sorteo - b.cantidad_sorteo);
  return grupos[0]?.cantidad_sorteo ?? OPCIONES_SORTEO[0];
}

type CursoLeido = NonNullable<Awaited<ReturnType<typeof leerCurso>>>;

function leerCurso(tx: TransaccionPrisma, cursoId: string) {
  return tx.curso.findFirst({
    where: { id: cursoId, eliminado_en: null },
    select: SELECCION_CURSO,
  });
}

/**
 * El curso, con la RLS de la transacción: el de otra empresa no existe (404, decisión #9). El del
 * catálogo general solo lo configura el superadmin; el admin de empresa recibe 403 (decisión #21,
 * CP-BAN-14).
 */
async function cursoConfigurable(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  cursoId: string,
): Promise<CursoLeido> {
  const curso = await leerCurso(tx, cursoId);
  if (curso === null) throw noEncontrado();
  if (curso.empresa_id === null) {
    if (alcance.alcance !== 'todo') throw sinPermiso();
    return curso;
  }
  return exigirEnAlcance(alcance, curso);
}

async function preguntasVigentes(tx: TransaccionPrisma, bancoId: string | null): Promise<number> {
  if (bancoId === null) return 0;
  return tx.pregunta.count({ where: { banco_id: bancoId, eliminado_en: null } });
}

/** RN-EVA-04 y 03 §4.5: por defecto, la nota mínima de la empresa del curso (14 en el catálogo general). */
function notaPorDefecto(curso: CursoLeido): number {
  if (curso.evaluacion !== null) return numero(curso.evaluacion.nota_minima);
  return curso.empresa === null
    ? NOTA_MINIMA_EVALUACION_POR_DEFECTO
    : numero(curso.empresa.nota_minima);
}

function respuesta(curso: CursoLeido, preguntas: number, sugerida: number): EvaluacionRespuesta {
  const e = curso.evaluacion;
  return {
    curso: {
      id: curso.id,
      titulo: curso.titulo,
      codigo: curso.codigo,
      estado: curso.estado,
      empresa_id: curso.empresa_id,
    },
    banco: curso.banco === null ? null : { ...curso.banco, preguntas },
    configurada: e !== null,
    cantidad_sorteo: e?.cantidad_sorteo ?? null,
    cantidad_sugerida: sugerida,
    nota_minima: e === null ? notaPorDefecto(curso) : numero(e.nota_minima),
    intentos_max: e?.intentos_max ?? LIMITES_EVALUACION.intentos,
    espera_horas: e?.espera_horas ?? LIMITES_EVALUACION.esperaHoras,
    tiempo_limite_min: e?.tiempo_limite_min ?? null,
    mostrar_respuestas: e?.mostrar_respuestas ?? MOSTRAR_RESPUESTAS_POR_DEFECTO,
    nota_minima_de: origenNotaMinima(curso.empresa_id),
    aviso: avisoSorteo(e?.cantidad_sorteo ?? null, preguntas),
  };
}
