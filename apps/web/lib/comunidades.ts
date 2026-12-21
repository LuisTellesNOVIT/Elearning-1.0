/**
 * Cliente de Comunidades (HU-T09, #87; 07 §11; RN-COM-01 a RN-COM-10). El trabajador ve las
 * comunidades de su empresa de las que es miembro o que modera; la API aplica la RLS por empresa.
 */
import type { MotivoReporte, TipoPublicacion } from '@novit/reglas';
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface Comunidad {
  id: string;
  nombre: string;
  descripcion: string | null;
  tipo: 'sede' | 'curso' | 'tema';
  sede: { id: string; nombre: string } | null;
  curso: { id: string; titulo: string } | null;
  abierta: boolean;
  estado: 'activa' | 'archivada';
  archivada_en: string | null;
  miembros: number;
  sin_responder: number;
  soy_miembro: boolean;
  modero: boolean;
  /** «Moderan: …» (P-178 #433, T-84 #439): nombres de los moderadores nombrados. */
  moderadores: string[];
  tipos_permitidos: TipoPublicacion[];
}

export interface Autor {
  id: string;
  nombre: string;
  iniciales: string;
  distintivo: 'Admin' | 'Supervisor' | 'Moderador' | null;
  /** Foto de perfil con URL firmada (P-185 #464); null sin foto. */
  foto_url?: string | null;
}

export interface Comentario {
  id: string;
  padre_id: string | null;
  autor: Autor;
  texto: string;
  estado: 'publicada' | 'oculta';
  creado_en: string;
  es_mejor_respuesta: boolean;
  propio: boolean;
  puede_eliminar: boolean;
  puede_reportar: boolean;
  reportado: boolean;
  puede_marcar_mejor: boolean;
  respuestas: Comentario[];
}

export interface Publicacion {
  id: string;
  comunidad_id: string;
  tipo: TipoPublicacion;
  autor: Autor;
  texto: string;
  estado: 'publicada' | 'oculta';
  creado_en: string;
  imagen_url: string | null;
  curso: { id: string; titulo: string } | null;
  resuelta: boolean;
  mejor_respuesta_id: string | null;
  utiles: number;
  marque_util: boolean;
  total_comentarios: number;
  comentarios: Comentario[];
  encuesta: {
    opciones: { texto: string; votos: number; porcentaje: number }[];
    total_votos: number;
    mi_voto: number | null;
    cierra_en: string;
    cerrada: boolean;
  } | null;
  evento: {
    fecha: string;
    lugar: string | null;
    cupos: number | null;
    inscritos: number;
    asistire: boolean;
    pasado: boolean;
  } | null;
  anuncio: {
    requiere_confirmacion: boolean;
    leido: boolean;
    lecturas: number;
    miembros: number;
    porcentaje_lectura: number | null;
  } | null;
  propia: boolean;
  puede_eliminar: boolean;
  puede_reportar: boolean;
  reportada: boolean;
}

export interface Feed {
  comunidad: Comunidad;
  datos: Publicacion[];
  total: number;
  page: number;
  por_pagina: number;
  conteos: Record<'todo' | TipoPublicacion | 'sin_responder', number>;
}

export interface PosicionRanking {
  posicion: number;
  nombre: string;
  sede: string | null;
  puntos: number;
  soy_yo: boolean;
  /** Foto de perfil con URL firmada (P-185 #464); null sin foto. */
  foto_url?: string | null;
}

export interface ContenidoReportado {
  tipo: 'publicacion' | 'comentario';
  id: string;
  publicacion_id: string;
  comunidad_id: string;
  comunidad: string;
  autor: Autor;
  texto: string;
  estado: 'publicada' | 'oculta' | 'eliminada';
  reportes_abiertos: number;
  motivos: MotivoReporte[];
  ultimo_reporte_en: string;
  propio: boolean;
}

export interface NuevaPublicacion {
  tipo: TipoPublicacion;
  texto: string;
  imagen_key?: string;
  opciones?: string[];
  cierre_dias?: number;
  evento_fecha?: string;
  evento_lugar?: string;
  evento_cupos?: number | null;
  /** «📘 Curso relacionado» (T-75 #420): uno de los cursos del trabajador. */
  curso_id?: string;
}

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

async function pedir<T>(ruta: string, metodo = 'GET', cuerpo?: unknown): Promise<Respuesta<T>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi<T>(ruta, { metodo, token: sesion.token, cuerpo });
}

const id = (valor: string) => encodeURIComponent(valor);

/** Rutas que pide la pantalla de Comunidades al abrir; las pide también la precarga (T-86 #445). */
export const RUTA_COMUNIDADES = '/comunidades';
export const RUTA_RANKING = '/comunidades/ranking';

export const misComunidades = () => pedir<{ datos: Comunidad[] }>(RUTA_COMUNIDADES);

/**
 * Comunidad del curso (T-74 #419): la de tipo curso con `curso_id` de ese curso, entre las que ve el
 * usuario (la API ya filtra por empresa y membresía, RN-COM-09). Sin ninguna, null.
 */
export function comunidadDelCurso(lista: readonly Comunidad[], cursoId: string): Comunidad | null {
  return (
    lista.find((c) => c.tipo === 'curso' && c.estado === 'activa' && c.curso?.id === cursoId) ??
    null
  );
}

/** Enlace que abre Comunidades en esa comunidad (`?comunidad=`, el mismo de la campana). */
export const enlaceComunidad = (comunidadId: string, publicacionId?: string) =>
  `/comunidades?comunidad=${encodeURIComponent(comunidadId)}${
    publicacionId === undefined ? '' : `&publicacion=${encodeURIComponent(publicacionId)}`
  }`;

export const ranking = () => pedir<{ datos: PosicionRanking[] }>(RUTA_RANKING);

export interface FiltroPublicaciones {
  tipo?: TipoPublicacion;
  sin_responder?: boolean;
  curso_id?: string;
  autor?: 'yo';
  por_pagina?: number;
}

export function publicaciones(
  comunidad: string,
  filtro: FiltroPublicaciones,
): Promise<Respuesta<Feed>> {
  return pedir<Feed>(rutaPublicaciones(comunidad, filtro));
}

/** Ruta de la API de las publicaciones de una comunidad (la usa también la precarga, T-86 #445). */
export function rutaPublicaciones(comunidad: string, filtro: FiltroPublicaciones): string {
  // Inicio (T-73 #418) pide pocas por comunidad; la pantalla de Comunidades, 50.
  const consulta = new URLSearchParams({ por_pagina: String(filtro.por_pagina ?? 50) });
  if (filtro.tipo) consulta.set('tipo', filtro.tipo);
  if (filtro.sin_responder) consulta.set('sin_responder', 'true');
  if (filtro.curso_id) consulta.set('curso_id', filtro.curso_id);
  if (filtro.autor) consulta.set('autor', filtro.autor);
  return `/comunidades/${id(comunidad)}/publicaciones?${consulta.toString()}`;
}

export interface PreguntaHistorial {
  publicacion: Publicacion;
  comunidad: { id: string; nombre: string };
}

/** Preguntas que muestra el historial como máximo; la API trae hasta 50 por comunidad. */
export const HISTORIAL_MAXIMO = 50;

/**
 * «📋 Historial» del reproductor (P-178 #433, T-84 #439): mis preguntas sobre el curso en todas mis
 * comunidades, la más reciente primero. La comunidad del curso trae todas las mías; las demás, las
 * que llevan ese curso relacionado (T-75). Falla si falla alguna: no muestra un historial incompleto.
 */
export async function misPreguntasDelCurso(
  cursoId: string,
): Promise<Respuesta<{ preguntas: PreguntaHistorial[]; total: number }>> {
  const lista = await misComunidades();
  if (!lista.ok) return lista;
  const feeds = await Promise.all(
    lista.datos.datos.map((c) =>
      publicaciones(c.id, {
        tipo: 'pregunta',
        curso_id: cursoId,
        autor: 'yo',
        por_pagina: HISTORIAL_MAXIMO,
      }),
    ),
  );
  const preguntas: PreguntaHistorial[] = [];
  let total = 0;
  for (const f of feeds) {
    if (!f.ok) return f;
    total += f.datos.total;
    const { id: comunidadId, nombre } = f.datos.comunidad;
    for (const publicacion of f.datos.datos) {
      preguntas.push({ publicacion, comunidad: { id: comunidadId, nombre } });
    }
  }
  preguntas.sort((a, b) => b.publicacion.creado_en.localeCompare(a.publicacion.creado_en));
  return {
    ok: true,
    estado: 200,
    datos: { preguntas: preguntas.slice(0, HISTORIAL_MAXIMO), total },
  };
}

export interface CursoRelacionable {
  id: string;
  titulo: string;
}

/**
 * Cursos que el trabajador puede relacionar al publicar (T-75 #420; prototipo `is.comunidades`): los de
 * sus matrículas (GET /me/matriculas), una vez cada uno y por título. Sin el rol trabajador la API
 * responde 403 y el selector queda solo con «Sin curso relacionado».
 */
export async function cursosParaPublicar(): Promise<CursoRelacionable[]> {
  const r = await pedir<{ datos: { curso: CursoRelacionable }[] }>('/me/matriculas');
  return r.ok ? cursosUnicos(r.datos.datos.map((m) => m.curso)) : [];
}

export function cursosUnicos(cursos: readonly CursoRelacionable[]): CursoRelacionable[] {
  const porId = new Map<string, CursoRelacionable>();
  for (const c of cursos) if (!porId.has(c.id)) porId.set(c.id, { id: c.id, titulo: c.titulo });
  return [...porId.values()].sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
}

export const publicar = (comunidad: string, cuerpo: NuevaPublicacion) =>
  pedir<Publicacion>(`/comunidades/${id(comunidad)}/publicaciones`, 'POST', cuerpo);

export const comentar = (publicacion: string, texto: string, padre_id?: string) =>
  pedir<Publicacion>(`/publicaciones/${id(publicacion)}/comentarios`, 'POST', {
    texto,
    ...(padre_id ? { padre_id } : {}),
  });

export const marcarUtil = (publicacion: string, marcar: boolean) =>
  pedir<{ ok: boolean }>(`/publicaciones/${id(publicacion)}/reaccion`, marcar ? 'POST' : 'DELETE');

export const votar = (publicacion: string, opcion: number) =>
  pedir<{ ok: boolean }>(`/publicaciones/${id(publicacion)}/voto`, 'POST', { opcion });

export const asistir = (publicacion: string, asistire: boolean) =>
  pedir<{ ok: boolean }>(
    `/publicaciones/${id(publicacion)}/asistencia`,
    asistire ? 'POST' : 'DELETE',
  );

export const confirmarLectura = (publicacion: string) =>
  pedir<{ ok: boolean }>(`/publicaciones/${id(publicacion)}/lectura`, 'POST');

export const mejorRespuesta = (publicacion: string, comentario_id: string) =>
  pedir<Publicacion>(`/publicaciones/${id(publicacion)}/mejor-respuesta`, 'POST', {
    comentario_id,
  });

export const eliminarPublicacion = (publicacion: string) =>
  pedir<null>(`/publicaciones/${id(publicacion)}`, 'DELETE');

export const eliminarComentario = (comentario: string) =>
  pedir<null>(`/comentarios/${id(comentario)}`, 'DELETE');

export const reportar = (
  objetivo: { publicacion_id: string } | { comentario_id: string },
  motivo: MotivoReporte,
) => pedir<{ id: string }>('/reportes-contenido', 'POST', { ...objetivo, motivo });

export const reportesAbiertos = () => pedir<{ datos: ContenidoReportado[] }>('/reportes-contenido');

export const resolverReportes = (
  objetivo: { publicacion_id: string } | { comentario_id: string },
  estado: 'revisado' | 'descartado',
) =>
  pedir<{ resueltos: number; estado_contenido: string }>('/reportes-contenido', 'PATCH', {
    ...objetivo,
    estado,
  });

/** POST /comunidades/{id}/imagenes (RN-COM-01): multipart con el campo «archivo». */
export async function subirImagen(
  comunidad: string,
  archivo: File,
): Promise<Respuesta<{ imagen_key: string; imagen_url: string }>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  const datos = new FormData();
  datos.set('archivo', archivo);
  try {
    const r = await fetch(`/v1/comunidades/${id(comunidad)}/imagenes`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Authorization: `Bearer ${sesion.token}` },
      body: datos,
    });
    const json = (await r.json().catch(() => null)) as unknown;
    if (r.ok)
      return {
        ok: true,
        estado: r.status,
        datos: json as { imagen_key: string; imagen_url: string },
      };
    const error = (json as { error?: { codigo: string; mensaje: string } } | null)?.error;
    return {
      ok: false,
      estado: r.status,
      error: error ?? {
        codigo: 'ERROR_RED',
        mensaje: 'No pudimos subir la imagen. Intenta de nuevo.',
      },
    };
  } catch {
    return {
      ok: false,
      estado: 0,
      error: { codigo: 'ERROR_RED', mensaje: 'No pudimos subir la imagen. Intenta de nuevo.' },
    };
  }
}

/** «12 de diciembre, 09:00», en hora de Lima. */
export function fechaEvento(fechaHora: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(fechaHora));
}

/** Fecha y hora local del campo datetime-local (hora de Lima, UTC−5) a ISO con zona. */
export function isoDesdeLima(valor: string): string {
  return new Date(`${valor}:00-05:00`).toISOString();
}
