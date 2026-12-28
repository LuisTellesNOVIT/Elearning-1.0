/**
 * Clase de una lección para reconocerla de un vistazo (T-125, plan aprobado por NOVIT el 23/12/2026):
 * ícono, color y etiqueta. Sale del tipo; el caso práctico es una lectura cuyo título empieza así.
 */
import { marcaPorClave } from '@novit/reglas';
import type { NombreIcono } from '@novit/ui';
import { marcaPuesta } from './marca';

export type ClaseLeccion =
  'video' | 'lectura' | 'presentacion' | 'caso' | 'interactivo' | 'enlace' | 'evaluacion';

export const CLASES: Record<ClaseLeccion, { etiqueta: string; icono: NombreIcono }> = {
  video: { etiqueta: 'Video', icono: 'play' },
  lectura: { etiqueta: 'Lectura', icono: 'libro' },
  presentacion: { etiqueta: 'Presentación', icono: 'documento' },
  caso: { etiqueta: 'Caso práctico', icono: 'casco' },
  interactivo: { etiqueta: 'Interactivo', icono: 'toque' },
  enlace: { etiqueta: 'Enlace', icono: 'flecha' },
  evaluacion: { etiqueta: 'Evaluación final', icono: 'evaluacion' },
};

const MUESTRA = /^\[MUESTRA\]\s*/;
const CASO = /^caso práctico\b/i;
const EJERCICIO = /^ejercicio:\s*/i;

/** Lecciones de ejercicio interactivo (T-152 #587), por su título sin «Ejercicio:». */
const EJERCICIOS = {
  'encuentra el peligro': 'peligros',
  'ordena los pasos': 'pasos',
  'decide y mira': 'decidir',
} as const;

export type claveEjercicio = (typeof EJERCICIOS)[keyof typeof EJERCICIOS];

export function ejercicioDe({ tipo, titulo }: { tipo: string; titulo: string }) {
  const limpio = titulo.replace(MUESTRA, '');
  if (tipo !== 'texto' || !EJERCICIO.test(limpio)) return null;
  const clave = limpio.replace(EJERCICIO, '').trim().toLowerCase();
  return clave in EJERCICIOS ? EJERCICIOS[clave as keyof typeof EJERCICIOS] : null;
}

export const esMuestra = (titulo: string): boolean => MUESTRA.test(titulo);

export function claseLeccion({ tipo, titulo }: { tipo: string; titulo: string }): ClaseLeccion {
  if (tipo === 'video' || tipo === 'presentacion' || tipo === 'enlace') return tipo;
  if (tipo === 'scorm' || ejercicioDe({ tipo, titulo }) !== null) return 'interactivo';
  return CASO.test(titulo.replace(MUESTRA, '')) ? 'caso' : 'lectura';
}

/** Número de paso de cada lección en todo el curso (T-127). La evaluación final es el último paso. */
export function pasosDelCurso(modulos: readonly { lecciones: readonly { id: string }[] }[]) {
  const ids = modulos.flatMap((m) => m.lecciones.map((l) => l.id));
  return { numero: new Map(ids.map((id, i) => [id, i + 1])), evaluacion: ids.length + 1 };
}

/** Texto sin la marca interna «[MUESTRA]»; el detalle del curso lo avisa aparte. */
export const sinMarcaMuestra = (texto: string): string => texto.replace(MUESTRA, '');

const esDeSalud = (): boolean =>
  typeof document !== 'undefined' && marcaPorClave(marcaPuesta()).tipo === 'iafas';

/** Descripción de una ruta. En una IAFAS, sin la marca interna «[MUESTRA]» (T-173 #626). */
export const textoDeRuta = (texto: string): string =>
  esDeSalud() ? sinMarcaMuestra(texto) : texto;

/** Texto que cita el ejercicio «Encuentra el peligro», con el nombre que tiene en una IAFAS. */
export const tituloEjercicio = (texto: string): string =>
  esDeSalud() ? texto.replace('Encuentra el peligro', 'Encuentra el riesgo') : texto;

/** Título en el editor: completo en FeSeguros; en una IAFAS, sin la marca interna «[MUESTRA]». */
export const tituloEnEditor = (titulo: string): string => tituloEjercicio(textoDeRuta(titulo));

/** Título sin «[MUESTRA]» ni el tipo repetido: la etiqueta ya lo dice. */
export function tituloLimpio(titulo: string): string {
  const sinMarca = titulo.replace(MUESTRA, '');
  const corto = sinMarca.replace(/^(video|lectura|caso práctico|ejercicio):\s*/i, '');
  // En una IAFAS lo que se busca es un riesgo para la salud (T-173 #626).
  if (/^encuentra el peligro$/i.test(corto) && esDeSalud()) return 'Encuentra el riesgo';
  return corto.charAt(0).toUpperCase() + corto.slice(1);
}
