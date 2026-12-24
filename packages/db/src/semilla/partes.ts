// Forma de un curso en 2 partes (T-125, T-127): video, lectura y caso práctico en cada una.
import type { VideoSemilla } from './datos-videos.js';

export interface LeccionParte {
  /** Título de la lección actual que se reutiliza: conserva su avance y sus notas. */
  desde: string;
  titulo: string;
  duracion_min: number;
  /** Texto nuevo; sin él, la lección es un video. */
  contenido_texto?: string;
  /** Video nuevo; sin él ni texto, la lección no cambia de contenido y conserva todo su avance. */
  video?: VideoSemilla;
}

export interface CursoEnPartes {
  /** Código del curso general. */
  codigo: string;
  partes: readonly { desde: string; titulo: string; lecciones: readonly LeccionParte[] }[];
}

/** Curso del catálogo que se rehace completo (T-130): nadie lo ha empezado, así que nada se reutiliza. */
export interface CursoRehecho {
  codigo: string;
  /** Nombre nuevo del curso, si cambia. */
  titulo?: string;
  partes: readonly { titulo: string; lecciones: readonly Omit<LeccionParte, 'desde'>[] }[];
}

/** Decisión de un caso práctico: la opción correcta va en negrita y cada una explica por qué. */
export const decision = (
  pregunta: string,
  opciones: [texto: string, porque: string][],
  ok: number,
) =>
  `<h3>${pregunta}</h3><ol>${opciones
    .map(
      ([texto, porque], i) =>
        `<li>${i === ok ? `<strong>${texto}</strong>` : texto}<blockquote>${porque}</blockquote></li>`,
    )
    .join('')}</ol>`;
