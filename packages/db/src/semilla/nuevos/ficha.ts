import type { CursoCatalogoSemilla } from '../datos-catalogo.js';

/** Ficha de un curso nuevo; sus lecciones y su banco se agregan en `datos-nuevos.ts`. */
export type FichaCurso = Omit<CursoCatalogoSemilla, 'contenido' | 'preguntas'>;
