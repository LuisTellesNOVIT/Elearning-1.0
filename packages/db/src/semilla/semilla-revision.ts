// Actualiza en una base ya cargada los exámenes (T-145 #578) y las lecciones (T-148 #581, T-158)
// revisados, y da video propio a los cursos que repetían el de otro (T-158).
//
// Solo toca contenido de muestra que sigue idéntico al que cargó la semilla: la pregunta o la lección
// que NOVIT editó o creó se queda como está. Las preguntas anteriores se retiran con borrado lógico,
// así los intentos ya rendidos conservan sus respuestas y los que están en curso siguen con la copia
// que sortearon (RN-BAN-06). Una lección cambiada crea versión del curso y queda pendiente solo para
// las matrículas abiertas; las terminadas y sus certificados no cambian (RN-CUR-05).
import { createHash, randomUUID } from 'node:crypto';
import type { Prisma } from '../generado/client.js';
import type { PreguntaSemilla } from './bancos/preguntas.js';
import { CURSOS_CATALOGO } from './datos-catalogo.js';
import { CURSOS_NUEVOS, PARTES_NUEVAS } from './datos-nuevos.js';
import { CURSOS } from './datos-etapa-1.js';
import { CURSOS_EN_PARTES } from './datos-partes.js';
import { CURSOS_REHECHOS } from './datos-rehacer.js';
import { HUELLAS_ANTERIORES } from './huellas-bancos.js';
import { huellaLeccion } from './huella-leccion.js';
import { LECCIONES_ANTERIORES, VIDEOS_REPETIDOS } from './huellas-lecciones.js';
import { guardarRecurso } from './semilla-videos.js';
import { VIDEOS_PROPIOS } from './videos-propios.js';

type Tx = Prisma.TransactionClient;

export interface ResultadoRevision {
  accion: 'actualizado' | 'al_dia' | 'sin_curso';
  preguntas_nuevas: number;
  preguntas_retiradas: number;
  /** Preguntas vigentes que no son de la semilla o que NOVIT editó: no se tocan. */
  preguntas_propias: number;
  lecciones: number;
  avances_pendientes: number;
  matriculas_recalculadas: number;
  /** Lo que había antes, para guardarlo en un archivo. */
  respaldo: unknown;
}

const ABIERTAS = ['no_iniciado', 'en_curso'] as const;

export const huellaTexto = (texto: string): string =>
  createHash('sha256').update(texto).digest('hex').slice(0, 12);

/** Huella de una pregunta: tipo, enunciado, alternativas en orden y correctas. */
export const huellaPregunta = (
  p: Pick<PreguntaSemilla, 'tipo' | 'enunciado' | 'alternativas' | 'correctas'>,
): string =>
  huellaTexto(
    JSON.stringify([p.tipo, p.enunciado, p.alternativas, [...p.correctas].sort((a, b) => a - b)]),
  );

/** Comparación de RN-BAN-05: sin mayúsculas, tildes ni espacios dobles. */
const normalizar = (t: string): string =>
  t.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

const BANCOS = new Map(
  [...CURSOS, ...CURSOS_CATALOGO, ...CURSOS_NUEVOS].map((c) => [c.codigo, c.preguntas]),
);

/** Texto vigente de cada lección con contenido, por curso y título. */
export const LECCIONES_VIGENTES = new Map<string, string>(
  [...CURSOS_EN_PARTES, ...CURSOS_REHECHOS, ...PARTES_NUEVAS].flatMap((c) =>
    c.partes.flatMap((p) =>
      p.lecciones.flatMap((l) =>
        l.contenido_texto ? [[`${c.codigo}|${l.titulo}`, l.contenido_texto] as const] : [],
      ),
    ),
  ),
);

export const CODIGOS_REVISADOS: readonly string[] = [...BANCOS.keys()];

export async function revisarCurso(tx: Tx, codigo: string): Promise<ResultadoRevision> {
  const nada = {
    preguntas_nuevas: 0,
    preguntas_retiradas: 0,
    preguntas_propias: 0,
    lecciones: 0,
    avances_pendientes: 0,
    matriculas_recalculadas: 0,
    respaldo: null,
  };
  const curso = await tx.curso.findFirst({
    where: { codigo, empresa_id: null, eliminado_en: null },
    include: {
      banco: {
        include: {
          preguntas: {
            where: { eliminado_en: null },
            include: { alternativas: { orderBy: { letra: 'asc' } } },
          },
        },
      },
      modulos: { include: { lecciones: { include: { recurso: { select: { s3_key: true } } } } } },
      matriculas: { select: { id: true, estado: true, avance_pct: true, version_curso: true } },
    },
  });
  const banco = curso?.banco;
  if (!curso || !banco) return { accion: 'sin_curso', ...nada };

  // 1. Exámenes.
  const anteriores = new Set((HUELLAS_ANTERIORES[codigo] ?? '').split(' '));
  const semilla = BANCOS.get(codigo) ?? [];
  const vigentes = new Set(semilla.map(huellaPregunta));
  const huella = (p: (typeof banco.preguntas)[number]) =>
    huellaPregunta({
      tipo: p.tipo,
      enunciado: p.enunciado,
      alternativas: p.alternativas.map((a) => a.texto),
      correctas: p.alternativas.flatMap((a, i) => (a.es_correcta ? [i] : [])),
    });
  const retirar = banco.preguntas.filter((p) => {
    const h = huella(p);
    return anteriores.has(h) && !vigentes.has(h);
  });
  const quedan = banco.preguntas.filter((p) => !retirar.includes(p));
  const enunciados = new Set(quedan.map((p) => normalizar(p.enunciado)));
  // Sin nada que retirar, un enunciado que falta es una decisión de NOVIT: no se repone.
  const nuevas =
    retirar.length === 0 ? [] : semilla.filter((p) => !enunciados.has(normalizar(p.enunciado)));
  if (retirar.length > 0) {
    await tx.pregunta.updateMany({
      where: { id: { in: retirar.map((p) => p.id) } },
      data: { eliminado_en: new Date() },
    });
    const filas = nuevas.map((p) => ({ p, id: randomUUID() }));
    await tx.pregunta.createMany({
      data: filas.map(({ p, id }) => ({
        id,
        banco_id: banco.id,
        tipo: p.tipo,
        dificultad: p.dificultad,
        enunciado: p.enunciado,
        retroalimentacion: p.retroalimentacion,
        origen: 'manual' as const,
      })),
    });
    await tx.alternativa.createMany({
      data: filas.flatMap(({ p, id }) =>
        p.alternativas.map((texto, k) => ({
          pregunta_id: id,
          letra: 'ABCD'[k] ?? 'D',
          texto,
          es_correcta: p.correctas.includes(k),
        })),
      ),
    });
  }

  // 2. Lecciones.
  const todas = curso.modulos.flatMap((m) => m.lecciones);
  const textos = todas.flatMap((l) => {
    const clave = `${codigo}|${l.titulo}`;
    const nuevo = LECCIONES_VIGENTES.get(clave);
    return nuevo !== undefined &&
      l.contenido_texto !== null &&
      huellaTexto(l.contenido_texto) === LECCIONES_ANTERIORES[clave]
      ? [{ l, nuevo }]
      : [];
  });
  const repetido = VIDEOS_REPETIDOS[codigo];
  const propio = Object.values(VIDEOS_PROPIOS).find((v) => v.curso === codigo);
  const videos = todas.flatMap((l) =>
    propio && l.titulo === repetido?.leccion && l.recurso?.s3_key === repetido.s3_key
      ? [{ l, propio }]
      : [],
  );
  const cambian = [...textos, ...videos];
  const abiertas = curso.matriculas.filter((m) => ABIERTAS.some((e) => e === m.estado));
  const avances =
    cambian.length === 0
      ? []
      : await tx.progresoLeccion.findMany({
          where: {
            leccion_id: { in: cambian.map(({ l }) => l.id) },
            matricula_id: { in: abiertas.map((m) => m.id) },
          },
        });
  if (cambian.length > 0) {
    for (const { l, nuevo } of textos) {
      const datos = {
        titulo: l.titulo,
        tipo: l.tipo,
        duracion_min: l.duracion_min,
        contenido_texto: nuevo,
        url: l.url,
        permite_offline: l.permite_offline,
      };
      await tx.leccion.update({
        where: { id: l.id },
        data: {
          contenido_texto: nuevo,
          hash_contenido: huellaLeccion({ ...datos, recurso: l.recurso?.s3_key ?? null }),
        },
      });
    }
    for (const { l, propio } of videos) {
      const datos = {
        titulo: propio.leccion,
        tipo: l.tipo,
        duracion_min: l.duracion_min,
        contenido_texto: l.contenido_texto,
        url: l.url,
        permite_offline: l.permite_offline,
      };
      await tx.leccion.update({
        where: { id: l.id },
        data: {
          titulo: propio.leccion,
          recurso_id: await guardarRecurso(tx, propio),
          hash_contenido: huellaLeccion({ ...datos, recurso: propio.s3_key }),
        },
      });
    }
    const { version } = await tx.curso.update({
      where: { id: curso.id },
      data: { version: { increment: 1 } },
      select: { version: true },
    });
    await tx.progresoLeccion.deleteMany({ where: { id: { in: avances.map((a) => a.id) } } });
    for (const m of abiertas) {
      const hechas = await tx.progresoLeccion.count({
        where: { matricula_id: m.id, estado: 'completada' },
      });
      await tx.matricula.update({
        where: { id: m.id },
        data: { version_curso: version, avance_pct: Math.round((hechas / todas.length) * 100) },
      });
    }
  }

  const cambio = retirar.length + cambian.length > 0;
  return {
    accion: cambio ? 'actualizado' : 'al_dia',
    preguntas_nuevas: nuevas.length,
    preguntas_retiradas: retirar.length,
    preguntas_propias: quedan.filter((p) => !vigentes.has(huella(p))).length,
    lecciones: cambian.length,
    avances_pendientes: avances.length,
    matriculas_recalculadas: cambian.length > 0 ? abiertas.length : 0,
    respaldo: cambio
      ? {
          curso: { id: curso.id, version: curso.version },
          preguntas_retiradas: retirar,
          preguntas_nuevas: nuevas.map((p) => p.enunciado),
          lecciones: cambian.map(({ l }) => l),
          avances,
          matriculas: abiertas,
        }
      : null,
  };
}
