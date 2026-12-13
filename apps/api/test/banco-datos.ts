import { randomInt, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@novit/db';

/**
 * Cursos con banco y evaluación para las pruebas de HU-A04 (#68), creados como dueño de las tablas
 * (sin RLS). Cada llamada usa un código y un título únicos, así las pruebas no chocan entre sí.
 */

export type Tipo = 'unica' | 'multiple' | 'verdadero_falso';
export type Dificultad = 'facil' | 'media' | 'dificil';

export interface PreguntaDePrueba {
  enunciado: string;
  tipo?: Tipo;
  dificultad?: Dificultad;
}

export interface CursoConBanco {
  curso: string;
  banco: string;
  evaluacion: string | null;
  preguntas: string[];
}

const LETRAS_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const codigoUnico = (): string =>
  Array.from({ length: 6 }, () => LETRAS_CODIGO[randomInt(0, LETRAS_CODIGO.length)]).join('');

async function categoria(bd: PrismaClient): Promise<string> {
  const c = await bd.categoria.upsert({
    where: { nombre: 'Seguridad' },
    create: { nombre: 'Seguridad', orden: 1 },
    update: {},
    select: { id: true },
  });
  return c.id;
}

/** Curso (propio si `empresa` no es nulo, del catálogo general si es nulo) con su banco y evaluación. */
export async function crearCursoConBanco(
  bd: PrismaClient,
  d: {
    empresa: string | null;
    titulo: string;
    sorteo?: number | null;
    preguntas?: readonly PreguntaDePrueba[];
  },
): Promise<CursoConBanco> {
  const titulo = `${d.titulo} ${randomUUID().slice(0, 6)}`;
  const curso = await bd.curso.create({
    data: {
      empresa_id: d.empresa,
      categoria_id: await categoria(bd),
      codigo: codigoUnico(),
      titulo,
      descripcion: 'Curso de prueba de la Escuela de Prevención.',
      portada_url: '/muestra/cursos/loto.jpg',
      duracion_min: 60,
      nivel: 'basico',
      obligatorio: true,
      alto_riesgo: true,
      estado: 'borrador',
    },
    select: { id: true },
  });
  const banco = await bd.bancoPreguntas.create({
    data: { empresa_id: d.empresa, curso_id: curso.id, nombre: d.titulo },
    select: { id: true },
  });
  const evaluacion =
    d.sorteo === null || d.sorteo === undefined
      ? null
      : (
          await bd.evaluacion.create({
            data: {
              curso_id: curso.id,
              banco_id: banco.id,
              cantidad_sorteo: d.sorteo,
              mostrar_respuestas: true,
            },
            select: { id: true },
          })
        ).id;
  const preguntas: string[] = [];
  for (const p of d.preguntas ?? []) {
    preguntas.push(await crearPregunta(bd, banco.id, p));
  }
  return { curso: curso.id, banco: banco.id, evaluacion, preguntas };
}

export async function crearPregunta(
  bd: PrismaClient,
  bancoId: string,
  p: PreguntaDePrueba,
): Promise<string> {
  const tipo = p.tipo ?? 'unica';
  const alternativas =
    tipo === 'verdadero_falso'
      ? [
          { letra: 'A', texto: 'Verdadero', es_correcta: true },
          { letra: 'B', texto: 'Falso', es_correcta: false },
        ]
      : [
          { letra: 'A', texto: 'Bloquear y etiquetar', es_correcta: true },
          { letra: 'B', texto: 'Avisar al supervisor', es_correcta: tipo === 'multiple' },
          { letra: 'C', texto: 'Seguir trabajando', es_correcta: false },
        ];
  const creada = await bd.pregunta.create({
    data: {
      banco_id: bancoId,
      tipo,
      dificultad: p.dificultad ?? 'media',
      enunciado: p.enunciado,
      retroalimentacion: 'Retroalimentación de prueba.',
      origen: 'manual',
      alternativas: { create: alternativas },
    },
    select: { id: true },
  });
  return creada.id;
}

/** n preguntas de opción única con enunciados distintos. */
export const preguntasNumeradas = (n: number, prefijo = 'Pregunta de prueba'): PreguntaDePrueba[] =>
  Array.from({ length: n }, (_, i) => ({ enunciado: `${prefijo} número ${i + 1}` }));
