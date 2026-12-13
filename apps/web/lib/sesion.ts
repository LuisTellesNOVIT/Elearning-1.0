/**
 * Cliente de la API de acceso (HU-T01, #59). El token de acceso vive solo en memoria; el refresh
 * va en una cookie httpOnly que el navegador envía a /v1/auth (RN-SEG-09). Al recargar la página
 * se pide un token nuevo con POST /auth/refresh.
 */

// La API se llama en el mismo dominio, con rutas relativas `/v1/...` (#55): en Vercel la sirve el
// servicio «api» y en local la reenvía el rewrite de next.config.ts. Así las cookies del refresh
// quedan en el mismo sitio y no hace falta CORS.

export type Portal = 'trabajador' | 'admin' | 'consola';

export interface Tokens {
  access_token: string;
  token_type: 'Bearer';
  expira_en: number;
  debe_cambiar_password: boolean;
  portal: Portal;
}

export interface ErrorApi {
  codigo: string;
  mensaje: string;
  fields?: { campo: string; codigo: string; mensaje: string }[];
}

export type Respuesta<T> =
  { ok: true; estado: number; datos: T } | { ok: false; estado: number; error: ErrorApi };

const ERROR_RED: ErrorApi = {
  codigo: 'RED',
  mensaje: 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.',
};

let acceso: { token: string; vence: number; tokens: Tokens } | null = null;
let refrescando: Promise<Tokens | null> | null = null;

/** Llama a la API con JSON y la cookie del refresh. Nunca lanza: devuelve el error de la API. */
export async function llamarApi<T>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown; token?: string } = {},
): Promise<Respuesta<T>> {
  try {
    const r = await fetch(`/v1${ruta}`, {
      method: opciones.metodo ?? 'POST',
      credentials: 'same-origin',
      headers: {
        ...(opciones.cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opciones.token ? { Authorization: `Bearer ${opciones.token}` } : {}),
      },
      body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
    });
    const texto = await r.text();
    const json: unknown = texto ? JSON.parse(texto) : null;
    if (r.ok) return { ok: true, estado: r.status, datos: json as T };
    const error = (json as { error?: ErrorApi } | null)?.error;
    return { ok: false, estado: r.status, error: error ?? ERROR_RED };
  } catch {
    return { ok: false, estado: 0, error: ERROR_RED };
  }
}

export function guardarTokens(tokens: Tokens): void {
  // Se renueva 30 segundos antes de que venza.
  acceso = {
    token: tokens.access_token,
    vence: Date.now() + (tokens.expira_en - 30) * 1000,
    tokens,
  };
}

/** Rota el refresh. Una sola llamada a la vez: dos en paralelo revocarían la sesión. */
export function refrescar(): Promise<Tokens | null> {
  refrescando ??= llamarApi<Tokens>('/auth/refresh').then((r) => {
    refrescando = null;
    if (!r.ok) {
      acceso = null;
      return null;
    }
    guardarTokens(r.datos);
    return r.datos;
  });
  return refrescando;
}

/** Token de acceso vigente, renovándolo si hace falta; null si no hay sesión. */
export async function tokenVigente(): Promise<{ token: string; tokens: Tokens } | null> {
  if (acceso && acceso.vence > Date.now()) return { token: acceso.token, tokens: acceso.tokens };
  const tokens = await refrescar();
  return tokens && acceso ? { token: acceso.token, tokens } : null;
}

export async function cerrarSesion(): Promise<void> {
  const vigente = await tokenVigente();
  if (vigente) await llamarApi('/auth/logout', { token: vigente.token });
  acceso = null;
}

/** Pantalla de entrada de cada portal (documento funcional, sección 1). */
export function destinoDe(tokens: Pick<Tokens, 'portal' | 'debe_cambiar_password'>): string {
  if (tokens.debe_cambiar_password) return '/cambiar-contrasena';
  switch (tokens.portal) {
    case 'consola':
      return '/consola';
    case 'admin':
      return '/admin/tablero';
    case 'trabajador':
      return '/inicio';
  }
}

/** Primer mensaje de los errores de campo, o el mensaje general. */
export function mensajeDe(error: ErrorApi): string {
  return error.fields?.[0]?.mensaje ?? error.mensaje;
}
