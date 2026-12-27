// Datos semilla de la etapa 1 · Aprender (issue #164): categorías, los 6 cursos del catálogo general
// con contenido de muestra, sus bancos y evaluaciones finales, y las matrículas de Empresa Andina.
//
// Fuentes:
// - Cursos, categorías y duraciones: el prototipo (`prototipo/NOVIT Learning.dc.html`, COURSES) y el
//   Excel `plantillas/ejemplo-export-calificaciones.xlsx` (título y «Obligatorio»). El nivel no está en
//   la especificación: se eligió por el tema y queda para que NOVIT lo ajuste (como en la decisión #123).
// - Contenido: decisión #24. Hasta que NOVIT entregue el contenido final, todo lo que ve el trabajador
//   (lecciones, materiales, banco y enunciados) lleva «[MUESTRA]»; las portadas son las fotos de
//   `prototipo/fe-img/`, copiadas a `apps/web/public/muestra/cursos/`.
// - Matrículas, avance y notas: las 247 filas del Excel (DF §12). Los certificados son de la etapa 2.
//
// Todo es ficticio y de prueba. Los enunciados son de muestra: NOVIT los reemplaza antes de la puerta 1.

import type { CursoNivel } from '../generado/client.js';
import { MARCA_MUESTRA } from '../contenido-muestra.js';
import type { PreguntaSemilla } from './bancos/preguntas.js';
import { PREGUNTAS as PREGUNTAS_RCP } from './bancos/rcp.js';
import { PREGUNTAS as PREGUNTAS_INC } from './bancos/inc.js';
import { PREGUNTAS as PREGUNTAS_LOTO } from './bancos/loto.js';
import { PREGUNTAS as PREGUNTAS_ALT } from './bancos/alt.js';
import { PREGUNTAS as PREGUNTAS_EPP } from './bancos/epp.js';
import { PREGUNTAS as PREGUNTAS_SST } from './bancos/sst.js';

export type { PreguntaSemilla };

/** Prefijo de lo que ve el trabajador en el contenido de muestra (decisión #24). */
export const muestra = (texto: string): string => `${MARCA_MUESTRA} ${texto}`;

export const CATEGORIAS = [
  { nombre: 'Seguridad', orden: 1 },
  { nombre: 'Salud', orden: 2 },
  { nombre: 'Emergencias', orden: 3 },
  { nombre: 'Cumplimiento', orden: 4 },
] as const;

export type NombreCategoria = (typeof CATEGORIAS)[number]['nombre'];

/** Categorías de los cursos de salud, una por ruta (T-174 #627). Las crea `semilla-salud.ts`. */
export const CATEGORIAS_SALUD = [
  'Corazón sano',
  'Mamá y bebé',
  'Detección temprana',
  'Mente y descanso',
  'Adulto mayor',
] as const;

/**
 * Archivos de muestra del almacenamiento (recurso.s3_key). El PDF y los subtítulos están en
 * `packages/db/muestras/`; subirlos al almacenamiento de cada ambiente es parte de HU-T05 (reproductor).
 * El video queda pendiente: no se descargó ninguno (los archivos de afuera requieren autorización) y
 * su formato depende de P-83 (#161, transcodificación a HLS).
 */
export const RECURSOS_MUESTRA = {
  video: {
    s3_key: 'muestra/video-muestra.mp4',
    nombre: muestra('Video de ejemplo'),
    mime: 'video/mp4',
    /** Pendiente hasta que exista el archivo (P-83, #161): 0 bytes. */
    bytes: 0n,
    duracion_seg: 60,
  },
  pdf: {
    s3_key: 'muestra/documento-muestra.pdf',
    nombre: muestra('Documento de ejemplo'),
    mime: 'application/pdf',
    /** Tamaño real de `packages/db/muestras/documento-muestra.pdf`. */
    bytes: 781n,
    duracion_seg: null,
  },
} as const;

/** Subtítulos del video de muestra (WebVTT en `packages/db/muestras/video-muestra.es.vtt`). */
export const SUBTITULO_MUESTRA = {
  vtt_key: 'muestra/video-muestra.es.vtt',
  transcripcion: `${MARCA_MUESTRA} Este es un video de ejemplo de la Escuela de Prevención. El contenido final de cada curso lo entrega NOVIT antes de la demo de la etapa 1.`,
};

/** URL de las lecciones de tipo enlace (https obligatorio, RN-CUR-09). */
export const URL_ENLACE_MUESTRA = 'https://www.gob.pe/mtpe';

export interface CursoSemilla {
  codigo: string;
  /** Título del Excel de calificaciones, tal cual. */
  titulo: string;
  categoria: NombreCategoria | (typeof CATEGORIAS_SALUD)[number];
  nivel: CursoNivel;
  obligatorio: boolean;
  alto_riesgo: boolean;
  /** Suma de sus 20 lecciones (03-modelo-de-datos.md: «Suma de lecciones»). */
  duracion_min: number;
  /** Foto de `prototipo/fe-img/` copiada en `apps/web/public/muestra/cursos/`. */
  portada: string;
  descripcion: string;
  /** «Lo que aprenderás» de la ficha del curso (RN-CUR-11, T-80 #435): hasta 8 puntos. */
  aprendizajes?: readonly string[];
  /** «Habilidades que ganarás» (RN-CUR-11): hasta 10. */
  habilidades?: readonly string[];
  /** 4 módulos; cada uno con 5 lecciones generadas a partir de su tema (ver leccionesDelModulo). */
  modulos: readonly string[];
  /**
   * Banco de muestra con 60 preguntas (T-104, #498): cada intento sortea 20, así la nota es el número
   * de correctas y las 3 rondas no repiten preguntas (RN-EVA-02, P-188 #496).
   */
  preguntas: readonly PreguntaSemilla[];
}

/**
 * La evaluación final de los cursos de la semilla (RN-EVA-01 a RN-EVA-05). Cada intento sortea 20 de
 * las 60 preguntas del banco: con 20 preguntas la nota (correctas / total × 20, RN-EVA-03) es el número
 * de correctas, y así caben todas las notas del Excel (de 10 a 20, también las impares). Con 60 en el
 * banco, las 3 rondas (RN-EVA-05) no repiten ninguna pregunta (RN-EVA-02, P-188 #496).
 */
export const EVALUACION_SEMILLA = {
  cantidad_sorteo: 20,
  nota_minima: 14,
  intentos_max: 3,
  espera_horas: 24,
  tiempo_limite_min: 30,
  mostrar_respuestas: true,
} as const;

/** Lecciones por módulo y por curso: 4 × 5 = 20. El avance del Excel va de 5 en 5 % (RN-PRO-03). */
export const LECCIONES_POR_MODULO = 5;
export const LECCIONES_POR_CURSO = 20;

export const CURSOS: readonly CursoSemilla[] = [
  {
    codigo: 'SST',
    titulo: 'Seguridad y Salud en el Trabajo (SST)',
    categoria: 'Seguridad',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 360,
    portada: '/muestra/cursos/sst.jpg',
    descripcion: muestra(
      'Conceptos básicos de seguridad y salud en el trabajo: peligros y riesgos, derechos y deberes del trabajador, el comité de SST y cómo reportar incidentes.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Reconocer las obligaciones del empleador y del trabajador (Ley 29783)',
      'Identificar peligros y evaluar riesgos con la matriz IPERC',
      'Reportar incidentes y condiciones inseguras a tiempo',
      'Participar en el comité y en las inspecciones de SST',
    ],
    habilidades: ['Gestión de SST', 'IPERC', 'Reporte de incidentes'],
    modulos: [
      'Peligro, riesgo y accidente',
      'Derechos y deberes en SST',
      'Comité y supervisor de SST',
      'Reporte de incidentes',
    ],
    preguntas: PREGUNTAS_SST,
  },
  {
    codigo: 'EPP',
    titulo: 'Uso correcto de EPP',
    categoria: 'Seguridad',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 150,
    portada: '/muestra/cursos/epp.jpg',
    descripcion: muestra(
      'Selección, uso, inspección y cuidado del equipo de protección personal: casco, lentes, guantes, protección auditiva, respiratoria y calzado de seguridad.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Elegir el EPP adecuado para cada tarea',
      'Inspeccionar el EPP antes de usarlo',
      'Usar, limpiar y guardar correctamente casco, lentes, guantes y calzado',
    ],
    habilidades: ['Uso de EPP', 'Inspección de equipos'],
    modulos: [
      'Qué es el EPP',
      'Protección de cabeza, ojos y oídos',
      'Protección de manos, pies y vías respiratorias',
      'Inspección y cuidado',
    ],
    preguntas: PREGUNTAS_EPP,
  },
  {
    codigo: 'ALT',
    titulo: 'Trabajos en altura',
    categoria: 'Seguridad',
    nivel: 'intermedio',
    obligatorio: false,
    alto_riesgo: true,
    duracion_min: 240,
    portada: '/muestra/cursos/alt.jpg',
    descripcion: muestra(
      'Prevención de caídas en trabajos en altura: permisos, sistemas de protección contra caídas, puntos de anclaje, escaleras, andamios y rescate.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Reconocer el riesgo de caída desde 1.8 m',
      'Inspeccionar y colocarse el arnés de cuerpo completo',
      'Elegir puntos de anclaje y líneas de vida',
      'Actuar ante una caída con el plan de rescate',
    ],
    habilidades: ['Trabajo en altura', 'Sistemas de detención de caídas', 'Rescate'],
    modulos: [
      'Riesgos del trabajo en altura',
      'Sistema de protección contra caídas',
      'Escaleras y andamios',
      'Permiso de trabajo y rescate',
    ],
    preguntas: PREGUNTAS_ALT,
  },
  {
    codigo: 'LOTO',
    titulo: 'Riesgo eléctrico y bloqueo LOTO',
    categoria: 'Seguridad',
    nivel: 'avanzado',
    obligatorio: false,
    alto_riesgo: true,
    duracion_min: 180,
    portada: '/muestra/cursos/loto.jpg',
    descripcion: muestra(
      'Riesgos de la energía eléctrica y de otras energías peligrosas, y el procedimiento de bloqueo y etiquetado (LOTO) para intervenir equipos de forma segura.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Reconocer los efectos de la corriente eléctrica',
      'Aplicar el bloqueo y etiquetado paso a paso',
      'Verificar la energía cero antes de intervenir',
    ],
    habilidades: ['Bloqueo y etiquetado (LOTO)', 'Riesgo eléctrico'],
    modulos: [
      'Riesgo eléctrico',
      'Energías peligrosas',
      'Procedimiento LOTO',
      'Verificación de energía cero',
    ],
    preguntas: PREGUNTAS_LOTO,
  },
  {
    codigo: 'INC',
    titulo: 'Prevención y control de incendios',
    categoria: 'Emergencias',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 165,
    portada: '/muestra/cursos/inc.jpg',
    descripcion: muestra(
      'Cómo se produce un incendio, cómo prevenirlo, tipos de fuego y de extintores, uso del extintor y evacuación segura.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Reconocer las clases de fuego',
      'Elegir y usar el extintor correcto',
      'Seguir el plan de evacuación de tu sede',
    ],
    habilidades: ['Uso de extintores', 'Evacuación'],
    modulos: [
      'El fuego y sus causas',
      'Clases de fuego y extintores',
      'Uso del extintor',
      'Evacuación',
    ],
    preguntas: PREGUNTAS_INC,
  },
  {
    codigo: 'RCP',
    titulo: 'Primeros auxilios y RCP',
    categoria: 'Emergencias',
    nivel: 'intermedio',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 120,
    portada: '/muestra/cursos/rcp.jpg',
    descripcion: muestra(
      'Atención inicial de lesionados en el trabajo: evaluación de la escena, reanimación cardiopulmonar (RCP), uso del DEA, hemorragias, quemaduras y fracturas.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Evaluar la escena antes de atender a un lesionado',
      'Aplicar RCP de alta calidad en adultos',
      'Usar el desfibrilador externo automático (DEA)',
      'Controlar hemorragias y atender quemaduras',
    ],
    habilidades: ['Primeros auxilios', 'RCP', 'Uso del DEA'],
    modulos: [
      'Evaluación de la escena',
      'Reanimación cardiopulmonar',
      'Hemorragias y quemaduras',
      'Fracturas y traslado',
    ],
    preguntas: PREGUNTAS_RCP,
  },
];

export type CodigoCurso = 'SST' | 'EPP' | 'ALT' | 'LOTO' | 'INC' | 'RCP';

/** Curso base de FeSeguros (decisión #16): «Seguridad y Salud en el Trabajo (SST)». */
export const CODIGO_CURSO_BASE: CodigoCurso = 'SST';

export type TipoLeccionSemilla = 'video' | 'pdf' | 'texto' | 'enlace';

export interface LeccionSemilla {
  titulo: string;
  tipo: TipoLeccionSemilla;
  contenido_texto: string | null;
  url: string | null;
  permite_offline: boolean;
}

/**
 * Las 5 lecciones de muestra de un módulo: video, lectura en PDF, puntos clave (texto), caso práctico
 * (texto) y un enlace de referencia. sesion_vivo y presentacion no se usan (decisión #18).
 */
export function leccionesDelModulo(tema: string): LeccionSemilla[] {
  const parrafo = (titulo: string, texto: string) =>
    `<h2>${titulo}</h2><p>${MARCA_MUESTRA} ${texto}</p>`;
  return [
    {
      titulo: muestra(`Video: ${tema}`),
      tipo: 'video',
      contenido_texto: null,
      url: null,
      permite_offline: true,
    },
    {
      titulo: muestra(`Lectura: ${tema}`),
      tipo: 'pdf',
      contenido_texto: null,
      url: null,
      permite_offline: true,
    },
    {
      titulo: muestra(`Puntos clave: ${tema}`),
      tipo: 'texto',
      contenido_texto: parrafo(
        tema,
        'Texto de ejemplo con los puntos clave del tema. NOVIT entrega el contenido final.',
      ),
      url: null,
      permite_offline: true,
    },
    {
      titulo: muestra(`Caso práctico: ${tema}`),
      tipo: 'texto',
      contenido_texto: parrafo(
        'Caso práctico',
        `Situación de ejemplo sobre ${tema.toLowerCase()} en una planta de Empresa Andina.`,
      ),
      url: null,
      permite_offline: true,
    },
    {
      titulo: muestra(`Para saber más: ${tema}`),
      tipo: 'enlace',
      contenido_texto: null,
      url: URL_ENLACE_MUESTRA,
      permite_offline: false,
    },
  ];
}

/** Estado de la fila del Excel. «por_vencer» es del certificado: la matrícula es aprobado (P-86, #166). */
export type EstadoExcel =
  'no_iniciado' | 'en_curso' | 'aprobado' | 'desaprobado' | 'vencido' | 'por_vencer';

/**
 * Las 247 filas de `plantillas/ejemplo-export-calificaciones.xlsx`, en su orden:
 * [DNI, curso, avance %, nota final, intentos, estado, fecha de evaluación (AAAA-MM-DD)].
 */
export type FilaCalificacion = readonly [
  dni: string,
  curso: CodigoCurso,
  avance: number,
  nota: number | null,
  intentos: number | null,
  estado: EstadoExcel,
  fecha: string | null,
];

export const CALIFICACIONES: readonly FilaCalificacion[] = [
  ['42810343', 'INC', 0, null, null, 'no_iniciado', null],
  ['42810343', 'RCP', 100, 19, 1, 'vencido', '2025-11-13'],
  ['42810343', 'SST', 55, null, null, 'en_curso', null],
  ['42810343', 'EPP', 100, 17, 1, 'aprobado', '2026-09-01'],
  ['45024115', 'INC', 100, 16, 1, 'aprobado', '2026-08-08'],
  ['45024115', 'RCP', 100, 14, 1, 'aprobado', '2026-10-01'],
  ['45024115', 'SST', 100, 19, 1, 'aprobado', '2026-05-23'],
  ['45024115', 'EPP', 100, 12, 1, 'desaprobado', '2026-06-15'],
  ['43097281', 'INC', 100, 16, 1, 'aprobado', '2026-01-18'],
  ['43097281', 'RCP', 100, 15, 1, 'por_vencer', '2025-12-11'],
  ['43097281', 'SST', 100, 20, 1, 'aprobado', '2026-02-26'],
  ['43097281', 'EPP', 100, 17, 1, 'vencido', '2025-11-22'],
  ['48997858', 'INC', 100, 17, 1, 'aprobado', '2026-06-28'],
  ['48997858', 'RCP', 0, null, null, 'no_iniciado', null],
  ['48997858', 'SST', 100, 14, 1, 'aprobado', '2026-10-05'],
  ['48997858', 'EPP', 100, 10, 1, 'desaprobado', '2026-11-07'],
  ['48617169', 'INC', 100, 14, 1, 'aprobado', '2026-09-16'],
  ['48617169', 'RCP', 100, 15, 1, 'aprobado', '2026-10-04'],
  ['48617169', 'SST', 100, 14, 2, 'aprobado', '2026-07-28'],
  ['48617169', 'EPP', 100, 14, 3, 'aprobado', '2026-06-14'],
  ['45107072', 'INC', 100, 14, 1, 'aprobado', '2026-09-28'],
  ['45107072', 'SST', 100, 14, 2, 'aprobado', '2026-02-24'],
  ['45107072', 'EPP', 0, null, null, 'no_iniciado', null],
  ['41976828', 'INC', 85, null, null, 'en_curso', null],
  ['41976828', 'RCP', 100, 14, 1, 'aprobado', '2026-06-16'],
  ['41976828', 'SST', 100, 12, 1, 'desaprobado', '2026-04-25'],
  ['41976828', 'EPP', 100, 11, 3, 'desaprobado', '2026-10-27'],
  ['44518934', 'INC', 100, 14, 2, 'aprobado', '2026-02-27'],
  ['44518934', 'SST', 0, null, null, 'no_iniciado', null],
  ['44518934', 'EPP', 0, null, null, 'no_iniciado', null],
  ['42441057', 'INC', 40, null, null, 'en_curso', null],
  ['42441057', 'LOTO', 100, 14, 1, 'aprobado', '2026-11-13'],
  ['42441057', 'SST', 100, 13, 3, 'desaprobado', '2026-06-09'],
  ['42441057', 'ALT', 100, 13, 1, 'desaprobado', '2026-10-30'],
  ['42441057', 'EPP', 0, null, null, 'no_iniciado', null],
  ['41967825', 'INC', 100, 13, 2, 'desaprobado', '2026-02-26'],
  ['41967825', 'RCP', 100, 15, 1, 'por_vencer', '2025-12-21'],
  ['41967825', 'LOTO', 70, null, null, 'en_curso', null],
  ['41967825', 'SST', 100, 16, 1, 'aprobado', '2026-10-31'],
  ['41967825', 'ALT', 100, 18, 1, 'aprobado', '2026-03-02'],
  ['41967825', 'EPP', 100, 13, 1, 'desaprobado', '2026-10-17'],
  ['40209031', 'INC', 0, null, null, 'no_iniciado', null],
  ['40209031', 'RCP', 100, 19, 1, 'aprobado', '2026-07-18'],
  ['40209031', 'LOTO', 100, 17, 2, 'aprobado', '2026-07-11'],
  ['40209031', 'SST', 100, 10, 1, 'desaprobado', '2026-09-22'],
  ['40209031', 'ALT', 100, 14, 2, 'aprobado', '2026-08-17'],
  ['40209031', 'EPP', 100, 17, 1, 'aprobado', '2026-09-11'],
  ['44537923', 'INC', 100, 16, 1, 'aprobado', '2026-06-29'],
  ['44537923', 'LOTO', 100, 20, 1, 'por_vencer', '2025-12-25'],
  ['44537923', 'SST', 100, 20, 1, 'aprobado', '2026-11-29'],
  ['44537923', 'ALT', 100, 16, 1, 'aprobado', '2026-04-23'],
  ['44537923', 'EPP', 100, 13, 1, 'desaprobado', '2025-12-21'],
  ['43923498', 'INC', 100, 16, 2, 'aprobado', '2026-05-14'],
  ['43923498', 'RCP', 100, 14, 1, 'aprobado', '2026-05-19'],
  ['43923498', 'LOTO', 0, null, null, 'no_iniciado', null],
  ['43923498', 'SST', 100, 14, 2, 'vencido', '2025-11-29'],
  ['43923498', 'ALT', 100, 19, 1, 'vencido', '2025-12-03'],
  ['43923498', 'EPP', 100, 14, 2, 'aprobado', '2026-08-03'],
  ['43798379', 'INC', 100, 13, 1, 'desaprobado', '2026-02-19'],
  ['43798379', 'LOTO', 100, 10, 1, 'desaprobado', '2026-01-20'],
  ['43798379', 'SST', 40, null, null, 'en_curso', null],
  ['43798379', 'ALT', 100, 14, 1, 'aprobado', '2026-09-10'],
  ['43798379', 'EPP', 100, 16, 1, 'aprobado', '2026-09-23'],
  ['47190293', 'INC', 100, 15, 1, 'aprobado', '2026-02-16'],
  ['47190293', 'RCP', 100, 16, 1, 'aprobado', '2026-07-31'],
  ['47190293', 'LOTO', 100, 14, 1, 'aprobado', '2026-11-09'],
  ['47190293', 'SST', 100, 13, 2, 'desaprobado', '2025-12-11'],
  ['47190293', 'ALT', 100, 14, 1, 'aprobado', '2026-09-25'],
  ['47190293', 'EPP', 100, 14, 1, 'aprobado', '2026-02-23'],
  ['45747119', 'INC', 100, 17, 1, 'aprobado', '2026-11-17'],
  ['45747119', 'LOTO', 100, 15, 1, 'aprobado', '2026-04-08'],
  ['45747119', 'SST', 100, 19, 1, 'aprobado', '2026-11-17'],
  ['45747119', 'ALT', 100, 17, 1, 'aprobado', '2026-11-10'],
  ['45747119', 'EPP', 100, 16, 2, 'por_vencer', '2025-12-22'],
  ['49249732', 'INC', 100, 16, 1, 'aprobado', '2026-05-07'],
  ['49249732', 'RCP', 40, null, null, 'en_curso', null],
  ['49249732', 'LOTO', 100, 16, 1, 'vencido', '2025-11-21'],
  ['49249732', 'SST', 100, 11, 1, 'desaprobado', '2026-02-07'],
  ['49249732', 'ALT', 100, 17, 1, 'aprobado', '2026-04-27'],
  ['49249732', 'EPP', 100, 14, 1, 'aprobado', '2026-04-01'],
  ['41671945', 'INC', 100, 18, 1, 'vencido', '2025-11-09'],
  ['41671945', 'LOTO', 0, null, null, 'no_iniciado', null],
  ['41671945', 'SST', 100, 15, 1, 'aprobado', '2026-04-14'],
  ['41671945', 'ALT', 100, 17, 1, 'aprobado', '2026-02-21'],
  ['41671945', 'EPP', 100, 15, 1, 'aprobado', '2026-10-22'],
  ['41656017', 'INC', 100, 18, 1, 'aprobado', '2026-06-22'],
  ['41656017', 'RCP', 100, 16, 1, 'aprobado', '2026-07-22'],
  ['41656017', 'LOTO', 100, 20, 1, 'aprobado', '2026-10-05'],
  ['41656017', 'SST', 100, 17, 1, 'aprobado', '2026-10-25'],
  ['41656017', 'ALT', 100, 18, 1, 'aprobado', '2026-10-01'],
  ['41656017', 'EPP', 100, 14, 1, 'aprobado', '2026-02-28'],
  ['49361704', 'INC', 100, 14, 2, 'vencido', '2025-11-10'],
  ['49361704', 'RCP', 100, 16, 1, 'aprobado', '2026-04-06'],
  ['49361704', 'LOTO', 100, 17, 1, 'vencido', '2025-11-27'],
  ['49361704', 'SST', 40, null, null, 'en_curso', null],
  ['49361704', 'ALT', 100, 17, 1, 'aprobado', '2026-03-31'],
  ['49361704', 'EPP', 100, 15, 1, 'aprobado', '2026-11-17'],
  ['44003402', 'INC', 100, 16, 2, 'aprobado', '2026-03-17'],
  ['44003402', 'LOTO', 100, 13, 3, 'desaprobado', '2025-11-12'],
  ['44003402', 'SST', 100, 10, 2, 'desaprobado', '2026-09-06'],
  ['44003402', 'ALT', 100, 12, 1, 'desaprobado', '2026-02-18'],
  ['44003402', 'EPP', 100, 14, 1, 'aprobado', '2026-04-11'],
  ['47807870', 'INC', 100, 15, 1, 'aprobado', '2026-04-01'],
  ['47807870', 'RCP', 100, 18, 1, 'por_vencer', '2025-12-25'],
  ['47807870', 'LOTO', 100, 20, 1, 'aprobado', '2026-04-23'],
  ['47807870', 'SST', 100, 15, 1, 'aprobado', '2026-09-25'],
  ['47807870', 'ALT', 100, 16, 1, 'aprobado', '2026-11-29'],
  ['47807870', 'EPP', 100, 18, 1, 'aprobado', '2026-05-19'],
  ['49242600', 'INC', 100, 15, 2, 'aprobado', '2026-05-11'],
  ['49242600', 'RCP', 100, 16, 2, 'aprobado', '2026-01-15'],
  ['49242600', 'LOTO', 100, 14, 2, 'aprobado', '2026-07-19'],
  ['49242600', 'SST', 100, 15, 1, 'aprobado', '2026-01-29'],
  ['49242600', 'ALT', 85, null, null, 'en_curso', null],
  ['49242600', 'EPP', 100, 15, 1, 'aprobado', '2026-08-01'],
  ['46167228', 'INC', 100, 13, 1, 'desaprobado', '2026-03-31'],
  ['46167228', 'RCP', 100, 16, 1, 'aprobado', '2026-03-08'],
  ['46167228', 'LOTO', 100, 17, 1, 'aprobado', '2026-02-22'],
  ['46167228', 'SST', 100, 11, 1, 'desaprobado', '2026-09-28'],
  ['46167228', 'ALT', 100, 11, 1, 'desaprobado', '2026-01-20'],
  ['46167228', 'EPP', 100, 16, 1, 'aprobado', '2026-02-16'],
  ['42021859', 'INC', 100, 20, 1, 'aprobado', '2026-09-23'],
  ['42021859', 'RCP', 100, 18, 1, 'aprobado', '2026-05-01'],
  ['42021859', 'SST', 100, 18, 1, 'por_vencer', '2025-12-16'],
  ['42021859', 'ALT', 0, null, null, 'no_iniciado', null],
  ['42021859', 'EPP', 100, 13, 1, 'desaprobado', '2026-01-03'],
  ['42420821', 'INC', 100, 18, 1, 'aprobado', '2026-05-20'],
  ['42420821', 'RCP', 100, 20, 1, 'por_vencer', '2025-12-07'],
  ['42420821', 'SST', 100, 20, 1, 'aprobado', '2026-07-16'],
  ['42420821', 'ALT', 100, 20, 1, 'aprobado', '2026-04-15'],
  ['42420821', 'EPP', 100, 19, 1, 'por_vencer', '2025-12-27'],
  ['47952574', 'INC', 100, 12, 1, 'desaprobado', '2026-10-06'],
  ['47952574', 'SST', 100, 19, 1, 'aprobado', '2026-04-05'],
  ['47952574', 'ALT', 100, 18, 1, 'aprobado', '2026-04-26'],
  ['47952574', 'EPP', 100, 17, 1, 'aprobado', '2026-06-06'],
  ['48379821', 'INC', 100, 14, 2, 'aprobado', '2026-10-09'],
  ['48379821', 'SST', 100, 16, 1, 'aprobado', '2026-11-07'],
  ['48379821', 'ALT', 100, 13, 1, 'desaprobado', '2026-03-21'],
  ['48379821', 'EPP', 100, 20, 1, 'vencido', '2025-12-03'],
  ['45807197', 'INC', 100, 13, 1, 'desaprobado', '2026-05-10'],
  ['45807197', 'RCP', 100, 14, 3, 'aprobado', '2026-02-03'],
  ['45807197', 'SST', 100, 14, 1, 'aprobado', '2026-05-26'],
  ['45807197', 'ALT', 100, 12, 1, 'desaprobado', '2026-08-06'],
  ['45807197', 'EPP', 100, 14, 3, 'aprobado', '2026-07-01'],
  ['46502509', 'INC', 100, 18, 1, 'aprobado', '2026-05-18'],
  ['46502509', 'RCP', 100, 16, 1, 'aprobado', '2026-04-08'],
  ['46502509', 'SST', 100, 14, 1, 'aprobado', '2026-07-02'],
  ['46502509', 'ALT', 25, null, null, 'en_curso', null],
  ['46502509', 'EPP', 100, 17, 1, 'aprobado', '2026-02-13'],
  ['42784052', 'INC', 100, 14, 1, 'aprobado', '2026-09-05'],
  ['42784052', 'RCP', 0, null, null, 'no_iniciado', null],
  ['42784052', 'SST', 100, 16, 1, 'aprobado', '2026-02-25'],
  ['42784052', 'ALT', 100, 18, 1, 'aprobado', '2026-04-21'],
  ['42784052', 'EPP', 100, 15, 1, 'aprobado', '2026-07-05'],
  ['49890057', 'INC', 100, 11, 1, 'desaprobado', '2026-05-01'],
  ['49890057', 'SST', 100, 15, 1, 'por_vencer', '2026-01-02'],
  ['49890057', 'ALT', 100, 10, 2, 'desaprobado', '2026-03-14'],
  ['49890057', 'EPP', 100, 14, 2, 'aprobado', '2026-04-02'],
  ['42664251', 'INC', 55, null, null, 'en_curso', null],
  ['42664251', 'RCP', 100, 10, 1, 'desaprobado', '2025-11-06'],
  ['42664251', 'SST', 100, 13, 1, 'desaprobado', '2026-09-11'],
  ['42664251', 'ALT', 100, 11, 1, 'desaprobado', '2026-01-01'],
  ['42664251', 'EPP', 55, null, null, 'en_curso', null],
  ['40292619', 'INC', 100, 18, 1, 'aprobado', '2026-07-06'],
  ['40292619', 'RCP', 100, 13, 1, 'desaprobado', '2026-01-16'],
  ['40292619', 'SST', 100, 20, 1, 'aprobado', '2026-02-08'],
  ['40292619', 'ALT', 100, 20, 1, 'aprobado', '2026-02-13'],
  ['40292619', 'EPP', 100, 16, 1, 'por_vencer', '2025-12-27'],
  ['44591946', 'INC', 85, null, null, 'en_curso', null],
  ['44591946', 'RCP', 40, null, null, 'en_curso', null],
  ['44591946', 'LOTO', 100, 16, 1, 'aprobado', '2026-01-11'],
  ['44591946', 'SST', 25, null, null, 'en_curso', null],
  ['44591946', 'ALT', 100, 17, 1, 'aprobado', '2026-03-30'],
  ['44591946', 'EPP', 100, 14, 1, 'aprobado', '2026-08-27'],
  ['41297935', 'INC', 100, 17, 1, 'aprobado', '2026-03-02'],
  ['41297935', 'RCP', 0, null, null, 'no_iniciado', null],
  ['41297935', 'LOTO', 100, 17, 1, 'aprobado', '2026-01-26'],
  ['41297935', 'SST', 100, 16, 1, 'aprobado', '2026-06-23'],
  ['41297935', 'ALT', 55, null, null, 'en_curso', null],
  ['41297935', 'EPP', 100, 17, 1, 'por_vencer', '2025-12-11'],
  ['45540561', 'INC', 100, 16, 1, 'aprobado', '2026-06-21'],
  ['45540561', 'RCP', 100, 19, 1, 'por_vencer', '2025-12-11'],
  ['45540561', 'LOTO', 100, 15, 1, 'aprobado', '2026-04-11'],
  ['45540561', 'SST', 100, 13, 1, 'desaprobado', '2026-10-13'],
  ['45540561', 'ALT', 100, 13, 1, 'desaprobado', '2026-06-13'],
  ['45540561', 'EPP', 100, 15, 2, 'aprobado', '2026-06-26'],
  ['41438687', 'INC', 100, 15, 1, 'aprobado', '2026-09-06'],
  ['41438687', 'RCP', 100, 14, 1, 'aprobado', '2026-03-01'],
  ['41438687', 'LOTO', 0, null, null, 'no_iniciado', null],
  ['41438687', 'SST', 0, null, null, 'no_iniciado', null],
  ['41438687', 'ALT', 100, 16, 3, 'aprobado', '2026-04-20'],
  ['41438687', 'EPP', 100, 17, 1, 'aprobado', '2026-04-29'],
  ['42442608', 'INC', 100, 17, 2, 'aprobado', '2026-03-11'],
  ['42442608', 'RCP', 100, 16, 1, 'aprobado', '2026-05-02'],
  ['42442608', 'LOTO', 100, 13, 1, 'desaprobado', '2025-11-05'],
  ['42442608', 'SST', 100, 16, 2, 'aprobado', '2026-01-08'],
  ['42442608', 'ALT', 100, 17, 1, 'por_vencer', '2025-12-09'],
  ['42442608', 'EPP', 100, 14, 2, 'aprobado', '2026-06-12'],
  ['42828882', 'INC', 85, null, null, 'en_curso', null],
  ['42828882', 'RCP', 100, 14, 1, 'aprobado', '2026-06-23'],
  ['42828882', 'LOTO', 100, 14, 1, 'vencido', '2025-11-02'],
  ['42828882', 'SST', 0, null, null, 'no_iniciado', null],
  ['42828882', 'ALT', 100, 12, 1, 'desaprobado', '2026-04-05'],
  ['42828882', 'EPP', 100, 16, 1, 'aprobado', '2026-11-19'],
  ['49444066', 'INC', 100, 14, 2, 'aprobado', '2026-10-17'],
  ['49444066', 'RCP', 100, 14, 1, 'vencido', '2025-11-06'],
  ['49444066', 'LOTO', 100, 17, 1, 'aprobado', '2026-07-20'],
  ['49444066', 'SST', 100, 19, 1, 'aprobado', '2026-04-13'],
  ['49444066', 'ALT', 100, 15, 1, 'aprobado', '2026-03-25'],
  ['49444066', 'EPP', 100, 16, 1, 'aprobado', '2026-02-11'],
  ['42496987', 'INC', 100, 15, 2, 'por_vencer', '2025-12-19'],
  ['42496987', 'RCP', 100, 11, 2, 'desaprobado', '2026-09-01'],
  ['42496987', 'LOTO', 100, 14, 1, 'aprobado', '2026-10-19'],
  ['42496987', 'SST', 55, null, null, 'en_curso', null],
  ['42496987', 'ALT', 100, 14, 2, 'aprobado', '2026-03-18'],
  ['42496987', 'EPP', 100, 14, 2, 'aprobado', '2026-06-25'],
  ['45392423', 'INC', 100, 17, 1, 'aprobado', '2026-02-19'],
  ['45392423', 'RCP', 70, null, null, 'en_curso', null],
  ['45392423', 'LOTO', 25, null, null, 'en_curso', null],
  ['45392423', 'SST', 100, 16, 1, 'aprobado', '2026-02-01'],
  ['45392423', 'ALT', 100, 14, 1, 'vencido', '2025-12-02'],
  ['45392423', 'EPP', 100, 14, 1, 'aprobado', '2026-10-09'],
  ['47706962', 'INC', 100, 12, 1, 'desaprobado', '2025-12-31'],
  ['47706962', 'LOTO', 100, 12, 2, 'desaprobado', '2026-11-03'],
  ['47706962', 'SST', 100, 15, 2, 'aprobado', '2026-09-21'],
  ['47706962', 'ALT', 100, 14, 1, 'vencido', '2025-11-09'],
  ['47706962', 'EPP', 100, 15, 2, 'aprobado', '2026-08-13'],
  ['49907725', 'INC', 100, 11, 1, 'desaprobado', '2026-06-23'],
  ['49907725', 'RCP', 100, 19, 1, 'aprobado', '2026-10-02'],
  ['49907725', 'LOTO', 100, 12, 1, 'desaprobado', '2026-01-22'],
  ['49907725', 'SST', 100, 10, 1, 'desaprobado', '2025-11-05'],
  ['49907725', 'ALT', 100, 16, 1, 'aprobado', '2026-09-23'],
  ['49907725', 'EPP', 0, null, null, 'no_iniciado', null],
  ['49061380', 'INC', 100, 16, 1, 'vencido', '2025-11-20'],
  ['49061380', 'LOTO', 100, 18, 1, 'aprobado', '2026-02-27'],
  ['49061380', 'SST', 100, 16, 1, 'aprobado', '2026-11-23'],
  ['49061380', 'ALT', 100, 20, 1, 'aprobado', '2026-04-21'],
  ['49061380', 'EPP', 100, 20, 1, 'aprobado', '2026-01-08'],
  ['45379418', 'INC', 100, 19, 1, 'aprobado', '2026-08-15'],
  ['45379418', 'LOTO', 100, 20, 1, 'aprobado', '2026-01-16'],
  ['45379418', 'SST', 70, null, null, 'en_curso', null],
  ['45379418', 'ALT', 100, 16, 1, 'aprobado', '2026-06-30'],
  ['45379418', 'EPP', 100, 20, 1, 'aprobado', '2026-01-17'],
  ['48475710', 'INC', 100, 18, 1, 'aprobado', '2026-10-02'],
  ['48475710', 'LOTO', 100, 13, 1, 'desaprobado', '2026-01-13'],
  ['48475710', 'SST', 40, null, null, 'en_curso', null],
  ['48475710', 'ALT', 100, 16, 1, 'aprobado', '2026-04-11'],
  ['48475710', 'EPP', 100, 16, 3, 'aprobado', '2026-07-03'],
];
