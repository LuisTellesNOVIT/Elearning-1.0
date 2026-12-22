// Catálogo del prototipo (T-87, #458): carga aditiva, aparte de la semilla base, de los 12 cursos
// generales y las 6 rutas de `datos-catalogo.ts`. Debe correr dentro de una transacción.
//
// - Nunca borra filas ni toca usuarios, matrículas, los 6 cursos de la semilla u otras rutas.
// - Reconoce lo suyo por el id fijo del curso. Si el código o el título ya son de otro curso, lanza.
// - Lo que NOVIT cambió después de cargarlo se respeta: al terminar, la carga deja
//   actualizado_en = creado_en en las filas del curso; si alguna difiere, o hay filas de más o de
//   menos, el curso no se vuelve a tocar. Así la segunda carga no deshace ediciones.
// - Excepción (T-105, #504): si ninguna fila está editada y solo faltan preguntas del banco de la
//   semilla (las 40 que T-104 agregó a cada banco), la carga agrega las que faltan con sus
//   alternativas y no toca las que ya existen. La pregunta se reconoce por su enunciado normalizado
//   (RN-BAN-05), igual que en semilla-etapa-1.ts.
// - Una ruta que ya existe no se toca: ni sus cursos, ni su estado, ni sus asignaciones.

import { randomUUID } from 'node:crypto';
import { Prisma } from '../generado/client.js';
import { EMPRESA } from './datos-etapa-0.js';
import { CURSOS, RECURSOS_MUESTRA } from './datos-etapa-1.js';
import { CURSOS_CATALOGO, RUTAS_CATALOGO, type CursoCatalogoSemilla } from './datos-catalogo.js';
import type { PreguntaSemilla } from './bancos/preguntas.js';
import { cargarCurso } from './semilla-etapa-1.js';

type Tx = Prisma.TransactionClient;

/**
 * Qué hizo la carga con cada curso: crearlo, dejarlo al día, agregarle las preguntas que le faltaban
 * (T-105) o respetar lo que editó NOVIT.
 */
export type AccionCurso = 'creado' | 'al_dia' | 'completado' | 'editado';

export interface ResumenSemillaCatalogo {
  cursos: {
    codigo: string;
    titulo: string;
    accion: AccionCurso;
    lecciones: number;
    preguntas: number;
    /** Preguntas que la carga agregó a un banco ya cargado (acción `completado`); si no, 0. */
    agregadas: number;
  }[];
  rutas: { nombre: string; accion: 'creada' | 'existente'; cursos: readonly string[] }[];
}

const SIN_BASE = 'Carga primero la semilla base (pnpm --filter @novit/db semilla).';

/**
 * Qué cargar. Por omisión, el catálogo completo; las pruebas pasan un subconjunto para no recargar
 * los 12 cursos en cada caso.
 */
export interface OpcionesSemillaCatalogo {
  cursos?: readonly CursoCatalogoSemilla[];
  rutas?: typeof RUTAS_CATALOGO;
}

export async function cargarSemillaCatalogo(
  tx: Tx,
  { cursos = CURSOS_CATALOGO, rutas = RUTAS_CATALOGO }: OpcionesSemillaCatalogo = {},
): Promise<ResumenSemillaCatalogo> {
  const empresa = await tx.empresa.findUnique({
    where: { ruc: EMPRESA.ruc },
    select: { id: true },
  });
  if (empresa === null) {
    throw new Error(`No existe Empresa Andina (RUC ${EMPRESA.ruc}). ${SIN_BASE}`);
  }
  const ids = await cursosBase(tx);
  const categorias = new Map(
    (await tx.categoria.findMany({ select: { id: true, nombre: true } })).map((c) => [
      c.nombre,
      c.id,
    ]),
  );
  const recursos = {
    video: await recursoBase(tx, RECURSOS_MUESTRA.video.s3_key),
    pdf: await recursoBase(tx, RECURSOS_MUESTRA.pdf.s3_key),
  };
  await verificarSinChoques(tx, cursos);

  const resumen: ResumenSemillaCatalogo = { cursos: [], rutas: [] };
  for (const curso of cursos) {
    const categoriaId = categorias.get(curso.categoria);
    if (categoriaId === undefined) {
      throw new Error(`No existe la categoría «${curso.categoria}». ${SIN_BASE}`);
    }
    const { accion, faltan } = await accionCurso(tx, curso);
    if (accion === 'creado' || accion === 'al_dia') {
      await cargarCurso(tx, curso, categoriaId, recursos, curso.id);
      await sellarCurso(tx, curso.id);
    } else if (accion === 'completado') {
      await agregarPreguntas(tx, curso.id, faltan);
      await sellarCurso(tx, curso.id);
    }
    ids.set(curso.codigo, curso.id);
    resumen.cursos.push({
      codigo: curso.codigo,
      titulo: curso.titulo,
      accion,
      lecciones: curso.contenido.reduce((n, m) => n + m.lecciones.length, 0),
      preguntas: curso.preguntas.length,
      agregadas: faltan.length,
    });
  }
  resumen.rutas = await cargarRutas(tx, empresa.id, ids, rutas);
  return resumen;
}

/** Ids de los 6 cursos de la semilla base, por código. Lanza si falta alguno. */
async function cursosBase(tx: Tx): Promise<Map<string, string>> {
  const codigos = CURSOS.map((c) => c.codigo);
  const filas = await tx.curso.findMany({
    where: { empresa_id: null, codigo: { in: codigos }, eliminado_en: null },
    select: { id: true, codigo: true },
  });
  const ids = new Map(filas.map((c) => [c.codigo, c.id]));
  const faltan = codigos.filter((c) => !ids.has(c));
  if (faltan.length > 0) {
    throw new Error(`Faltan cursos de la semilla base: ${faltan.join(', ')}. ${SIN_BASE}`);
  }
  return ids;
}

/** Los recursos de muestra son de la semilla base: se leen, no se actualizan. */
async function recursoBase(tx: Tx, s3_key: string): Promise<string> {
  const fila = await tx.recurso.findUnique({ where: { s3_key }, select: { id: true } });
  if (fila === null) throw new Error(`No existe el recurso ${s3_key}. ${SIN_BASE}`);
  return fila.id;
}

/**
 * RN-CUR-01 y RN-CUR-08: si un curso general ajeno ya usa uno de los títulos (sin mayúsculas ni
 * tildes), o cualquier curso ajeno, también de una empresa, uno de los códigos, no se carga nada.
 */
async function verificarSinChoques(tx: Tx, cursos: readonly CursoCatalogoSemilla[]): Promise<void> {
  const choques: string[] = [];
  for (const c of cursos) {
    const filas = await tx.$queryRaw<{ codigo: string; titulo: string }[]>`
      SELECT codigo, titulo FROM curso
      WHERE id <> ${c.id}::uuid
        AND (codigo = ${c.codigo}
          OR (empresa_id IS NULL AND normalizar_enunciado(titulo) = normalizar_enunciado(${c.titulo})))`;
    choques.push(...filas.map((f) => `${f.codigo} «${f.titulo}» (choca con ${c.codigo})`));
  }
  if (choques.length > 0) {
    throw new Error(
      `Ya existen cursos con el mismo código o título que no son de esta carga: ${choques.join('; ')}. ` +
        'No se cargó nada.',
    );
  }
}

/** Todas las filas del contenido del curso, con sus fechas. */
const filasDelCurso = (id: string) => Prisma.sql`
  SELECT creado_en, actualizado_en FROM curso WHERE id = ${id}::uuid
  UNION ALL SELECT creado_en, actualizado_en FROM modulo WHERE curso_id = ${id}::uuid
  UNION ALL SELECT l.creado_en, l.actualizado_en FROM leccion l
    JOIN modulo m ON m.id = l.modulo_id WHERE m.curso_id = ${id}::uuid
  UNION ALL SELECT a.creado_en, a.actualizado_en FROM leccion_material a
    JOIN leccion l ON l.id = a.leccion_id JOIN modulo m ON m.id = l.modulo_id
    WHERE m.curso_id = ${id}::uuid
  UNION ALL SELECT creado_en, actualizado_en FROM banco_preguntas WHERE curso_id = ${id}::uuid
  UNION ALL SELECT p.creado_en, p.actualizado_en FROM pregunta p
    JOIN banco_preguntas b ON b.id = p.banco_id WHERE b.curso_id = ${id}::uuid
  UNION ALL SELECT a.creado_en, a.actualizado_en FROM alternativa a
    JOIN pregunta p ON p.id = a.pregunta_id JOIN banco_preguntas b ON b.id = p.banco_id
    WHERE b.curso_id = ${id}::uuid
  UNION ALL SELECT creado_en, actualizado_en FROM evaluacion WHERE curso_id = ${id}::uuid`;

/** Filas que deja la carga de un curso: si hay otra cantidad, alguien agregó o quitó contenido. */
export function filasEsperadas(curso: CursoCatalogoSemilla): number {
  const lecciones = curso.contenido.flatMap((m) => m.lecciones);
  return (
    3 + // curso, banco y evaluación
    curso.contenido.length +
    lecciones.length +
    lecciones.filter((l) => l.tipo === 'pdf').length + // material de la lectura
    curso.preguntas.length +
    curso.preguntas.reduce((n, p) => n + p.alternativas.length, 0)
  );
}

/** Filas de una pregunta: ella y sus alternativas. */
const filasDePregunta = (p: PreguntaSemilla): number => 1 + p.alternativas.length;

/**
 * Decide qué hacer con el curso. `faltan` son las preguntas de la semilla que no están en su banco;
 * solo se agregan (acción `completado`) si ninguna fila está editada y lo único que falta en el curso
 * son esas preguntas con sus alternativas. Cualquier otra diferencia es una edición de NOVIT.
 */
async function accionCurso(
  tx: Tx,
  curso: CursoCatalogoSemilla,
): Promise<{ accion: AccionCurso; faltan: readonly PreguntaSemilla[] }> {
  const [fila] = await tx.$queryRaw<{ filas: number; editadas: number }[]>`
    SELECT count(*)::int AS filas,
           count(*) FILTER (WHERE actualizado_en <> creado_en)::int AS editadas
    FROM (${filasDelCurso(curso.id)}) AS t`;
  if (fila === undefined || fila.filas === 0) return { accion: 'creado', faltan: [] };
  const esperadas = filasEsperadas(curso);
  if (fila.editadas > 0) return { accion: 'editado', faltan: [] };
  if (fila.filas === esperadas) return { accion: 'al_dia', faltan: [] };
  if (fila.filas > esperadas) return { accion: 'editado', faltan: [] };

  // RN-BAN-05: misma clave que semilla-etapa-1.ts, el enunciado normalizado.
  const ausentes = await tx.$queryRaw<{ n: number }[]>`
    SELECT t.n::int AS n
    FROM unnest(${curso.preguntas.map((p) => p.enunciado)}::text[]) WITH ORDINALITY AS t(e, n)
    WHERE NOT EXISTS (
      SELECT 1 FROM pregunta p JOIN banco_preguntas b ON b.id = p.banco_id
      WHERE b.curso_id = ${curso.id}::uuid AND p.eliminado_en IS NULL
        AND normalizar_enunciado(p.enunciado) = normalizar_enunciado(t.e))
    ORDER BY t.n`;
  const faltan = ausentes.flatMap(({ n }) => curso.preguntas[n - 1] ?? []);
  const sinLasQueFaltan = esperadas - faltan.reduce((s, p) => s + filasDePregunta(p), 0);
  return faltan.length > 0 && fila.filas === sinLasQueFaltan
    ? { accion: 'completado', faltan }
    : { accion: 'editado', faltan: [] };
}

/** Agrega al banco del curso las preguntas que le faltan, con sus alternativas (T-105, #504). */
async function agregarPreguntas(
  tx: Tx,
  cursoId: string,
  faltan: readonly PreguntaSemilla[],
): Promise<void> {
  const banco = await tx.bancoPreguntas.findUniqueOrThrow({
    where: { curso_id: cursoId },
    select: { id: true },
  });
  const nuevas = faltan.map((p) => ({ p, id: randomUUID() }));
  await tx.pregunta.createMany({
    data: nuevas.map(({ p, id }) => ({
      id,
      banco_id: banco.id,
      tipo: p.tipo,
      dificultad: p.dificultad,
      enunciado: p.enunciado,
      retroalimentacion: p.retroalimentacion,
      origen: 'manual',
      importacion_id: null,
    })),
  });
  await tx.alternativa.createMany({
    data: nuevas.flatMap(({ p, id }) =>
      p.alternativas.map((texto, k) => ({
        pregunta_id: id,
        letra: 'ABCD'[k] ?? 'D',
        texto,
        es_correcta: p.correctas.includes(k),
      })),
    ),
  });
}

/** Deja actualizado_en = creado_en en las filas del curso: es la marca de «sin ediciones». */
async function sellarCurso(tx: Tx, id: string): Promise<void> {
  const modulos = Prisma.sql`SELECT id FROM modulo WHERE curso_id = ${id}::uuid`;
  const lecciones = Prisma.sql`SELECT id FROM leccion WHERE modulo_id IN (${modulos})`;
  const bancos = Prisma.sql`SELECT id FROM banco_preguntas WHERE curso_id = ${id}::uuid`;
  // Los id van como lista y no como subconsulta: si PostgreSQL recalcula sus estadísticas a mitad de la
  // carga, con la subconsulta recorría alternativa entera por cada pregunta (más de 8 s por curso).
  const filas = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text FROM pregunta WHERE banco_id IN (${bancos})`;
  const preguntas = filas.map((f) => f.id);
  await tx.$executeRaw`UPDATE curso SET actualizado_en = creado_en WHERE id = ${id}::uuid`;
  await tx.$executeRaw`UPDATE modulo SET actualizado_en = creado_en WHERE id IN (${modulos})`;
  await tx.$executeRaw`UPDATE leccion SET actualizado_en = creado_en WHERE id IN (${lecciones})`;
  await tx.$executeRaw`
    UPDATE leccion_material SET actualizado_en = creado_en WHERE leccion_id IN (${lecciones})`;
  await tx.$executeRaw`UPDATE banco_preguntas SET actualizado_en = creado_en WHERE id IN (${bancos})`;
  await tx.$executeRaw`UPDATE pregunta SET actualizado_en = creado_en WHERE id = ANY(${preguntas}::uuid[])`;
  await tx.$executeRaw`
    UPDATE alternativa SET actualizado_en = creado_en WHERE pregunta_id = ANY(${preguntas}::uuid[])`;
  await tx.$executeRaw`
    UPDATE evaluacion SET actualizado_en = creado_en WHERE curso_id = ${id}::uuid`;
}

/** Rutas activas y sin asignar (RN-RUT-01), cada curso con el anterior de prerrequisito (RN-RUT-04). */
async function cargarRutas(
  tx: Tx,
  empresaId: string,
  ids: ReadonlyMap<string, string>,
  aCargar: typeof RUTAS_CATALOGO,
): Promise<ResumenSemillaCatalogo['rutas']> {
  const rutas: ResumenSemillaCatalogo['rutas'] = [];
  for (const { id, nombre, descripcion, cursos } of aCargar) {
    const existentes = await tx.$queryRaw<{ id: string }[]>`
      SELECT id::text FROM ruta
      WHERE id = ${id}::uuid OR (empresa_id = ${empresaId}::uuid
        AND normalizar_enunciado(nombre) = normalizar_enunciado(${nombre}))`;
    if (existentes.length > 0) {
      rutas.push({ nombre, accion: 'existente', cursos });
      continue;
    }
    const cursoIds = cursos.map((codigo) => {
      const cursoId = ids.get(codigo);
      if (cursoId === undefined) throw new Error(`El curso ${codigo} de «${nombre}» no existe.`);
      return cursoId;
    });
    // RN-RUT-01: una ruta solo lleva cursos publicados.
    const publicados = await tx.curso.count({
      where: { id: { in: cursoIds }, estado: 'publicado', eliminado_en: null },
    });
    if (publicados !== cursoIds.length) {
      throw new Error(
        `La ruta «${nombre}» necesita publicados sus cursos: ${cursos.join(', ')}. No se cargó nada.`,
      );
    }
    await tx.ruta.create({
      data: { id, empresa_id: empresaId, nombre, descripcion, estado: 'activa' },
    });
    for (const [i, curso_id] of cursoIds.entries()) {
      await tx.rutaCurso.create({
        data: {
          ruta_id: id,
          curso_id,
          orden: i + 1,
          prerrequisito_curso_id: cursoIds[i - 1] ?? null,
        },
      });
    }
    rutas.push({ nombre, accion: 'creada', cursos });
  }
  return rutas;
}
