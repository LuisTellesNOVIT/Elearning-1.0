// Agrega los tres ejercicios interactivos a los cursos generales de una base ya cargada (T-152 #587 y
// T-155 #592, pedido por NOVIT el 25/12/2026 para el sitio de pruebas). Son lecciones de texto: la web
// las reconoce por su título y el contenido es el mismo ejercicio escrito. Los datos son los de la web.
//
// Crea una versión del curso: las matrículas abiertas conservan su avance y dejan pendientes solo los
// ejercicios; las terminadas y sus certificados no cambian (RN-CUR-05).
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Prisma } from '../generado/client.js';
import { muestra } from './datos-etapa-1.js';
import { huellaLeccion } from './huella-leccion.js';

type Tx = Prisma.TransactionClient;

interface Ejercicio {
  /** Parte del curso y clase de la lección que lo precede. */
  parte: 1 | 2;
  despues_de: 'Lectura: ' | 'Caso práctico: ';
  titulo: string;
  duracion_min: number;
  contenido_texto: string;
}

/** Lo que se usa de `apps/web/public/ejercicios/<código>/ejercicio.json`. */
interface Datos {
  codigo: string;
  peligros: {
    titulo: string;
    intro: string;
    puntos: { peligro: boolean; titulo: string; texto: string }[];
  };
  pasos: { parte?: 1 | 2; intro: string; pasos: { titulo: string; texto: string }[] };
  decidir: {
    /** Frase de entrada; los cursos de salud hablan de la familia (T-174 #627). */
    intro?: string;
    decisiones: {
      pregunta: string;
      opciones: { texto: string; correcta: boolean; porque: string }[];
    }[];
  };
}

const CARPETA = resolve(import.meta.dirname, '../../../../apps/web/public/ejercicios');
const lista = (filas: string[]) => `<ol>${filas.map((f) => `<li>${f}</li>`).join('')}</ol>`;

export const cursosConEjercicios = (): string[] => readdirSync(CARPETA).sort();

export function ejerciciosDe(codigo: string): Ejercicio[] {
  const d = JSON.parse(readFileSync(resolve(CARPETA, codigo, 'ejercicio.json'), 'utf8')) as Datos;
  return [
    {
      parte: 1,
      despues_de: 'Lectura: ',
      titulo: muestra('Ejercicio: Encuentra el peligro'),
      duracion_min: 3,
      contenido_texto: [
        `<p>${d.peligros.intro} ${d.peligros.titulo}:</p>`,
        lista(d.peligros.puntos.filter((p) => p.peligro).map((p) => `${p.titulo} ${p.texto}`)),
      ].join('\n'),
    },
    {
      parte: d.pasos.parte ?? 2,
      despues_de: 'Lectura: ',
      titulo: muestra('Ejercicio: Ordena los pasos'),
      duracion_min: 2,
      contenido_texto: [
        `<p>${d.pasos.intro} Este es el orden:</p>`,
        lista(d.pasos.pasos.map((p) => `${p.titulo}: ${p.texto}.`)),
      ].join('\n'),
    },
    {
      parte: 2,
      despues_de: 'Caso práctico: ',
      titulo: muestra('Ejercicio: Decide y mira'),
      duracion_min: 3,
      contenido_texto: [
        `<p>${d.decidir.intro ?? 'Dos decisiones que te protegen a ti y a tu equipo:'}</p>`,
        lista(
          d.decidir.decisiones.map(({ pregunta, opciones }) => {
            const bien = opciones.find((o) => o.correcta);
            return `${pregunta} Respuesta: ${bien?.texto ?? ''}. ${bien?.porque ?? ''}`;
          }),
        ),
      ].join('\n'),
    },
  ];
}

export interface ResultadoEjercicios {
  codigo: string;
  accion: 'agregado' | 'al_dia' | 'distinto';
  lecciones: number;
  duracion_min: number;
  matriculas_recalculadas: number;
}

export async function agregarEjercicios(tx: Tx, codigo: string): Promise<ResultadoEjercicios> {
  const ejercicios = ejerciciosDe(codigo);
  const curso = await tx.curso.findFirst({
    where: { codigo, empresa_id: null, eliminado_en: null },
    include: {
      modulos: {
        orderBy: { orden: 'asc' },
        include: { lecciones: { orderBy: { orden: 'asc' } } },
      },
      matriculas: { select: { id: true, estado: true } },
    },
  });
  const nada = {
    codigo,
    lecciones: 0,
    duracion_min: curso?.duracion_min ?? 0,
    matriculas_recalculadas: 0,
  };
  if (curso === null) return { accion: 'distinto', ...nada };
  const titulos = new Set(curso.modulos.flatMap((m) => m.lecciones.map((l) => l.titulo)));
  if (ejercicios.some((e) => titulos.has(e.titulo))) return { accion: 'al_dia', ...nada };
  // Solo la estructura en 2 partes: si alguien la editó en la consola, no se toca.
  const ancla = (e: Ejercicio) =>
    curso.modulos[e.parte - 1]?.lecciones.filter((l) => l.titulo.startsWith(muestra(e.despues_de)));
  if (curso.modulos.length !== 2 || ejercicios.some((e) => ancla(e)?.length !== 1)) {
    return { accion: 'distinto', ...nada };
  }

  for (const modulo of curso.modulos) {
    let orden = 0;
    for (const l of modulo.lecciones) {
      orden += 1;
      if (l.orden !== orden) await tx.leccion.update({ where: { id: l.id }, data: { orden } });
      for (const e of ejercicios.filter((x) => ancla(x)?.[0]?.id === l.id)) {
        orden += 1;
        const datos = {
          titulo: e.titulo,
          tipo: 'texto' as const,
          duracion_min: e.duracion_min,
          contenido_texto: e.contenido_texto,
          url: null,
          // El ejercicio se carga con la web: sin conexión podría no abrir.
          permite_offline: false,
        };
        await tx.leccion.create({
          data: {
            ...datos,
            modulo_id: modulo.id,
            orden,
            hash_contenido: huellaLeccion({ ...datos, recurso: null }),
          },
        });
      }
    }
  }

  const total = titulos.size + ejercicios.length;
  const { version, duracion_min } = await tx.curso.update({
    where: { id: curso.id },
    data: {
      version: { increment: 1 },
      duracion_min: { increment: ejercicios.reduce((n, e) => n + e.duracion_min, 0) },
    },
    select: { version: true, duracion_min: true },
  });
  const abiertas = curso.matriculas.filter(
    (m) => m.estado === 'no_iniciado' || m.estado === 'en_curso',
  );
  for (const m of abiertas) {
    const hechas = await tx.progresoLeccion.count({
      where: { matricula_id: m.id, estado: 'completada' },
    });
    await tx.matricula.update({
      where: { id: m.id },
      data: { version_curso: version, avance_pct: Math.round((hechas / total) * 100) },
    });
  }
  return {
    codigo,
    accion: 'agregado',
    lecciones: ejercicios.length,
    duracion_min,
    matriculas_recalculadas: abiertas.length,
  };
}
