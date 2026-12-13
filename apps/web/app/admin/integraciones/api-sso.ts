/**
 * Cliente de `/v1/sso` (HU-A12, #61). La sesión la pone el inicio de sesión (HU-T01, #59): por
 * ahora se envían las cookies de la API (`credentials: 'include'`); #59 agrega el token si lo usa.
 */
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

const URL_API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

const SIN_CONEXION: ErrorDeApi = {
  estado: 0,
  codigo: 'SIN_CONEXION',
  mensaje: 'No pudimos conectar con el servidor. Inténtalo de nuevo.',
  campos: {},
};

async function pedir<T>(ruta: string, init: RequestInit = {}): Promise<Respuesta<T>> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${URL_API}/v1${ruta}`, {
      ...init,
      credentials: 'include',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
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
