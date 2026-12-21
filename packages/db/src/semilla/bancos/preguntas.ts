// Helpers de las preguntas de los bancos de muestra (RN-BAN-02 a RN-BAN-05). Todo enunciado lleva
// «[MUESTRA]» (decisión #24). Viven aparte de datos-etapa-1.ts para que los bancos de cada curso
// (T-104, #498) los usen sin crear una importación circular.

import type { Dificultad, PreguntaTipo } from '../../generado/client.js';
import { MARCA_MUESTRA } from '../../contenido-muestra.js';

export interface PreguntaSemilla {
  tipo: PreguntaTipo;
  dificultad: Dificultad;
  enunciado: string;
  /** Textos de las alternativas en orden: A, B, C, D. En V/F, «Verdadero» y «Falso». */
  alternativas: readonly string[];
  /** Índices de las correctas. */
  correctas: readonly number[];
  retroalimentacion: string;
}

const muestra = (texto: string): string => `${MARCA_MUESTRA} ${texto}`;

export const vf = (
  dificultad: Dificultad,
  enunciado: string,
  verdadero: boolean,
  retroalimentacion: string,
): PreguntaSemilla => ({
  tipo: 'verdadero_falso',
  dificultad,
  enunciado: muestra(enunciado),
  alternativas: ['Verdadero', 'Falso'],
  correctas: [verdadero ? 0 : 1],
  retroalimentacion,
});

export const unica = (
  dificultad: Dificultad,
  enunciado: string,
  alternativas: readonly string[],
  correcta: number,
  retroalimentacion: string,
): PreguntaSemilla => ({
  tipo: 'unica',
  dificultad,
  enunciado: muestra(enunciado),
  alternativas,
  correctas: [correcta],
  retroalimentacion,
});

export const multiple = (
  dificultad: Dificultad,
  enunciado: string,
  alternativas: readonly string[],
  correctas: readonly number[],
  retroalimentacion: string,
): PreguntaSemilla => ({
  tipo: 'multiple',
  dificultad,
  enunciado: muestra(enunciado),
  alternativas,
  correctas,
  retroalimentacion,
});
