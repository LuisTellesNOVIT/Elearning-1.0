// Carga los cursos nuevos (T-156 #593) en una base que ya tiene la semilla: ficha, banco y evaluación;
// sus 2 partes, y sus tres ejercicios. Aditivo: no toca otros cursos, rutas ni matrículas, y si alguien
// editó uno de estos cursos en la consola, lo respeta. Debe correr dentro de una transacción.
import type { Prisma } from '../generado/client.js';
import { CURSOS_NUEVOS, PARTES_NUEVAS } from './datos-nuevos.js';
import { RUTAS_NUEVAS } from './rutas-nuevas.js';
import { cargarSemillaCatalogo, type ResumenSemillaCatalogo } from './semilla-catalogo.js';
import { agregarEjercicios } from './semilla-ejercicios.js';
import { rehacerCurso } from './semilla-rehacer.js';

export interface ResultadoNuevo {
  codigo: string;
  curso: string;
  partes: string;
  ejercicios: string;
  preguntas: number;
}

export async function cargarCursosNuevos(tx: Prisma.TransactionClient): Promise<ResultadoNuevo[]> {
  const { cursos } = await cargarSemillaCatalogo(tx, { cursos: CURSOS_NUEVOS, rutas: [] });
  const resultado: ResultadoNuevo[] = [];
  for (const partes of PARTES_NUEVAS) {
    const c = cursos.find((x) => x.codigo === partes.codigo);
    resultado.push({
      codigo: partes.codigo,
      curso: c?.accion ?? 'distinto',
      partes: (await rehacerCurso(tx, partes)).accion,
      ejercicios: (await agregarEjercicios(tx, partes.codigo)).accion,
      preguntas: c?.preguntas ?? 0,
    });
  }
  return resultado;
}

/** Rutas con los cursos nuevos (T-166 #613). Va después de los cursos; una ruta que ya existe no se toca. */
export async function cargarRutasNuevas(
  tx: Prisma.TransactionClient,
): Promise<ResumenSemillaCatalogo['rutas']> {
  // Los cursos ya cargados se respetan («editado»): van solo para que la ruta encuentre sus ids.
  return (await cargarSemillaCatalogo(tx, { cursos: CURSOS_NUEVOS, rutas: RUTAS_NUEVAS })).rutas;
}
