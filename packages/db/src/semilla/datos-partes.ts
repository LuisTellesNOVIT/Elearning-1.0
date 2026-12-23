// Cursos generales en 2 partes: RCP (T-125) y SST, EPP, ALT, LOTO e INC (T-127), aprobados por NOVIT el
// 23/12/2026. Cada parte tiene video, lectura y caso práctico.
import { CASOS } from './casos-partes.js';
import { muestra } from './datos-etapa-1.js';
import { PARTES_RCP } from './datos-rcp.js';
import { VIDEOS, type VideoSemilla } from './datos-videos.js';
import { LECTURAS } from './lecturas-partes.js';
import type { CursoEnPartes } from './partes.js';
import { VIDEOS_PARTES } from './videos-partes.js';

type Codigo = keyof typeof LECTURAS;

interface Parte {
  /** Módulo actual que se reutiliza. */
  modulo: string;
  titulo: string;
  lectura: string;
  caso: string;
  /** Video nuevo; sin él, la parte conserva el que ya tiene el módulo. */
  video?: VideoSemilla;
}

const curso = (codigo: Codigo, ...partes: [Parte, Parte]): CursoEnPartes => ({
  codigo,
  partes: partes.map((p, i) => {
    const n = i as 0 | 1;
    const actual = muestra(`Video: ${p.modulo}`);
    return {
      desde: muestra(p.modulo),
      titulo: muestra(`Parte ${n + 1} · ${p.titulo}`),
      lecciones: [
        {
          desde: actual,
          titulo: p.video?.leccion ?? actual,
          duracion_min: 2,
          ...(p.video ? { video: p.video } : {}),
        },
        {
          desde: muestra(`Puntos clave: ${p.modulo}`),
          titulo: muestra(`Lectura: ${p.lectura}`),
          duracion_min: 4,
          contenido_texto: LECTURAS[codigo][n].join('\n'),
        },
        {
          desde: muestra(`Caso práctico: ${p.modulo}`),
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

export const CURSOS_EN_PARTES: readonly CursoEnPartes[] = [
  { codigo: 'RCP', partes: PARTES_RCP },
  curso(
    'SST',
    {
      modulo: 'Peligro, riesgo y accidente',
      titulo: 'Reconoce y controla',
      lectura: 'Del peligro al control',
      caso: 'Aceite en el pasillo',
    },
    {
      modulo: 'Reporte de incidentes',
      titulo: 'Participa y reporta',
      lectura: 'Tus derechos, tu comité y el reporte',
      caso: 'El primer día de Lucía',
      video: VIDEOS_PARTES.SST,
    },
  ),
  curso(
    'EPP',
    {
      modulo: 'Qué es el EPP',
      titulo: 'Elige y ajusta tu EPP',
      lectura: 'El equipo correcto para cada riesgo',
      caso: 'Vas a esmerilar una pieza',
    },
    {
      modulo: 'Inspección y cuidado',
      titulo: 'Revisa y cuida tu EPP',
      lectura: 'Inspecciona, limpia y guarda',
      caso: 'Una fisura en el casco',
      video: VIDEOS_PARTES.EPP,
    },
  ),
  curso(
    'ALT',
    {
      modulo: 'Sistema de protección contra caídas',
      titulo: 'Protégete de las caídas',
      lectura: 'Antes de subir y siempre conectado',
      caso: 'Una luminaria a 5 metros',
    },
    {
      modulo: 'Escaleras y andamios',
      titulo: 'Sube seguro y prepara el rescate',
      lectura: 'Revisa, sube y ten listo el rescate',
      caso: 'El andamio sin tarjeta',
      video: VIDEOS_PARTES.ALT,
    },
  ),
  curso(
    'LOTO',
    {
      modulo: 'Riesgo eléctrico',
      titulo: 'Reconoce las energías',
      lectura: 'Las energías que no ves',
      caso: 'La prensa atascada',
      video: VIDEOS_PARTES.LOTO,
    },
    {
      modulo: 'Procedimiento LOTO',
      titulo: 'Bloquea y verifica',
      lectura: 'Bloqueo y etiquetado paso a paso',
      caso: 'La faja del transportador',
    },
  ),
  curso(
    'INC',
    {
      modulo: 'Uso del extintor',
      titulo: 'Previene y usa el extintor',
      lectura: 'El fuego y su extintor',
      caso: 'Fuego en el comedor',
    },
    {
      modulo: 'Evacuación',
      titulo: 'Evacúa a tiempo',
      lectura: 'Cómo salir a salvo',
      caso: 'Suena la alarma',
      // El video de la guía de evacuación (T-121) ya enseña lo mismo.
      video: { ...evacuacion, leccion: muestra('Video: Evacuación y señales') },
    },
  ),
];
