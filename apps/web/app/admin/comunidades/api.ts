/**
 * Cliente de «Comunidades» del admin (T-50 #361, P-166 #351 punto 11; HU-T09 #87; 07 §11). Usa los
 * endpoints que ya existen: GET · POST · PATCH · DELETE /comunidades, GET · POST · DELETE
 * /comunidades/{id}/miembros y /moderadores, el feed de anuncios para el % de lectura (RN-COM-06) y
 * GET · PATCH /reportes-contenido para la cola de moderación (RN-COM-07). La API aplica la RLS por
 * empresa: una comunidad de otra empresa responde 404 (decisión #9).
 */
import type { Comunidad, ContenidoReportado, Feed, Publicacion } from '../../../lib/comunidades';
import { enviarJson, ErrorApi, pedir, type Referencia } from '../usuarios/api';

export { ErrorApi };
export type { Comunidad, ContenidoReportado, Publicacion };

export type TipoComunidad = Comunidad['tipo'];
export type EstadoComunidad = Comunidad['estado'];

export interface Miembro {
  usuario_id: string;
  nombre: string;
  sede: string | null;
  rol: 'miembro' | 'moderador';
}

export interface NuevaComunidad {
  nombre: string;
  descripcion: string | null;
  tipo: TipoComunidad;
  sede_id?: string;
  curso_id?: string;
  abierta?: boolean;
}

export interface CambiosComunidad {
  nombre?: string;
  descripcion?: string | null;
  abierta?: boolean;
}

/** Persona que se puede agregar a una comunidad cerrada de tema (GET /usuarios). */
export interface Candidato {
  id: string;
  nombres: string;
  apellido_paterno: string;
  nro_documento: string;
  estado: string;
  sede: Referencia | null;
}

export interface CursoPublicado {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
}

const id = (valor: string) => encodeURIComponent(valor);

export const ETIQUETA_TIPO: Readonly<Record<TipoComunidad, string>> = {
  tema: 'Tema',
  sede: 'Sede',
  curso: 'Curso',
};

/** «Tema · abierta», «Sede · Planta Lima», «Curso · Trabajos en altura». */
export function detalleTipo(c: Pick<Comunidad, 'tipo' | 'abierta' | 'sede' | 'curso'>): string {
  if (c.tipo === 'sede') return `Sede · ${c.sede?.nombre ?? '—'}`;
  if (c.tipo === 'curso') return `Curso · ${c.curso?.titulo ?? '—'}`;
  return c.abierta ? 'Tema · abierta' : 'Tema · cerrada';
}

/** Solo en las cerradas de tema el admin elige a los miembros; las demás se arman solas (#44). */
export const eligeMiembros = (c: Pick<Comunidad, 'tipo' | 'abierta'>): boolean =>
  c.tipo === 'tema' && !c.abierta;

// ── Comunidades (comunidad.gestionar) ───────────────────────────────────────

export const listarComunidades = (estado: EstadoComunidad) =>
  pedir<{ datos: Comunidad[] }>(`/comunidades?estado=${estado}`);

export const crearComunidad = (cuerpo: NuevaComunidad) =>
  pedir<Comunidad>('/comunidades', enviarJson('POST', cuerpo));

export const editarComunidad = (comunidad: string, cuerpo: CambiosComunidad) =>
  pedir<Comunidad>(`/comunidades/${id(comunidad)}`, enviarJson('PATCH', cuerpo));

/** Reactivar: PATCH con estado = activa (decisión #112). */
export const reactivarComunidad = (comunidad: string) =>
  pedir<Comunidad>(`/comunidades/${id(comunidad)}`, enviarJson('PATCH', { estado: 'activa' }));

/** Archivar: DELETE /comunidades/{id} (decisión #112). */
export const archivarComunidad = (comunidad: string) =>
  pedir<Comunidad>(`/comunidades/${id(comunidad)}`, { method: 'DELETE' });

/**
 * La comunidad y sus anuncios con el % de lectura (RN-COM-06): el feed con tipo = anuncio. El admin
 * lo lee también en una archivada, que queda solo de lectura (decisión #112).
 */
export const anunciosDe = (comunidad: string, porPagina = 50) =>
  pedir<Feed>(`/comunidades/${id(comunidad)}/publicaciones?tipo=anuncio&por_pagina=${porPagina}`);

export const miembrosDe = (comunidad: string) =>
  pedir<{ datos: Miembro[] }>(`/comunidades/${id(comunidad)}/miembros`);

export const agregarMiembro = (comunidad: string, usuario_id: string) =>
  pedir<{ datos: Miembro[] }>(
    `/comunidades/${id(comunidad)}/miembros`,
    enviarJson('POST', { usuario_id }),
  );

export const quitarMiembro = (comunidad: string, usuario: string) =>
  pedir<undefined>(`/comunidades/${id(comunidad)}/miembros/${id(usuario)}`, { method: 'DELETE' });

export const nombrarModerador = (comunidad: string, usuario_id: string) =>
  pedir<{ datos: Miembro[] }>(
    `/comunidades/${id(comunidad)}/moderadores`,
    enviarJson('POST', { usuario_id }),
  );

export const quitarModerador = (comunidad: string, usuario: string) =>
  pedir<undefined>(`/comunidades/${id(comunidad)}/moderadores/${id(usuario)}`, {
    method: 'DELETE',
  });

/** Usuarios de la empresa que coinciden con la búsqueda (nombre, documento o correo). */
export async function buscarCandidatos(q: string): Promise<Candidato[]> {
  const p = new URLSearchParams({ q: q.trim(), por_pagina: '20' });
  const r = await pedir<{ datos: Candidato[] }>(`/usuarios?${p.toString()}`);
  return r.datos;
}

export const sedesDeLaEmpresa = () => pedir<(Referencia & { activa: boolean })[]>('/sedes');

/** Cursos publicados que el admin ve: los de su empresa y los del catálogo general. */
export const cursosPublicados = () => pedir<CursoPublicado[]>('/gestion/cursos?estado=publicado');

// ── Moderación (comunidad.moderar: AE su empresa, SU las comunidades de sus sedes) ──

export const contenidoReportado = () =>
  pedir<{ datos: ContenidoReportado[] }>('/reportes-contenido');

export const resolverReportes = (c: ContenidoReportado, estado: 'revisado' | 'descartado') =>
  pedir<{ resueltos: number; estado_contenido: string }>(
    '/reportes-contenido',
    enviarJson('PATCH', {
      ...(c.tipo === 'publicacion' ? { publicacion_id: c.id } : { comentario_id: c.id }),
      estado,
    }),
  );

/** % de lectura del anuncio con confirmación más reciente (RN-COM-06), o null si no hay. */
export function ultimoAnuncio(
  anuncios: readonly Publicacion[],
): { porcentaje: number; lecturas: number; miembros: number } | null {
  const a = anuncios.find((p) => p.anuncio?.requiere_confirmacion);
  if (!a?.anuncio || a.anuncio.porcentaje_lectura === null) return null;
  return {
    porcentaje: a.anuncio.porcentaje_lectura,
    lecturas: a.anuncio.lecturas,
    miembros: a.anuncio.miembros,
  };
}
