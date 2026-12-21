// Catálogo del prototipo (T-87, #458): carga aditiva, aparte de la semilla base, de los 12 cursos
// generales y las 6 rutas de `datos-catalogo.ts`. Debe correr dentro de una transacción.
//
// - Nunca borra filas ni toca usuarios, matrículas, los 6 cursos de la semilla u otras rutas.
// - Reconoce lo suyo por el id fijo del curso. Si el código o el título ya son de otro curso, lanza.
// - Lo que NOVIT cambió después de cargarlo se respeta: al terminar, la carga deja
//   actualizado_en = creado_en en las filas del curso; si alguna difiere, o hay filas de más o de
//   menos, el curso no se vuelve a tocar. Así la segunda carga no deshace ediciones.
// - Una ruta que ya existe no se toca: ni sus cursos, ni su estado, ni sus asignaciones.

import { Prisma } from '../generado/client.js';
import { EMPRESA } from './datos-etapa-0.js';
import { CURSOS, RECURSOS_MUESTRA } from './datos-etapa-1.js';
import { CURSOS_CATALOGO, RUTAS_CATALOGO, type CursoCatalogoSemilla } from './datos-catalogo.js';
import { cargarCurso } from './semilla-etapa-1.js';

type Tx = Prisma.TransactionClient;

/** Qué hizo la carga con cada curso: crearlo, dejarlo al día o respetar lo que editó NOVIT. */
export type AccionCurso = 'creado' | 'al_dia' | 'editado';

export interface ResumenSemillaCatalogo {
  cursos: {
    codigo: string;
    titulo: string;
    accion: AccionCurso;
    lecciones: number;
    preguntas: number;
  }[];
  rutas: { nombre: string; accion: 'creada' | 'existente'; cursos: readonly string[] }[];
}

const SIN_BASE = 'Carga primero la semilla base (pnpm --filter @novit/db semilla).';

export async function cargarSemillaCatalogo(tx: Tx): Promise<ResumenSemillaCatalogo> {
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
  await verificarSinChoques(tx);

  const resumen: ResumenSemillaCatalogo = { cursos: [], rutas: [] };
  for (const curso of CURSOS_CATALOGO) {
    const categoriaId = categorias.get(curso.categoria);
    if (categoriaId === undefined) {
      throw new Error(`No existe la categoría «${curso.categoria}». ${SIN_BASE}`);
    }
    const accion = await accionCurso(tx, curso);
    if (accion !== 'editado') {
      await cargarCurso(tx, curso, categoriaId, recursos, curso.id);
      await sellarCurso(tx, curso.id);
    }
    ids.set(curso.codigo, curso.id);
    resumen.cursos.push({
      codigo: curso.codigo,
      titulo: curso.titulo,
      accion,
      lecciones: curso.contenido.reduce((n, m) => n + m.lecciones.length, 0),
      preguntas: curso.preguntas.length,
    });
  }
  resumen.rutas = await cargarRutas(tx, empresa.id, ids);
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
async function verificarSinChoques(tx: Tx): Promise<void> {
  const choques: string[] = [];
  for (const c of CURSOS_CATALOGO) {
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

async function accionCurso(tx: Tx, curso: CursoCatalogoSemilla): Promise<AccionCurso> {
  const [fila] = await tx.$queryRaw<{ filas: number; editadas: number }[]>`
    SELECT count(*)::int AS filas,
           count(*) FILTER (WHERE actualizado_en <> creado_en)::int AS editadas
    FROM (${filasDelCurso(curso.id)}) AS t`;
  if (fila === undefined || fila.filas === 0) return 'creado';
  return fila.editadas === 0 && fila.filas === filasEsperadas(curso) ? 'al_dia' : 'editado';
}

/** Deja actualizado_en = creado_en en las filas del curso: es la marca de «sin ediciones». */
async function sellarCurso(tx: Tx, id: string): Promise<void> {
  const modulos = Prisma.sql`SELECT id FROM modulo WHERE curso_id = ${id}::uuid`;
  const lecciones = Prisma.sql`SELECT id FROM leccion WHERE modulo_id IN (${modulos})`;
  const bancos = Prisma.sql`SELECT id FROM banco_preguntas WHERE curso_id = ${id}::uuid`;
  const preguntas = Prisma.sql`SELECT id FROM pregunta WHERE banco_id IN (${bancos})`;
  await tx.$executeRaw`UPDATE curso SET actualizado_en = creado_en WHERE id = ${id}::uuid`;
  await tx.$executeRaw`UPDATE modulo SET actualizado_en = creado_en WHERE id IN (${modulos})`;
  await tx.$executeRaw`UPDATE leccion SET actualizado_en = creado_en WHERE id IN (${lecciones})`;
  await tx.$executeRaw`
    UPDATE leccion_material SET actualizado_en = creado_en WHERE leccion_id IN (${lecciones})`;
  await tx.$executeRaw`UPDATE banco_preguntas SET actualizado_en = creado_en WHERE id IN (${bancos})`;
  await tx.$executeRaw`UPDATE pregunta SET actualizado_en = creado_en WHERE id IN (${preguntas})`;
  await tx.$executeRaw`
    UPDATE alternativa SET actualizado_en = creado_en WHERE pregunta_id IN (${preguntas})`;
  await tx.$executeRaw`
    UPDATE evaluacion SET actualizado_en = creado_en WHERE curso_id = ${id}::uuid`;
}

/** Rutas activas y sin asignar (RN-RUT-01), cada curso con el anterior de prerrequisito (RN-RUT-04). */
async function cargarRutas(
  tx: Tx,
  empresaId: string,
  ids: ReadonlyMap<string, string>,
): Promise<ResumenSemillaCatalogo['rutas']> {
  const rutas: ResumenSemillaCatalogo['rutas'] = [];
  for (const { id, nombre, descripcion, cursos } of RUTAS_CATALOGO) {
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
