// Piezas comunes de los cursos de salud para afiliados y sus familias (T-174 #627).
import type { CursoCatalogoSemilla } from '../datos-catalogo.js';
import { muestra } from '../datos-etapa-1.js';
import { aviso, parrafo } from '../lecturas-partes.js';

/** Ficha de un curso de salud: su banco y sus lecciones se agregan en `datos-salud.ts`. */
export type FichaSalud = Omit<CursoCatalogoSemilla, 'contenido' | 'preguntas'>;

/** La ficha dice que es contenido de demostración, con la marca «[MUESTRA]» de la decisión #24. */
export const demostracion = (texto: string): string =>
  muestra(`${texto} Contenido de demostración: no reemplaza la consulta médica.`);

/** Cierre de todas las lecturas: el curso informa, no diagnostica ni cambia tratamientos. */
export const CIERRE = [
  aviso(
    '<strong>Este curso no reemplaza a tu médico.</strong> No empieces, cambies ni dejes un tratamiento por tu cuenta. Si es una emergencia, llama gratis al <strong>106 (SAMU)</strong>.',
  ),
  parrafo(
    'Para saber más: <a href="https://www.gob.pe/minsa">Ministerio de Salud</a> y <a href="https://www.paho.org/es">Organización Panamericana de la Salud</a>.',
  ),
];
