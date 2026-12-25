// Cursos nuevos (T-156 #593): los cuatro primeros de los doce que faltan para llegar a 30, aprobados
// por NOVIT el 25/12/2026. No están en el prototipo, así que van aparte de `datos-catalogo.ts`: se crean
// sin relleno y reciben directamente su forma en 2 partes y sus ejercicios (semilla-nuevos.ts).
import { PREGUNTAS as BANCO_INCID } from './bancos/incid.js';
import { PREGUNTAS as BANCO_MANOS } from './bancos/manos.js';
import { PREGUNTAS as BANCO_ORDEN } from './bancos/orden.js';
import { PREGUNTAS as BANCO_SOL } from './bancos/sol.js';
import type { PreguntaSemilla } from './bancos/preguntas.js';
import type { CursoCatalogoSemilla } from './datos-catalogo.js';
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';
import type { FichaCurso } from './nuevos/ficha.js';
import * as INCID from './nuevos/incid.js';
import * as MANOS from './nuevos/manos.js';
import * as ORDEN from './nuevos/orden.js';
import * as SOL from './nuevos/sol.js';
import type { CursoRehecho } from './partes.js';
import { VIDEOS_NUEVOS as V } from './videos-nuevos.js';

interface Contenido {
  FICHA: FichaCurso;
  LECTURAS: readonly (readonly string[])[];
  CASOS: readonly (readonly string[])[];
}

type Parte = [titulo: string, video: VideoSemilla, lectura: string, caso: string];

const curso = (
  { FICHA, LECTURAS, CASOS }: Contenido,
  preguntas: readonly PreguntaSemilla[],
  partes: [Parte, Parte],
): { catalogo: CursoCatalogoSemilla; partes: CursoRehecho } => ({
  catalogo: { ...FICHA, contenido: [], preguntas },
  partes: {
    codigo: FICHA.codigo,
    partes: partes.map(([titulo, video, lectura, caso], i) => ({
      titulo: muestra(`Parte ${i + 1} · ${titulo}`),
      lecciones: [
        { titulo: video.leccion, duracion_min: 2, video },
        {
          titulo: muestra(`Lectura: ${lectura}`),
          duracion_min: 4,
          contenido_texto: (LECTURAS[i] ?? []).join('\n'),
        },
        {
          titulo: muestra(`Caso práctico: ${caso}`),
          duracion_min: 3,
          contenido_texto: (CASOS[i] ?? []).join('\n'),
        },
      ],
    })),
  },
});

const CURSOS = [
  curso(MANOS, BANCO_MANOS, [
    [
      'Usa bien tus herramientas',
      V.herramientas,
      'Elige, revisa y usa tu herramienta',
      'Una cuchilla sin filo',
    ],
    [
      'Manos lejos del peligro',
      V.guardas,
      'Guardas, bloqueo y primeros auxilios',
      'La broca y los guantes',
    ],
  ]),
  curso(ORDEN, BANCO_ORDEN, [
    [
      'Evita resbalar y tropezar',
      V.resbalones,
      'Camina seguro y actúa a tiempo',
      'Garúa en la entrada',
    ],
    ['Ordena, limpia y mantén', V.orden, 'El método 5S y la limpieza segura', 'Solo hasta mañana'],
  ]),
  curso(SOL, BANCO_SOL, [
    ['Protégete del sol', V.sol, 'El sol, la hora y la sombra', 'Una zanja a mediodía'],
    ['Cuídate del calor', V.calor, 'Agua, descanso y señales de alerta', 'El primer día de Kevin'],
  ]),
  curso(INCID, BANCO_INCID, [
    ['Reporta a tiempo', V.reporte, 'Qué se reporta y cómo se cuenta', 'El portón que cayó'],
    ['Investiga y corrige', V.investiga, 'De las evidencias a la medida', 'La grada del comedor'],
  ]),
];

export const CURSOS_NUEVOS: readonly CursoCatalogoSemilla[] = CURSOS.map((c) => c.catalogo);
export const PARTES_NUEVAS: readonly CursoRehecho[] = CURSOS.map((c) => c.partes);
