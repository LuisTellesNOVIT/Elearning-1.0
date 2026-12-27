/**
 * Cliente de la API del banco de preguntas (HU-A04, #68; 07 §7). Usa el mismo `pedir` que la
 * administración de usuarios: `/v1` en el mismo dominio con el token del inicio de sesión (#59).
 */
import { cabeceraCompania } from '../../../lib/compania';
import type { DificultadPregunta, TipoPregunta } from '@novit/reglas';
import { tokenVigente } from '../../../lib/sesion';
import { ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi, pedir };

export interface Aviso {
  suficiente: boolean;
  mensaje: string;
}

export interface Banco {
  id: string;
  nombre: string;
  empresa_id: string | null;
  curso: { id: string; titulo: string; codigo: string; estado: string };
  preguntas: number;
  por_tipo: Record<TipoPregunta, number>;
  evaluaciones: number;
  cantidad_sorteo: number | null;
  aviso: Aviso | null;
}

export interface Alternativa {
  letra: string;
  texto: string;
  es_correcta: boolean;
}

export interface Pregunta {
  id: string;
  banco_id: string;
  tipo: TipoPregunta;
  dificultad: DificultadPregunta;
  enunciado: string;
  retroalimentacion: string | null;
  origen: 'manual' | 'importacion';
  alternativas: Alternativa[];
}

export interface CuerpoPregunta {
  tipo: TipoPregunta;
  dificultad: string | null;
  enunciado: string;
  retroalimentacion: string | null;
  alternativas: { texto: string; es_correcta: boolean }[];
}

export interface FilaImportacion {
  nro_fila: number;
  estado: 'valida' | 'repetida' | 'error';
  enunciado: string;
  tipo: string;
  motivo: string | null;
}

export type EstadoImportacion = 'validando' | 'lista' | 'importada' | 'fallida' | 'cancelada';

export interface Importacion {
  id: string;
  banco_id: string;
  estado: EstadoImportacion;
  archivo: string;
  filas_total: number;
  filas_validas: number;
  filas_error: number;
  filas_repetidas: number;
  politica_repetidas: 'omitir' | 'reemplazar';
  mensaje: string | null;
  filas: FilaImportacion[];
  resumen?: { importadas: number; reemplazadas: number; omitidas: number };
}

export const TIPOS: Record<TipoPregunta, string> = {
  unica: 'Opción única',
  multiple: 'Opción múltiple',
  verdadero_falso: 'Verdadero / Falso',
};

export const DIFICULTADES: Record<DificultadPregunta, string> = {
  facil: 'Fácil',
  media: 'Media',
  dificil: 'Difícil',
};

/**
 * Descarga un archivo de la API con el token de la sesión (la plantilla y el Excel de errores no
 * son públicos) y lo guarda con `nombre`.
 */
export async function descargar(ruta: string, nombre: string): Promise<void> {
  const sesion = await tokenVigente();
  let respuesta: Response;
  try {
    respuesta = await fetch(`/v1${ruta}`, {
      headers: {
        ...(sesion === null ? {} : { authorization: `Bearer ${sesion.token}` }),
        ...cabeceraCompania(),
      },
      credentials: 'same-origin',
    });
  } catch {
    throw new ErrorApi(
      0,
      'SIN_CONEXION',
      'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.',
    );
  }
  if (!respuesta.ok) {
    throw new ErrorApi(respuesta.status, 'ERROR', 'No pudimos descargar el archivo.');
  }
  const url = URL.createObjectURL(await respuesta.blob());
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
