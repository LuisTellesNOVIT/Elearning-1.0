import { randomInt, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@novit/db';

/**
 * Datos de cursos y matrículas para las pruebas de la etapa 1 (HU-T03, #63), creados como dueño de
 * las tablas (sin RLS). Códigos, títulos y categorías únicos por ejecución: no chocan con la semilla
 * ni con otras pruebas que compartan la base.
 */

/** Códigos posibles detrás de la «Q»: 5 caracteres A-Z0-9 (36⁵ ≈ 60,5 millones). */
const ESPACIO = 36 ** 5;
/**
 * Cada proceso de prueba arranca en un punto al azar del espacio y avanza de uno en uno: dentro del
 * proceso los códigos no se repiten por construcción, y entre procesos (y corridas anteriores que
 * dejaron cursos en la misma base) solo chocarían si sus tramos se solapan (#505, CP-CUR-13).
 */
let siguiente = randomInt(0, ESPACIO);

/** Código de curso de 6 caracteres A-Z0-9 con «Q» delante, distinto de los de la semilla (RN-CUR-08). */
export const codigoUnico = (): string => {
  const n = siguiente;
  siguiente = (siguiente + 1) % ESPACIO;
  return `Q${n.toString(36).toUpperCase().padStart(5, '0')}`;
};

/** P2002 sobre curso_codigo_key o (empresa_id, codigo): el código ya existe. */
const esCodigoRepetido = (e: unknown): boolean => {
  const error = e as { code?: unknown; meta?: unknown } | null;
  return (
    error?.code === 'P2002' &&
    /codigo/.test(`${JSON.stringify(error.meta ?? '')} ${e instanceof Error ? e.message : ''}`)
  );
};

/**
 * Crea un registro con un código de curso generado y, si la base lo rechaza por repetido (otro
 * proceso o una corrida anterior ya lo usó), lo reintenta con el siguiente código (#505).
 */
export async function conCodigoUnico<T>(crear: (codigo: string) => Promise<T>): Promise<T> {
  for (let intento = 1; ; intento += 1) {
    const codigo = codigoUnico();
    try {
      return await crear(codigo);
    } catch (e) {
      if (intento >= 5 || !esCodigoRepetido(e)) throw e;
    }
  }
}

export async function crearCategoria(bd: PrismaClient, nombre: string): Promise<string> {
  const sufijo = randomUUID().slice(0, 8);
  return (await bd.categoria.create({ data: { nombre: `${nombre} ${sufijo}`, orden: 50 } })).id;
}

export interface DatosCurso {
  categoria: string;
  titulo: string;
  empresa?: string | null;
  codigo?: string;
  estado?: 'borrador' | 'publicado' | 'archivado';
  obligatorio?: boolean;
  version?: number;
  /** Crea banco y evaluación con esta nota mínima y espera (cursos propios: RN-EVA-04). */
  evaluacion?: { nota_minima?: number; espera_horas?: number };
  /** Módulos con la cantidad de lecciones de cada uno. */
  modulos?: number[];
}

export interface CursoCreado {
  id: string;
  codigo: string;
  titulo: string;
  evaluacion: string | null;
  lecciones: string[];
}

export async function crearCurso(bd: PrismaClient, d: DatosCurso): Promise<CursoCreado> {
  const estado = d.estado ?? 'publicado';
  const crear = (codigo: string) =>
    bd.curso.create({
      data: {
        empresa_id: d.empresa ?? null,
        categoria_id: d.categoria,
        codigo,
        titulo: d.titulo,
        descripcion: `Curso de prueba ${d.titulo}.`,
        portada_url: '/muestra/cursos/sst.jpg',
        duracion_min: 60,
        nivel: 'basico',
        obligatorio: d.obligatorio ?? false,
        alto_riesgo: false,
        estado,
        version: d.version ?? 1,
        publicado_en: estado === 'borrador' ? null : new Date(),
      },
    });
  // Un código pedido por la prueba no se cambia: si choca, la prueba debe enterarse.
  const curso = d.codigo === undefined ? await conCodigoUnico(crear) : await crear(d.codigo);
  const codigo = curso.codigo;
  let evaluacion: string | null = null;
  if (d.evaluacion !== undefined) {
    const banco = await bd.bancoPreguntas.create({
      data: { empresa_id: d.empresa ?? null, curso_id: curso.id, nombre: d.titulo },
    });
    evaluacion = (
      await bd.evaluacion.create({
        data: {
          curso_id: curso.id,
          banco_id: banco.id,
          cantidad_sorteo: 10,
          nota_minima: d.evaluacion.nota_minima ?? 14,
          intentos_max: 3,
          espera_horas: d.evaluacion.espera_horas ?? 24,
          mostrar_respuestas: true,
        },
      })
    ).id;
  }
  const lecciones: string[] = [];
  for (const [i, cantidad] of (d.modulos ?? []).entries()) {
    const modulo = await bd.modulo.create({
      data: { curso_id: curso.id, titulo: `Módulo ${i + 1}`, orden: i + 1 },
    });
    for (let j = 1; j <= cantidad; j += 1) {
      const leccion = await bd.leccion.create({
        data: {
          modulo_id: modulo.id,
          titulo: `Lección ${i + 1}.${j}`,
          tipo: 'texto',
          duracion_min: 5,
          orden: j,
          contenido_texto: 'Contenido de prueba.',
          permite_offline: false,
          hash_contenido: randomUUID().replaceAll('-', '').padEnd(64, '0'),
        },
      });
      lecciones.push(leccion.id);
    }
  }
  return { id: curso.id, codigo, titulo: d.titulo, evaluacion, lecciones };
}

/**
 * El curso LOTO del catálogo general con la lección de su ejercicio: es el que tiene lista de pasos
 * (T-170 #621). Su código es único en la base, así que las pruebas lo comparten y nadie lo borra.
 */
export async function cursoLoto(bd: PrismaClient): Promise<{ id: string; leccion: string }> {
  const leer = () =>
    bd.curso.findFirst({ where: { codigo: 'LOTO', empresa_id: null }, select: { id: true } });
  let curso = await leer();
  if (curso === null) {
    const categoria = await crearCategoria(bd, 'Riesgos críticos');
    try {
      curso = await crearCurso(bd, {
        categoria,
        codigo: 'LOTO',
        titulo: 'Riesgo eléctrico y bloqueo LOTO',
      });
    } catch {
      // Otro archivo lo creó a la vez.
      curso = await leer();
    }
  }
  if (curso === null) throw new Error('No se pudo crear el curso LOTO.');
  const titulo = 'Ejercicio: Ordena los pasos';
  const hay = await bd.leccion.findFirst({
    where: { titulo, modulo: { curso_id: curso.id } },
    select: { id: true },
  });
  if (hay !== null) return { id: curso.id, leccion: hay.id };
  const orden = 90 + (await bd.modulo.count({ where: { curso_id: curso.id } }));
  const modulo = await bd.modulo.create({
    data: { curso_id: curso.id, titulo: 'Procedimiento LOTO', orden },
  });
  const leccion = await bd.leccion.create({
    data: {
      modulo_id: modulo.id,
      titulo,
      tipo: 'texto',
      duracion_min: 5,
      orden: 1,
      contenido_texto: 'Contenido de prueba.',
      permite_offline: false,
      hash_contenido: randomUUID().replaceAll('-', '').padEnd(64, '0'),
    },
  });
  return { id: curso.id, leccion: leccion.id };
}

export async function crearMatricula(
  bd: PrismaClient,
  d: {
    empresa: string;
    usuario: string;
    curso: string;
    estado:
      | 'no_iniciado'
      | 'en_curso'
      | 'completado'
      | 'aprobado'
      | 'desaprobado'
      | 'vencido'
      | 'cerrado';
    origen?: 'ruta' | 'admin' | 'autoinscripcion' | 'emifast' | 'recertificacion';
    avance?: number;
    nota_final?: number | null;
    fecha_limite?: string | null;
  },
): Promise<string> {
  return (
    await bd.matricula.create({
      data: {
        empresa_id: d.empresa,
        usuario_id: d.usuario,
        curso_id: d.curso,
        origen: d.origen ?? 'admin',
        estado: d.estado,
        avance_pct: d.avance ?? 0,
        nota_minima: 14,
        version_curso: 1,
        nota_final: d.nota_final ?? null,
        fecha_limite: d.fecha_limite ? new Date(`${d.fecha_limite}T00:00:00Z`) : null,
      },
    })
  ).id;
}

export async function crearIntento(
  bd: PrismaClient,
  d: { evaluacion: string; matricula: string; nro: number; nota: number; enviado_en: Date },
): Promise<void> {
  await bd.intento.create({
    data: {
      evaluacion_id: d.evaluacion,
      matricula_id: d.matricula,
      nro: d.nro,
      preguntas_sorteadas: [],
      estado: 'enviado',
      iniciado_en: new Date(d.enviado_en.getTime() - 20 * 60_000),
      enviado_en: d.enviado_en,
      nota: d.nota,
      aprobado: d.nota >= 14,
    },
  });
}
