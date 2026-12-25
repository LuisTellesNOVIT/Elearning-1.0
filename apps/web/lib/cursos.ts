/**
 * Cliente de la API de cursos y matrícula del trabajador (HU-T03, #63): catálogo (GET /cursos),
 * detalle (GET /cursos/{id}), Mis cursos (GET /me/matriculas) y autoinscripción (POST /me/matriculas).
 * HU-T04 (#64): reseñas del curso (GET /cursos/{id}/resenas y PUT /cursos/{id}/resena).
 */
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface Categoria {
  id: string;
  nombre: string;
}

/** Estados visibles de RN-CER-07 (decisión #29). */
export type CodigoEstadoVisible =
  'aprobado' | 'por_vencer' | 'vencido' | 'desaprobado' | 'en_curso' | 'no_iniciado';

export interface MatriculaResumen {
  id: string;
  origen: string;
  estado: string;
  estado_visible: { codigo: CodigoEstadoVisible; etiqueta: string };
  avance_pct: number;
  nota_final: number | null;
  nota_minima: number;
  obligatorio: boolean;
  fecha_limite: string | null;
  puede_rendir_desde: string | null;
}

export interface MiMatricula extends MatriculaResumen {
  /** Certificado más reciente del curso (P-96 #194; HU-T08 #70). */
  certificado?: { id: string; estado: string; vence_en: string } | null;
  /** Prerrequisito de una ruta sin aprobar (RN-RUT-04, P-109 #208; HU-A07 #80). */
  bloqueo: { bloqueado: boolean; mensaje: string | null };
  curso: {
    id: string;
    codigo: string;
    titulo: string;
    portada_url: string;
    duracion_min: number;
    estado: string;
    categoria: Categoria;
    /** HU-T13 (#86): lecciones del curso y las que se pueden descargar (RN-PRO-07, P-118). */
    lecciones_total: number;
    lecciones_descargables: number;
  };
}

export interface CursoCatalogo {
  id: string;
  codigo: string;
  titulo: string;
  descripcion: string;
  portada_url: string;
  duracion_min: number;
  nivel: string;
  obligatorio: boolean;
  alto_riesgo: boolean;
  estado: string;
  propio: boolean;
  categoria: Categoria;
  mi_matricula: MatriculaResumen | null;
  puede_inscribirse: boolean;
  bloqueo: { bloqueado: boolean; mensaje: string | null };
}

export type ProgresoLeccion = 'pendiente' | 'en_curso' | 'completada';

export interface MiResena {
  estrellas: number;
  comentario: string | null;
  estado: 'publicada' | 'oculta';
  actualizado_en: string;
}

export interface CursoDetalle extends CursoCatalogo {
  modulos: {
    id: string;
    titulo: string;
    orden: number;
    lecciones: {
      id: string;
      titulo: string;
      tipo: string;
      orden: number;
      duracion_min: number;
      /** RN-PRO-07 (HU-T13 #86). */
      permite_offline: boolean;
      mi_progreso: ProgresoLeccion | null;
    }[];
  }[];
  continuar_leccion_id: string | null;
  puede_resenar: boolean;
  /** «Volver a empezar (solo pruebas)» (RN-PRO-11); una copia descargada antes no lo trae. */
  puede_reiniciar?: boolean;
  mi_resena: MiResena | null;
  /**
   * Ficha del curso (T-80 #435, RN-CUR-11): sin dato, null o [] y no se muestra. Opcionales: una
   * copia descargada antes de T-80 no los trae (HU-T13).
   */
  instructor?: { nombre: string; cargo: string | null } | null;
  aprendizajes?: string[];
  habilidades?: string[];
  video_presentacion?: { url: string; duracion_seg: number | null } | null;
}

export interface Resena {
  id: string;
  estrellas: number;
  comentario: string | null;
  autor: { nombre: string; cargo: string | null };
  propia: boolean;
  creado_en: string;
  actualizado_en: string;
}

export interface ListaResenas {
  datos: Resena[];
  total: number;
  page: number;
  por_pagina: number;
  promedio: number | null;
  distribucion: { estrellas: number; cantidad: number }[];
}

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

async function conToken<T>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown } = {},
): Promise<Respuesta<T>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi<T>(ruta, { metodo: 'GET', ...opciones, token: sesion.token });
}

export function catalogo(filtro: { q?: string; categoria_id?: string } = {}) {
  const query = new URLSearchParams();
  if (filtro.q?.trim()) query.set('q', filtro.q.trim());
  if (filtro.categoria_id) query.set('categoria_id', filtro.categoria_id);
  const texto = query.toString();
  return conToken<{
    datos: CursoCatalogo[];
    total: number;
    categorias: Categoria[];
    /** RN-RUT-05 (T-85 #440): id de los cursos de `datos` de las rutas de mi puesto, en su orden. */
    recomendados?: string[];
  }>(`/cursos${texto ? `?${texto}` : ''}`);
}

/** Largo máximo de la búsqueda `q` de GET /cursos (07 §4). */
export const MAXIMO_BUSQUEDA = 80;

/** Catálogo con la búsqueda de la cabecera (T-85 #440). */
export const rutaCatalogo = (q: string) => `/catalogo?${new URLSearchParams({ q }).toString()}`;

/** Ruta de GET /cursos/{id} (también la usa la precarga de las páginas del curso, #400). */
export const rutaCurso = (id: string) => `/cursos/${encodeURIComponent(id)}`;

/** Ruta de GET /cursos/{id}/resenas (también la usa la precarga de la página, #400). */
export const rutaResenas = (id: string, page = 1) =>
  `${rutaCurso(id)}/resenas?page=${page}&por_pagina=10`;

export const detalleCurso = (id: string) => conToken<CursoDetalle>(rutaCurso(id));

export const resenasCurso = (id: string, page = 1) => conToken<ListaResenas>(rutaResenas(id, page));

export const guardarResena = (id: string, datos: { estrellas: number; comentario: string }) =>
  conToken<MiResena & { id: string; creada: boolean }>(`/cursos/${encodeURIComponent(id)}/resena`, {
    metodo: 'PUT',
    cuerpo: datos,
  });

/** Página de la lección (reproductor de HU-T05, #65). */
export const rutaLeccion = (cursoId: string, leccionId: string) =>
  `/cursos/${encodeURIComponent(cursoId)}/lecciones/${encodeURIComponent(leccionId)}`;

/** Promedio con un decimal, como en es-PE: «4.5». */
export const promedioTexto = (promedio: number) =>
  new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
    promedio,
  );

export const misMatriculas = () =>
  conToken<{ datos: MiMatricula[]; total: number }>('/me/matriculas');

export const inscribirme = (cursoId: string) =>
  conToken<MiMatricula>('/me/matriculas', { metodo: 'POST', cuerpo: { curso_id: cursoId } });

/** RN-PRO-11 (T-151 #586): no existe en producción. */
export const reiniciarCurso = (cursoId: string, conservarAvance = false) =>
  conToken<{ id: string }>('/me/matriculas/reinicio', {
    metodo: 'POST',
    cuerpo: { curso_id: cursoId, ...(conservarAvance ? { conservar_avance: true } : {}) },
  });

/** «2 h 30 min», «45 min». */
export function duracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Fecha sin hora (AAAA-MM-DD) como «31/01/2027». */
export function fechaCorta(fecha: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(fecha.length === 10 ? `${fecha}T00:00:00Z` : fecha));
}

/** Fecha y hora de Lima como «31/01/2027». */
export function fechaLima(fechaHora: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Lima',
  }).format(new Date(fechaHora));
}

/**
 * Etiqueta de la tarjeta de Mis cursos (P-96 #194, punto 5): «Por vencer · vence el dd/mm/aaaa» si
 * el estado sale de un certificado por vencer; si no, la del estado visible.
 */
export function etiquetaTarjeta(m: Pick<MiMatricula, 'estado_visible' | 'certificado'>): string {
  if (m.estado_visible.codigo === 'por_vencer' && m.certificado) {
    return `Por vencer · vence el ${fechaCorta(m.certificado.vence_en)}`;
  }
  return m.estado_visible.etiqueta;
}

/** Tono de la etiqueta de cada estado visible. */
export function tonoEstado(
  codigo: CodigoEstadoVisible,
): 'info' | 'exito' | 'advertencia' | 'error' | 'neutro' {
  switch (codigo) {
    case 'aprobado':
      return 'exito';
    case 'por_vencer':
      return 'advertencia';
    case 'vencido':
    case 'desaprobado':
      return 'error';
    case 'en_curso':
      return 'info';
    case 'no_iniciado':
      return 'neutro';
  }
}

/** Texto del enlace de acción de un curso con matrícula. */
export function accionMatricula(
  m: Pick<MatriculaResumen, 'estado_visible'> & { estado?: string },
): string {
  // P-96 (#194; RN-CER-07): la tarjeta de la recertificación lleva la etiqueta del certificado
  // («Por vencer» o «Vencido»), y el avance y «Continuar» de su matrícula abierta.
  const abierta = ['no_iniciado', 'en_curso', 'completado', 'desaprobado'];
  if (
    (m.estado_visible.codigo === 'por_vencer' || m.estado_visible.codigo === 'vencido') &&
    m.estado !== undefined &&
    abierta.includes(m.estado)
  ) {
    return 'Continuar';
  }
  switch (m.estado_visible.codigo) {
    case 'no_iniciado':
      return 'Iniciar';
    case 'en_curso':
    case 'desaprobado':
      return 'Continuar';
    default:
      return 'Ver curso';
  }
}
