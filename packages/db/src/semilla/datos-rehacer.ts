// Cursos del catálogo en 2 partes: grupos 1 (T-130 #551) y 2 (T-131 #553) del plan que NOVIT aprobó el 24/12/2026.
import { CASOS_RIESGO } from './casos-riesgo.js';
import { CASOS_SALUD } from './casos-salud.js';
import { muestra } from './datos-etapa-1.js';
import { VIDEOS, type VideoSemilla } from './datos-videos.js';
import { LECTURAS_RIESGO } from './lecturas-riesgo.js';
import { LECTURAS_SALUD } from './lecturas-salud.js';
import type { CursoRehecho } from './partes.js';
import { VIDEOS_RIESGO } from './videos-riesgo.js';
import { VIDEOS_SALUD } from './videos-salud.js';

const LECTURAS = { ...LECTURAS_SALUD, ...LECTURAS_RIESGO };
const CASOS = { ...CASOS_SALUD, ...CASOS_RIESGO };

interface Parte {
  titulo: string;
  video: VideoSemilla;
  lectura: string;
  caso: string;
}

const curso = (
  codigo: keyof typeof LECTURAS,
  partes: [Parte, Parte],
  titulo?: string,
): CursoRehecho => ({
  codigo,
  ...(titulo === undefined ? {} : { titulo }),
  partes: partes.map((p, i) => {
    const n = i as 0 | 1;
    return {
      titulo: muestra(`Parte ${n + 1} · ${p.titulo}`),
      lecciones: [
        { titulo: p.video.leccion, duracion_min: 2, video: p.video },
        {
          titulo: muestra(`Lectura: ${p.lectura}`),
          duracion_min: 4,
          contenido_texto: LECTURAS[codigo][n].join('\n'),
        },
        {
          titulo: muestra(`Caso práctico: ${p.caso}`),
          duracion_min: 3,
          contenido_texto: CASOS[codigo][n].join('\n'),
        },
      ],
    };
  }),
});

const evacuacion = VIDEOS.find((v) => v.s3_key === 'muestra/video-evac.mp4');
if (evacuacion === undefined) throw new Error('Falta el video de evacuación.');
const V = { ...VIDEOS_SALUD, ...VIDEOS_RIESGO };

export const CURSOS_REHECHOS: readonly CursoRehecho[] = [
  curso('RESP', [
    {
      titulo: 'Reconoce lo que respiras',
      video: V.polvos,
      lectura: 'Qué hay en el aire y cómo controlarlo',
      caso: 'Una nube de polvo',
    },
    {
      titulo: 'Usa bien tu respirador',
      video: V.respirador,
      lectura: 'El respirador correcto, bien sellado',
      caso: 'Vas a pintar con solvente',
    },
  ]),
  curso('RUIDO', [
    {
      titulo: 'Reconoce el ruido que daña',
      video: V.ruido,
      lectura: 'Límites, medición y control del ruido',
      caso: 'La compresora nueva',
    },
    {
      titulo: 'Protege tus oídos',
      video: V.tapones,
      lectura: 'Tapones y orejeras, paso a paso',
      caso: 'La sala de esmerilado',
    },
  ]),
  curso('ERGO', [
    {
      titulo: 'Adapta tu puesto',
      video: V.posturas,
      lectura: 'Tu puesto a tu medida',
      caso: 'El hormigueo de Marta',
    },
    {
      titulo: 'Levanta sin lesionarte',
      video: V.cargas,
      lectura: 'La técnica y las ayudas mecánicas',
      caso: 'Una caja sin etiqueta',
    },
  ]),
  curso('FATIGA', [
    {
      titulo: 'Reconoce la fatiga',
      video: V.fatiga,
      lectura: 'Causas, señales y horas de riesgo',
      caso: 'Las 3 de la mañana',
    },
    {
      titulo: 'Descansa y reporta',
      video: V.descanso,
      lectura: 'Dormir bien y avisar a tiempo',
      caso: 'Un antialérgico antes del turno',
    },
  ]),
  curso(
    'EVAC',
    [
      {
        titulo: 'Conoce las señales y evacúa',
        video: evacuacion,
        lectura: 'Las señales y tu ruta de salida',
        caso: 'Humo en el pasillo',
      },
      {
        titulo: 'Actúa en un sismo',
        video: V.sismo,
        lectura: 'Antes, durante y después de un sismo',
        caso: 'Tiembla en el almacén',
      },
    ],
    'Guía de Evacuación y Señalización',
  ),
  curso('PREV', [
    {
      titulo: 'Reconoce el riesgo',
      video: V.riesgos,
      lectura: 'Tipos de riesgo y señales',
      caso: 'Tu primer recorrido',
    },
    {
      titulo: 'Controla y actúa',
      video: V.controles,
      lectura: 'Del mejor control al permiso de trabajo',
      caso: 'Dos minutos en la escalera',
    },
  ]),
  curso('CONF', [
    {
      titulo: 'Reconoce el peligro y mide',
      video: V.confinado,
      lectura: 'Cómo reconocer y medir un espacio confinado',
      caso: 'El tanque que no huele',
    },
    {
      titulo: 'Entra con un plan',
      video: V.vigia,
      lectura: 'El plan de ingreso, paso a paso',
      caso: 'Marco está mareado',
    },
  ]),
  curso('MATPEL', [
    {
      titulo: 'Conoce el producto',
      video: V.etiqueta,
      lectura: 'El rombo, la etiqueta y la hoja de seguridad',
      caso: 'La botella sin nombre',
    },
    {
      titulo: 'Guarda y responde',
      video: V.derrame,
      lectura: 'Almacén seguro y respuesta a derrames',
      caso: 'Un líquido en el piso',
    },
  ]),
  curso('MANDEF', [
    {
      titulo: 'Antes de conducir',
      video: V.preuso,
      lectura: 'Tú, tu camioneta y la vuelta de 360°',
      caso: 'Todos están apurados',
    },
    {
      titulo: 'En la vía',
      video: V.defensivo,
      lectura: 'Conducir y reaccionar a tiempo',
      caso: 'Un camión minero adelante',
    },
  ]),
];
