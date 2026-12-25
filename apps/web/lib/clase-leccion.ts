/**
 * Clase de una lección para reconocerla de un vistazo (T-125, plan aprobado por NOVIT el 23/12/2026):
 * ícono, color y etiqueta. Sale del tipo; el caso práctico es una lectura cuyo título empieza así.
 */
import type { NombreIcono } from '@novit/ui';

export type ClaseLeccion =
  'video' | 'lectura' | 'presentacion' | 'caso' | 'interactivo' | 'enlace' | 'evaluacion';

export const CLASES: Record<ClaseLeccion, { etiqueta: string; icono: NombreIcono }> = {
  video: { etiqueta: 'Video', icono: 'play' },
  lectura: { etiqueta: 'Lectura', icono: 'libro' },
  presentacion: { etiqueta: 'Presentación', icono: 'documento' },
  caso: { etiqueta: 'Caso práctico', icono: 'casco' },
  interactivo: { etiqueta: 'Interactivo', icono: 'scorm' },
  enlace: { etiqueta: 'Enlace', icono: 'flecha' },
  evaluacion: { etiqueta: 'Evaluación final', icono: 'evaluacion' },
};

const MUESTRA = /^\[MUESTRA\]\s*/;
const CASO = /^caso práctico\b/i;

export const esMuestra = (titulo: string): boolean => MUESTRA.test(titulo);

export function claseLeccion({ tipo, titulo }: { tipo: string; titulo: string }): ClaseLeccion {
  if (tipo === 'video' || tipo === 'presentacion' || tipo === 'enlace') return tipo;
  if (tipo === 'scorm') return 'interactivo';
  return CASO.test(titulo.replace(MUESTRA, '')) ? 'caso' : 'lectura';
}

/** Número de paso de cada lección en todo el curso (T-127). La evaluación final es el último paso. */
export function pasosDelCurso(modulos: readonly { lecciones: readonly { id: string }[] }[]) {
  const ids = modulos.flatMap((m) => m.lecciones.map((l) => l.id));
  return { numero: new Map(ids.map((id, i) => [id, i + 1])), evaluacion: ids.length + 1 };
}

/** Texto sin la marca interna «[MUESTRA]»; el detalle del curso lo avisa aparte. */
export const sinMarcaMuestra = (texto: string): string => texto.replace(MUESTRA, '');

/** Título sin «[MUESTRA]» ni el tipo repetido: la etiqueta ya lo dice. */
export function tituloLimpio(titulo: string): string {
  const sinMarca = titulo.replace(MUESTRA, '');
  const corto = sinMarca.replace(/^(video|lectura|caso práctico):\s*/i, '');
  return corto.charAt(0).toUpperCase() + corto.slice(1);
}
