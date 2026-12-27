// Cursos nuevos (T-156 #593): los cuatro primeros de los doce que faltan para llegar a 30, aprobados
// por NOVIT el 25/12/2026. No están en el prototipo, así que van aparte de `datos-catalogo.ts`: se crean
// sin relleno y reciben directamente su forma en 2 partes y sus ejercicios (semilla-nuevos.ts).
import { PREGUNTAS as BANCO_INCID } from './bancos/incid.js';
import { PREGUNTAS as BANCO_MANOS } from './bancos/manos.js';
import { PREGUNTAS as BANCO_ORDEN } from './bancos/orden.js';
import { PREGUNTAS as BANCO_SOL } from './bancos/sol.js';
import { PREGUNTAS as BANCO_IPERC } from './bancos/iperc.js';
import { PREGUNTAS as BANCO_ESTRES } from './bancos/estres.js';
import { PREGUNTAS as BANCO_HOSTIG } from './bancos/hostig.js';
import { PREGUNTAS as BANCO_COMITE } from './bancos/comite.js';
import { PREGUNTAS as BANCO_LIDER } from './bancos/lider.js';
import { PREGUNTAS as BANCO_IZAJE } from './bancos/izaje.js';
import { PREGUNTAS as BANCO_EXCAV } from './bancos/excav.js';
import { PREGUNTAS as BANCO_MONTAC } from './bancos/montac.js';
import type { PreguntaSemilla } from './bancos/preguntas.js';
import type { CursoCatalogoSemilla } from './datos-catalogo.js';
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';
import type { FichaCurso } from './nuevos/ficha.js';
import * as INCID from './nuevos/incid.js';
import * as MANOS from './nuevos/manos.js';
import * as ORDEN from './nuevos/orden.js';
import * as SOL from './nuevos/sol.js';
import * as IPERC from './nuevos/iperc.js';
import * as ESTRES from './nuevos/estres.js';
import * as HOSTIG from './nuevos/hostig.js';
import * as COMITE from './nuevos/comite.js';
import * as LIDER from './nuevos/lider.js';
import * as IZAJE from './nuevos/izaje.js';
import * as EXCAV from './nuevos/excav.js';
import * as MONTAC from './nuevos/montac.js';
import type { CursoRehecho } from './partes.js';
import { VIDEOS_GESTION as C } from './videos-gestion.js';
import { VIDEOS_CAMPO as K } from './videos-campo.js';
import { VIDEOS_NUEVOS as V } from './videos-nuevos.js';

export interface Contenido {
  FICHA: FichaCurso;
  LECTURAS: readonly (readonly string[])[];
  CASOS: readonly (readonly string[])[];
}

export type Parte = [titulo: string, video: VideoSemilla, lectura: string, caso: string];

/** Arma un curso en 2 partes; también lo usan los de salud (T-174 #627). */
export const curso = (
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
  // T-164 (#609): gestión y cumplimiento, aprobados por NOVIT el 25/12/2026.
  curso(IPERC, BANCO_IPERC, [
    [
      'Identifica, evalúa y controla',
      C.iperc,
      'Del peligro al control, en tu puesto',
      'Las bandejas del horno',
    ],
    [
      'Haz tu ATS y actualízalo',
      C.ats,
      'Llena el ATS y detente si algo cambia',
      'La salida del colegio',
    ],
  ]),
  curso(ESTRES, BANCO_ESTRES, [
    [
      'Reconoce lo que te desgasta',
      C.estres,
      'Lo que desgasta y sus señales',
      'Tres puestos en una',
    ],
    [
      'Conversa, corrige y acompaña',
      C.apoyo,
      'Escuchar, organizar y pedir ayuda',
      'El turno de Edwin',
    ],
  ]),
  curso(HOSTIG, BANCO_HOSTIG, [
    [
      'Reconócelo sin excusas',
      C.hostigamiento,
      'Qué es y qué no es excusa',
      'Las primeras semanas de Karina',
    ],
    [
      'Denuncia con respaldo',
      C.denuncia,
      'La queja, los plazos y la protección',
      'Lo que contó Elías',
    ],
  ]),
  curso(COMITE, BANCO_COMITE, [
    [
      'Un comité que funciona',
      C.comite,
      'Elecciones, reuniones y libro de actas',
      'La primera reunión de Nilda',
    ],
    [
      'Inspecciona y haz seguimiento',
      C.inspeccion,
      'Del recorrido a la solución',
      'Hugo recorre la lavandería',
    ],
  ]),
  // T-166 (#613): liderazgo y tareas de alto riesgo, aprobados por NOVIT el 26/12/2026.
  curso(LIDER, BANCO_LIDER, [
    [
      'Observar y conversar sin sancionar',
      K.conversar,
      'Observa, pregunta y acuerda un cambio',
      'El guante de Abel',
    ],
    [
      'Reconocer, corregir y dar el ejemplo',
      K.ejemplo,
      'Ejemplo, reconocimiento y respuesta',
      'Debajo de la camioneta',
    ],
  ]),
  curso(IZAJE, BANCO_IZAJE, [
    [
      'Revisa antes de izar',
      K.revisarIzaje,
      'Peso, aparejos y zona de izaje',
      'La bomba sin placa',
    ],
    [
      'Señales claras y nadie debajo',
      K.senales,
      'Señales de mano y zona de caída',
      'Las vigas del segundo piso',
    ],
  ]),
  curso(EXCAV, BANCO_EXCAV, [
    [
      'Reconoce lo que puede fallar',
      K.zanja,
      'Derrumbes, redes enterradas y bordes',
      'El tubo que nadie conocía',
    ],
    [
      'Protege antes de entrar',
      K.proteger,
      'Protección, escalera, aire y rescate',
      'Después del temblor',
    ],
  ]),
  curso(MONTAC, BANCO_MONTAC, [
    [
      'Rutas, puntos ciegos y prioridad',
      K.peatones,
      'Camina, cruza y cede el paso',
      'La guía de Milagros',
    ],
    [
      'Inspección, carga estable y estacionamiento',
      K.operar,
      'Revisar, cargar, circular y estacionar',
      'El turno de Wilmer',
    ],
  ]),
];

export const CURSOS_NUEVOS: readonly CursoCatalogoSemilla[] = CURSOS.map((c) => c.catalogo);
export const PARTES_NUEVAS: readonly CursoRehecho[] = CURSOS.map((c) => c.partes);
