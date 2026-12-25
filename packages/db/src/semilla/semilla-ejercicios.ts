// Agrega los tres ejercicios interactivos al curso general LOTO de una base ya cargada (T-152 #587,
// pedido por NOVIT el 25/12/2026 para el sitio de pruebas). Son lecciones de texto: la web las reconoce
// por su título y el contenido es el mismo ejercicio escrito.
//
// Crea una versión del curso: las matrículas abiertas conservan su avance y dejan pendientes solo los
// ejercicios; las terminadas y sus certificados no cambian (RN-CUR-05).
import type { Prisma } from '../generado/client.js';
import { muestra } from './datos-etapa-1.js';
import { huellaLeccion } from './huella-leccion.js';

type Tx = Prisma.TransactionClient;

interface Ejercicio {
  /** Número de la parte y título de la lección que lo precede. */
  parte: 1 | 2;
  despues_de: string;
  titulo: string;
  duracion_min: number;
  contenido_texto: string;
}

const lista = (...filas: string[]) => `<ol>${filas.map((f) => `<li>${f}</li>`).join('')}</ol>`;

export const EJERCICIOS_LOTO: readonly Ejercicio[] = [
  {
    parte: 1,
    despues_de: muestra('Lectura: Las energías que no ves'),
    titulo: muestra('Ejercicio: Encuentra el peligro'),
    duracion_min: 3,
    contenido_texto: [
      '<p>Elena va a cambiar la faja del transportador. Antes de empezar hay 4 peligros:</p>',
      lista(
        'El tablero eléctrico tiene tarjeta, pero no candado: alguien puede subir el interruptor.',
        'La llave quedó puesta en el candado de la válvula: cualquiera puede abrirlo.',
        'El manómetro marca presión: falta liberar la energía acumulada.',
        'La carga quedó suspendida, sin asegurar: el peso también es energía.',
      ),
    ].join('\n'),
  },
  {
    parte: 2,
    despues_de: muestra('Lectura: Bloqueo y etiquetado paso a paso'),
    titulo: muestra('Ejercicio: Ordena los pasos'),
    duracion_min: 2,
    contenido_texto: [
      '<p>Este es el orden para bloquear un equipo:</p>',
      lista(
        'Prepárate: identifica todas las energías y avisa al equipo.',
        'Apaga: detén el equipo con su parada normal.',
        'Aísla: corta cada fuente de energía.',
        'Bloquea y etiqueta: pon tu candado y tu tarjeta.',
        'Libera: descarga la energía acumulada.',
        'Verifica: mide e intenta arrancar, con todos lejos.',
      ),
    ].join('\n'),
  },
  {
    parte: 2,
    despues_de: muestra('Caso práctico: La faja del transportador'),
    titulo: muestra('Ejercicio: Decide y mira'),
    duracion_min: 3,
    contenido_texto: [
      '<p>Dos decisiones que protegen a tu equipo:</p>',
      lista(
        'El candado de Raúl sigue puesto y él ya se fue: pide que lo ubiquen y avisa al supervisor. No cortes el candado ni enciendas desde otro tablero.',
        'Termina tu turno y llega tu reemplazo: espera a que ponga su candado y recién entonces retira el tuyo.',
      ),
    ].join('\n'),
  },
];

export interface ResultadoEjercicios {
  accion: 'agregado' | 'al_dia' | 'distinto';
  lecciones: number;
  duracion_min: number;
  matriculas_recalculadas: number;
}

export async function agregarEjercicios(tx: Tx): Promise<ResultadoEjercicios> {
  const curso = await tx.curso.findFirst({
    where: { codigo: 'LOTO', empresa_id: null, eliminado_en: null },
    include: {
      modulos: {
        orderBy: { orden: 'asc' },
        include: { lecciones: { orderBy: { orden: 'asc' } } },
      },
      matriculas: { select: { id: true, estado: true } },
    },
  });
  const nada = { lecciones: 0, duracion_min: curso?.duracion_min ?? 0, matriculas_recalculadas: 0 };
  if (curso === null) return { accion: 'distinto', ...nada };
  const titulos = new Set(curso.modulos.flatMap((m) => m.lecciones.map((l) => l.titulo)));
  if (EJERCICIOS_LOTO.some((e) => titulos.has(e.titulo))) return { accion: 'al_dia', ...nada };
  // Solo la estructura en 2 partes: si alguien la editó en la consola, no se toca.
  if (
    curso.modulos.length !== 2 ||
    EJERCICIOS_LOTO.some(
      (e) => !curso.modulos[e.parte - 1]?.lecciones.some((l) => l.titulo === e.despues_de),
    )
  ) {
    return { accion: 'distinto', ...nada };
  }

  for (const [i, modulo] of curso.modulos.entries()) {
    let orden = 0;
    for (const l of modulo.lecciones) {
      orden += 1;
      if (l.orden !== orden) await tx.leccion.update({ where: { id: l.id }, data: { orden } });
      const e = EJERCICIOS_LOTO.find((x) => x.parte === i + 1 && x.despues_de === l.titulo);
      if (e === undefined) continue;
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

  const total = titulos.size + EJERCICIOS_LOTO.length;
  const { version, duracion_min } = await tx.curso.update({
    where: { id: curso.id },
    data: {
      version: { increment: 1 },
      duracion_min: { increment: EJERCICIOS_LOTO.reduce((n, e) => n + e.duracion_min, 0) },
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
    accion: 'agregado',
    lecciones: EJERCICIOS_LOTO.length,
    duracion_min,
    matriculas_recalculadas: abiertas.length,
  };
}
