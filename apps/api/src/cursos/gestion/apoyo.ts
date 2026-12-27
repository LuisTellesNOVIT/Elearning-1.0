import { createHash } from 'node:crypto';
import type { TransaccionPrisma } from '@novit/db';
import { exigirEnAlcance, noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import type {
  LeccionRespuesta,
  PaqueteScormRespuesta,
  RecursoRespuesta,
} from './cursos-gestion.dto.js';

/**
 * Apoyo común de las escrituras de cursos (HU-A03, #67): búsqueda con alcance (RN-SEG-08, decisión
 * #21), huella del contenido (RN-CUR-05) y armado de las respuestas.
 */

export interface CursoEnEdicion {
  id: string;
  empresa_id: string | null;
  estado: 'borrador' | 'anunciado' | 'publicado' | 'archivado';
  version: number;
  publicado_en: Date | null;
  titulo: string;
  codigo: string;
}

/**
 * RN-SEG-08 y decisión #21: el curso existe, no está eliminado y el usuario lo puede editar. Un
 * curso de otra empresa no se ve (404, decisión #9); uno del catálogo general se ve pero solo lo
 * edita el superadmin (403).
 */
export async function cursoParaEditar(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  id: string,
): Promise<CursoEnEdicion> {
  const c = await tx.curso.findFirst({
    where: { id, eliminado_en: null },
    include: { empresa: { select: { aseguradora_id: true } } },
  });
  if (c === null) throw noEncontrado();
  if (c.empresa_id === null) {
    if (alcance.alcance !== 'todo') throw sinPermiso();
  } else {
    exigirEnAlcance(alcance, {
      empresa_id: c.empresa_id,
      aseguradora_id: c.empresa?.aseguradora_id ?? null,
    });
  }
  return {
    id: c.id,
    empresa_id: c.empresa_id,
    estado: c.estado,
    version: c.version,
    publicado_en: c.publicado_en,
    titulo: c.titulo,
    codigo: c.codigo,
  };
}

/** ¿El curso ya se publicó alguna vez? Entonces sus cambios de contenido crean versión (RN-CUR-05). */
export const yaPublicado = (c: Pick<CursoEnEdicion, 'publicado_en'>): boolean =>
  c.publicado_en !== null;

/** Módulo con su curso editable. */
export async function moduloParaEditar(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  id: string,
): Promise<{ id: string; orden: number; curso: CursoEnEdicion }> {
  const m = await tx.modulo.findFirst({
    where: { id },
    select: { id: true, orden: true, curso_id: true },
  });
  if (m === null) throw noEncontrado();
  return { id: m.id, orden: m.orden, curso: await cursoParaEditar(tx, alcance, m.curso_id) };
}

export interface RecursoEnEdicion {
  id: string;
  empresa_id: string | null;
  tipo: string;
  s3_key: string;
  nombre: string;
  mime: string;
  bytes: bigint;
}

/** Recurso (archivo) editable: del catálogo general solo para el superadmin. */
export async function recursoParaEditar(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  id: string,
): Promise<RecursoEnEdicion> {
  const r = await tx.recurso.findFirst({
    where: { id },
    include: { empresa: { select: { aseguradora_id: true } } },
  });
  if (r === null) throw noEncontrado();
  if (r.empresa_id === null) {
    if (alcance.alcance !== 'todo') throw sinPermiso();
  } else {
    exigirEnAlcance(alcance, {
      empresa_id: r.empresa_id,
      aseguradora_id: r.empresa?.aseguradora_id ?? null,
    });
  }
  return {
    id: r.id,
    empresa_id: r.empresa_id,
    tipo: r.tipo,
    s3_key: r.s3_key,
    nombre: r.nombre,
    mime: r.mime,
    bytes: r.bytes,
  };
}

/** Contenido principal que define la huella de una lección (RN-CUR-05, RN-CUR-09). */
export interface ContenidoPrincipal {
  tipo: string;
  recurso_id: string | null;
  contenido_texto: string | null;
  url: string | null;
}

/** RN-CUR-05 · SHA-256 del contenido principal. El título, la duración y los materiales no cuentan. */
export function huellaContenido(c: ContenidoPrincipal): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        tipo: c.tipo,
        recurso_id: c.recurso_id,
        contenido_texto: c.contenido_texto,
        url: c.url,
      }),
    )
    .digest('hex');
}

export function mismoContenido(a: ContenidoPrincipal, b: ContenidoPrincipal): boolean {
  return (
    a.tipo === b.tipo &&
    a.recurso_id === b.recurso_id &&
    a.contenido_texto === b.contenido_texto &&
    a.url === b.url
  );
}

/** Prefijo de `curso.portada_url` cuando la portada está en el almacenamiento privado. */
export const PREFIJO_PORTADA_ARCHIVO = 'archivo:';

/** Clave del almacenamiento de la portada, o `null` si es una ruta pública (p. ej. la semilla). */
export function claveDePortada(portadaUrl: string): string | null {
  return portadaUrl.startsWith(PREFIJO_PORTADA_ARCHIVO)
    ? portadaUrl.slice(PREFIJO_PORTADA_ARCHIVO.length)
    : null;
}

// ── Respuestas ──────────────────────────────────────────────────────────────

type FilaPaquete = {
  id: string;
  estado: 'procesando' | 'listo' | 'error';
  version_scorm: 'v1_2' | 'v2004';
  punto_entrada: string;
  error: string | null;
};

export function respuestaPaquete(
  p: FilaPaquete,
  urlVistaPrevia: string | null,
): PaqueteScormRespuesta {
  const listo = p.estado === 'listo';
  return {
    id: p.id,
    estado: p.estado,
    version_scorm: listo ? (p.version_scorm === 'v1_2' ? '1.2' : '2004') : null,
    punto_entrada: listo ? p.punto_entrada : null,
    error: p.error,
    url_vista_previa: listo ? urlVistaPrevia : null,
  };
}

export type FilaRecurso = {
  id: string;
  empresa_id: string | null;
  tipo: string;
  nombre: string;
  mime: string;
  bytes: bigint;
  paquetes?: FilaPaquete[];
  subtitulos?: { id: string; idioma: 'es' | 'qu'; transcripcion: string | null }[];
};

export function respuestaRecurso(
  r: FilaRecurso,
  vistaPrevia: (p: FilaPaquete) => string | null = () => null,
): RecursoRespuesta {
  return {
    id: r.id,
    empresa_id: r.empresa_id,
    tipo: r.tipo,
    nombre: r.nombre,
    mime: r.mime,
    bytes: Number(r.bytes),
    paquetes_scorm: (r.paquetes ?? []).map((p) => respuestaPaquete(p, vistaPrevia(p))),
    subtitulos: (r.subtitulos ?? []).map((s) => ({
      id: s.id,
      idioma: s.idioma,
      tiene_transcripcion: s.transcripcion !== null && s.transcripcion !== '',
    })),
  };
}

export const INCLUIR_RECURSO = {
  paquetes: { orderBy: { creado_en: 'desc' as const } },
  subtitulos: { orderBy: { idioma: 'asc' as const } },
} as const;

export const INCLUIR_LECCION = {
  recurso: { include: INCLUIR_RECURSO },
  materiales: {
    orderBy: { orden: 'asc' as const },
    include: { recurso: { include: INCLUIR_RECURSO } },
  },
} as const;

export type FilaLeccion = {
  id: string;
  modulo_id: string;
  titulo: string;
  tipo: string;
  duracion_min: number;
  orden: number;
  contenido_texto: string | null;
  url: string | null;
  permite_offline: boolean;
  hash_contenido: string;
  recurso: FilaRecurso | null;
  materiales: { id: string; orden: number; nombre: string; recurso: FilaRecurso }[];
};

export function respuestaLeccion(
  l: FilaLeccion,
  vistaPrevia: (p: FilaPaquete) => string | null = () => null,
): LeccionRespuesta {
  return {
    id: l.id,
    modulo_id: l.modulo_id,
    titulo: l.titulo,
    tipo: l.tipo,
    duracion_min: l.duracion_min,
    orden: l.orden,
    recurso: l.recurso === null ? null : respuestaRecurso(l.recurso, vistaPrevia),
    contenido_texto: l.contenido_texto,
    url: l.url,
    permite_offline: l.permite_offline,
    hash_contenido: l.hash_contenido,
    materiales: l.materiales.map((m) => ({
      id: m.id,
      orden: m.orden,
      nombre: m.nombre,
      recurso: respuestaRecurso(m.recurso, vistaPrevia),
    })),
  };
}
