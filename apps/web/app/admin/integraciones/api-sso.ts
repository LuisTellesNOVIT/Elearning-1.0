/**
 * Cliente de `/v1/sso` (HU-A12, #61). La web llama a la API en el mismo dominio con rutas
 * relativas (next.config.ts y vercel.json), con el token de acceso del inicio de sesión (HU-T01,
 * #59; #139).
 */
import { cabeceraCompania } from '../../../lib/compania';
import { tokenVigente } from '../../../lib/sesion';

export type ProveedorSso = 'microsoft' | 'google';

export interface ConexionSso {
  id: string;
  empresa_id: string;
  proveedor: ProveedorSso;
  dominio_permitido: string;
  activa: boolean;
}

export interface ErrorDeApi {
  estado: number;
  codigo: string;
  mensaje: string;
  campos: Record<string, string>;
}

export type Respuesta<T> = { ok: true; datos: T } | { ok: false; error: ErrorDeApi };

const SIN_CONEXION: ErrorDeApi = {
  estado: 0,
  codigo: 'SIN_CONEXION',
  mensaje: 'No pudimos conectar con el servidor. Inténtalo de nuevo.',
  campos: {},
};

async function pedir<T>(ruta: string, init: RequestInit = {}): Promise<Respuesta<T>> {
  let respuesta: Response;
  const sesion = await tokenVigente();
  try {
    respuesta = await fetch(`/v1${ruta}`, {
      ...init,
      credentials: 'same-origin',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(sesion !== null ? { authorization: `Bearer ${sesion.token}` } : {}),
        ...cabeceraCompania(),
      },
    });
  } catch {
    return { ok: false, error: SIN_CONEXION };
  }
  if (respuesta.status === 204) return { ok: true, datos: null as T };
  const cuerpo = (await respuesta.json().catch(() => null)) as unknown;
  if (respuesta.ok) return { ok: true, datos: cuerpo as T };
  const error = (cuerpo as { error?: Partial<ErrorDeApi> & { fields?: unknown } } | null)?.error;
  const campos: Record<string, string> = {};
  if (Array.isArray(error?.fields)) {
    for (const f of error.fields as { campo?: unknown; mensaje?: unknown }[]) {
      if (typeof f.campo === 'string' && typeof f.mensaje === 'string')
        campos[f.campo] ??= f.mensaje;
    }
  }
  return {
    ok: false,
    error: {
      estado: respuesta.status,
      codigo: typeof error?.codigo === 'string' ? error.codigo : 'ERROR_INTERNO',
      mensaje:
        typeof error?.mensaje === 'string'
          ? error.mensaje
          : 'Ocurrió un error inesperado. Inténtalo de nuevo.',
      campos,
    },
  };
}

export const apiSso = {
  listar: () => pedir<ConexionSso[]>('/sso'),
  crear: (proveedor: ProveedorSso, dominio_permitido: string) =>
    pedir<ConexionSso>('/sso', {
      method: 'POST',
      body: JSON.stringify({ proveedor, dominio_permitido }),
    }),
  cambiarActiva: (id: string, activa: boolean) =>
    pedir<ConexionSso>(`/sso/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ activa }),
    }),
  eliminar: (id: string) => pedir<null>(`/sso/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
