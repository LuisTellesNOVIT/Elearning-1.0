/**
 * Cliente de la API para la administración de cursos (HU-A03, #67). Usa el mismo `pedir` de la
 * administración de usuarios: `/v1` en el mismo dominio con el token de la sesión.
 */
import {
  MAXIMO_MB,
  MENSAJES_FORMATO,
  MENSAJES_PORTADA,
  mensajeArchivoGrande,
  MIMES,
  type TipoSubida,
} from '@novit/reglas';
import { enviarJson, ErrorApi, pedir } from '../usuarios/api';

export { enviarJson, ErrorApi, pedir };

export type EstadoCurso = 'borrador' | 'anunciado' | 'publicado' | 'archivado';
export type NivelCurso = 'basico' | 'intermedio' | 'avanzado';
export type TipoLeccion = 'video' | 'pdf' | 'presentacion' | 'texto' | 'enlace' | 'scorm';

export interface Categoria {
  id: string;
  nombre: string;
}

export interface PaqueteScorm {
  id: string;
  estado: 'procesando' | 'listo' | 'error';
  version_scorm: '1.2' | '2004' | null;
  punto_entrada: string | null;
  error: string | null;
  url_vista_previa: string | null;
}

export interface Recurso {
  id: string;
  empresa_id: string | null;
  tipo: string;
  nombre: string;
  mime: string;
  bytes: number;
  paquetes_scorm: PaqueteScorm[];
  subtitulos: { id: string; idioma: 'es' | 'qu'; tiene_transcripcion: boolean }[];
}

export interface Material {
  id: string;
  orden: number;
  nombre: string;
  recurso: Recurso;
}

export interface Leccion {
  id: string;
  modulo_id: string;
  titulo: string;
  tipo: TipoLeccion | 'sesion_vivo';
  duracion_min: number;
  orden: number;
  recurso: Recurso | null;
  contenido_texto: string | null;
  url: string | null;
  permite_offline: boolean;
  materiales: Material[];
}

export interface Modulo {
  id: string;
  curso_id: string;
  titulo: string;
  orden: number;
  lecciones: Leccion[];
}

export interface Faltante {
  campo: string;
  codigo: string;
  mensaje: string;
}

export interface CursoResumen {
  id: string;
  empresa_id: string | null;
  codigo: string;
  titulo: string;
  categoria: Categoria;
  estado: EstadoCurso;
  version: number;
  nivel: NivelCurso;
  obligatorio: boolean;
  alto_riesgo: boolean;
  duracion_min: number;
  portada: string | null;
  /** Nulo si el curso muestra solo cantidades (RN-SEG-15). */
  matriculas_activas: number | null;
  editable: boolean;
  publicado_en: string | null;
}

export interface CursoLista extends CursoResumen {
  matriculados: number;
  finalizacion_pct: number | null;
}

/** En el portal de administración: nulo si el curso muestra solo cantidades (RN-SEG-15). */
export type CursoDeEmpresa = Omit<CursoLista, 'matriculados'> & { matriculados: number | null };

export interface Curso extends CursoResumen {
  descripcion: string;
  portada_url: string;
  /** Ficha del curso (T-80 #435, RN-CUR-11). */
  instructor_nombre: string | null;
  instructor_cargo: string | null;
  aprendizajes: string[];
  habilidades: string[];
  video_presentacion: { id: string; nombre: string; url: string } | null;
  banco_id: string | null;
  preguntas_en_banco: number;
  cantidad_sorteo: number | null;
  modulos: Modulo[];
  faltantes: Faltante[];
}

/** «Historial de versiones» (T-80 #435; P-178 #433, punto 12). */
export interface VersionCurso {
  version: number;
  fecha: string | null;
  actual: boolean;
}

export interface ResultadoEdicion {
  version: number;
  version_nueva: boolean;
  matriculas_actualizadas: number;
}

interface Subida {
  recurso: Recurso;
  subida: {
    metodo: 'PUT' | 'vercel-blob';
    url: string | null;
    encabezados: Record<string, string>;
    token: string | null;
    clave: string;
    expira_en: string;
  };
}

// ── Textos de la interfaz ───────────────────────────────────────────────────

export const ESTADOS: Record<
  EstadoCurso,
  { etiqueta: string; tono: 'exito' | 'info' | 'advertencia' | 'neutro' }
> = {
  borrador: { etiqueta: 'Borrador', tono: 'neutro' },
  anunciado: { etiqueta: 'Próximamente', tono: 'info' },
  publicado: { etiqueta: 'Publicado', tono: 'exito' },
  archivado: { etiqueta: 'Archivado', tono: 'advertencia' },
};

/** Estados del filtro. «Próximamente» solo se usa en la aseguradora de salud (T-173 #626). */
export const opcionesDeEstado = (deSalud: boolean) =>
  (Object.keys(ESTADOS) as EstadoCurso[])
    .filter((e) => deSalud || e !== 'anunciado')
    .map((e) => ({ valor: e, etiqueta: ESTADOS[e].etiqueta }));

export const NIVELES: Record<NivelCurso, string> = {
  basico: 'Básico',
  intermedio: 'Intermedio',
  avanzado: 'Avanzado',
};

/** Tipos del editor (RN-CUR-09). «Sesión en vivo» no se ofrece (decisión #18). */
export const TIPOS_LECCION: Record<TipoLeccion, string> = {
  video: 'Video',
  pdf: 'PDF',
  presentacion: 'Presentación',
  texto: 'Texto',
  enlace: 'Enlace',
  scorm: 'SCORM',
};

export const SUBIDA_DE_TIPO: Partial<Record<TipoLeccion, TipoSubida>> = {
  video: 'video',
  pdf: 'pdf',
  presentacion: 'presentacion',
  scorm: 'scorm',
};

/** Extensiones del selector de archivos para cada tipo de subida. */
export const ACEPTA: Record<TipoSubida, string> = {
  video: 'video/mp4,.mp4',
  pdf: 'application/pdf,.pdf',
  presentacion: '.ppt,.pptx,.pdf',
  scorm: '.zip,application/zip',
  portada: 'image/jpeg,image/png,image/webp',
  imagen: 'image/*',
  otro: '.pdf,.zip,.doc,.docx,.xls,.xlsx,.pptx,.txt,.jpg,.jpeg,.png,.webp',
};

/**
 * Revisión en el navegador antes de subir (RN-CUR-06, RN-CUR-03): el tamaño y el tipo. La API
 * vuelve a validar todo.
 */
export function revisarArchivo(tipo: TipoSubida, archivo: File): string | null {
  const permitidos: readonly string[] = MIMES[tipo];
  const mime = mimeDe(tipo, archivo);
  if (permitidos.length > 0 && !permitidos.includes(mime)) {
    return tipo === 'portada' ? MENSAJES_PORTADA.formato : MENSAJES_FORMATO[tipo];
  }
  if (archivo.size > MAXIMO_MB[tipo] * 1024 * 1024) {
    return tipo === 'portada'
      ? 'La portada no puede pesar más de 5 MB.'
      : mensajeArchivoGrande(MAXIMO_MB[tipo]);
  }
  return null;
}

/** Algunos navegadores no informan el tipo de .zip o .pptx: se deduce de la extensión. */
export function mimeDe(tipo: TipoSubida, archivo: File): string {
  if (archivo.type !== '' && archivo.type !== 'application/x-zip-compressed') return archivo.type;
  const extension = archivo.name.split('.').pop()?.toLowerCase() ?? '';
  if (tipo === 'scorm' || extension === 'zip') return 'application/zip';
  const porExtension: Record<string, string> = {
    pdf: 'application/pdf',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ppt: 'application/vnd.ms-powerpoint',
    mp4: 'video/mp4',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    txt: 'text/plain',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  };
  return porExtension[extension] ?? 'application/octet-stream';
}

/**
 * Sube un archivo del curso (07 §4): pide la URL firmada, sube directo al almacenamiento (disco en
 * local, S3 o Vercel Blob) y confirma. Devuelve el recurso confirmado.
 */
export async function subirArchivo(
  cursoId: string,
  tipo: TipoSubida,
  archivo: File,
): Promise<Recurso> {
  const mime = mimeDe(tipo, archivo);
  const { recurso, subida } = await pedir<Subida>(
    '/recursos/subidas',
    enviarJson('POST', {
      curso_id: cursoId,
      tipo,
      nombre: archivo.name,
      mime,
      bytes: archivo.size,
    }),
  );
  try {
    if (subida.metodo === 'vercel-blob') {
      const { put } = await import('@vercel/blob/client');
      await put(subida.clave, archivo, {
        access: 'private',
        token: subida.token ?? '',
        contentType: mime,
        multipart: archivo.size > 50 * 1024 * 1024,
      });
    } else {
      const respuesta = await fetch(subida.url ?? '', {
        method: 'PUT',
        headers: subida.encabezados,
        body: archivo,
      });
      if (respuesta.status === 413)
        throw new ErrorApi(413, 'ARCHIVO_GRANDE', mensajeArchivoGrande(MAXIMO_MB[tipo]));
      if (!respuesta.ok)
        throw new ErrorApi(
          respuesta.status,
          'ERROR',
          'No se pudo subir el archivo. Inténtalo de nuevo.',
        );
    }
  } catch (e) {
    if (e instanceof ErrorApi) throw e;
    throw new ErrorApi(
      0,
      'SIN_CONEXION',
      'No se pudo subir el archivo. Revisa tu conexión e inténtalo de nuevo.',
    );
  }
  return pedir<Recurso>(`/recursos/${recurso.id}/confirmar`, { method: 'POST' });
}

export function tamanoLegible(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
