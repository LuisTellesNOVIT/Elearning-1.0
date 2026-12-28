// Cursos de salud para afiliados y sus familias (T-174 #627), aprobados por NOVIT el 27/12/2026 para la
// demostración: 6 completos y 14 «Próximamente». Son de una sola aseguradora (semilla-salud.ts).
import { MARCA_MUESTRA } from '../contenido-muestra.js';
import { PREGUNTAS as BANCO_ANEMIA } from './bancos/anemia.js';
import { PREGUNTAS as BANCO_ANIMO } from './bancos/animo.js';
import { PREGUNTAS as BANCO_CHEQ } from './bancos/cheq.js';
import { PREGUNTAS as BANCO_DIABET } from './bancos/diabet.js';
import { PREGUNTAS as BANCO_INFART } from './bancos/infart.js';
import { PREGUNTAS as BANCO_PRESIO } from './bancos/presio.js';
import { curso } from './datos-nuevos.js';
import * as ANEMIA from './salud/anemia.js';
import * as ANIMO from './salud/animo.js';
import * as CHEQ from './salud/cheq.js';
import * as DIABET from './salud/diabet.js';
import * as INFART from './salud/infart.js';
import * as PRESIO from './salud/presio.js';
import { VIDEOS_AFILIADOS as V } from './videos-afiliados.js';

export { CURSOS_ANUNCIADOS } from './salud/anunciados.js';

const CURSOS = [
  curso(PRESIO, BANCO_PRESIO, [
    [
      'Mídela bien en casa',
      V.presion,
      'Tus números y cómo medirte',
      'El tensiómetro de don Eusebio',
    ],
    [
      'Contrólala todos los días',
      V.control,
      'Sal, movimiento y tratamiento',
      'El almuerzo de Marlene',
    ],
  ]),
  curso(INFART, BANCO_INFART, [
    [
      'Reconoce las señales',
      V.senales,
      'Pecho, cara, brazo y habla',
      'El malestar de la abuela Irma',
    ],
    [
      'Actúa en los primeros minutos',
      V.actua,
      'Llama, anota la hora y acompaña',
      'La feria a las 5:40',
    ],
  ]),
  curso(ANEMIA, BANCO_ANEMIA, [
    ['Hierro en cada plato', V.hierro, 'Comida espesa y con hierro', 'El primer año de Luana'],
    [
      'Suplemento y controles',
      V.suplemento,
      'El hierro indicado, bien dado',
      'El calendario de Ian',
    ],
  ]),
  curso(DIABET, BANCO_DIABET, [
    ['Reconoce el riesgo y prevén', V.riesgo, 'Tu plato y tu análisis', 'El turno de Wilfredo'],
    [
      'Vive bien con diabetes',
      V.vivir,
      'Azúcar baja, azúcar alta y tus pies',
      'El fin de semana de Amparo',
    ],
  ]),
  curso(CHEQ, BANCO_CHEQ, [
    [
      'Qué preguntar según tu edad',
      V.edades,
      'Las preguntas de cada etapa',
      'El cumpleaños de Hilda',
    ],
    ['Prepara tu consulta', V.consulta, 'Antes, durante y después', 'La cita de Fermín'],
  ]),
  curso(ANIMO, BANCO_ANIMO, [
    ['Reconoce cómo estás', V.animo, 'Estrés, ansiedad y depresión', 'El mes difícil de Pamela'],
    [
      'Pedir ayuda y acompañar',
      V.acompanar,
      'Escuchar, preguntar y quedarse',
      'El domingo de Aldo',
    ],
  ]),
];

/**
 * Los enunciados van sin «[MUESTRA]»: la persona los lee al rendir la evaluación. La ficha, las partes y
 * las lecturas la conservan, así que el curso sigue sin poder publicarse en producción (decisión #24).
 */
const sinMarca = (enunciado: string): string => enunciado.replace(`${MARCA_MUESTRA} `, '');

export const CURSOS_SALUD = CURSOS.map(({ catalogo }) => ({
  ...catalogo,
  preguntas: catalogo.preguntas.map((p) => ({ ...p, enunciado: sinMarca(p.enunciado) })),
}));
export const PARTES_SALUD = CURSOS.map((c) => c.partes);

/** Cursos sensibles (RN-SEG-15): aprobado por NOVIT el 27/12/2026 solo para «Cuida tu ánimo». */
export const CURSOS_SENSIBLES = ['ANIMO'] as const;
