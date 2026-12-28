/**
 * Cliente de la API de acceso (HU-T01, #59). El token de acceso vive solo en memoria; el refresh
 * va en una cookie httpOnly que el navegador envía a /v1/auth (RN-SEG-09). Al recargar la página
 * se pide un token nuevo con POST /auth/refresh.
 */

// La API se llama en el mismo dominio, con rutas relativas `/v1/...` (#55): en Vercel la sirve el
// servicio «api» y en local la reenvía el rewrite de next.config.ts. Así las cookies del refresh
// quedan en el mismo sitio y no hace falta CORS.

import { cabeceraCompania, olvidarCompania } from './compania';
import {
  descartarPrecargas,
  type ResultadoPrecarga,
  tomarPrecarga,
  tomarRefreshPrecargado,
} from './precarga';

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
/** T-110 (#517): perfil de la sesión actual (GET /me), solo en memoria. */
let perfilDeSesion: unknown = null;

/**
 * Recuerda el perfil mientras dura la sesión: al cambiar de pantalla el marco se muestra de inmediato
 * y GET /me se repite en segundo plano. Se borra al terminar la sesión y al ingresar otra persona.
 */
export function recordarPerfilDeSesion(perfil: unknown): void {
  perfilDeSesion = perfil;
}

/** Perfil recordado, solo si hay sesión en memoria (al recargar la página no la hay). */
export const perfilEnMemoria = (): unknown => (acceso === null ? null : perfilDeSesion);

/**
 * Id del usuario de la sesión en memoria, leído de su token (T-116 #525). Solo sirve para no mostrar lo
 * guardado de otra persona a quien acaba de ingresar; los permisos los decide siempre la API.
 */
export function usuarioDeSesion(): string | null {
  if (acceso === null) return null;
  try {
    const cuerpo = acceso.token.split('.')[1] ?? '';
    const datos = JSON.parse(atob(cuerpo.replace(/-/g, '+').replace(/_/g, '/'))) as {
      sub?: unknown;
    };
    return typeof datos.sub === 'string' ? datos.sub : null;
  } catch {
    return null;
  }
}

/** true si hay un token de acceso en memoria (al recargar la página no lo hay). */
export const haySesionEnMemoria = (): boolean => acceso !== null;

/** HU-T13 (#86): el último refresh falló por falta de red, no porque la sesión terminó. */
let refreshSinRed = false;

/** true si no se pudo comprobar la sesión por falta de red (el portal abre lo descargado). */
export const sesionSinRed = (): boolean => refreshSinRed;

/** Convierte una respuesta (de la red o precargada, #400) en el resultado de `llamarApi`. */
function respuestaDe<T>(estado: number, texto: string): Respuesta<T> {
  if (estado === 0) return { ok: false, estado: 0, error: ERROR_RED };
  try {
    const json: unknown = texto ? JSON.parse(texto) : null;
    if (estado >= 200 && estado < 300) return { ok: true, estado, datos: json as T };
    const error = (json as { error?: ErrorApi } | null)?.error;
    return { ok: false, estado, error: error ?? ERROR_RED };
  } catch {
    return { ok: false, estado: 0, error: ERROR_RED };
  }
}

/** Llama a la API con JSON y la cookie del refresh. Nunca lanza: devuelve el error de la API. */
export async function llamarApi<T>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown; token?: string } = {},
): Promise<Respuesta<T>> {
  // #400: el GET que la pantalla hace al abrir puede venir ya pedido por el guion en línea.
  if (opciones.metodo === 'GET') {
    const precargada = await tomarPrecarga(ruta, opciones.token);
    if (precargada) return respuestaDe<T>(precargada.estado, precargada.texto);
  }
  try {
    const r = await fetch(`/v1${ruta}`, {
      method: opciones.metodo ?? 'POST',
      credentials: 'same-origin',
      headers: {
        ...(opciones.cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opciones.token ? { Authorization: `Bearer ${opciones.token}` } : {}),
        ...cabeceraCompania(),
      },
      body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
    });
    return respuestaDe<T>(r.status, await r.text());
  } catch {
    return { ok: false, estado: 0, error: ERROR_RED };
  }
}

/** `recibida`: cuándo llegó la respuesta (Date.now()); el plazo del token se cuenta desde ahí. */
export function guardarTokens(tokens: Tokens, recibida: number = Date.now()): void {
  // Un ingreso nuevo puede ser de otra persona; `refrescar` conserva el perfil de la misma sesión.
  perfilDeSesion = null;
  // Se renueva 30 segundos antes de que venza.
  acceso = {
    token: tokens.access_token,
    vence: recibida + (tokens.expira_en - 30) * 1000,
    tokens,
  };
}

/** Candado del navegador que comparten las pestañas del portal para rotar el refresh (#143, B3). */
const CANDADO_REFRESH = 'novit-refresh';

/**
 * POST /auth/refresh, de a una pestaña por vez (Web Locks): la que espera envía la cookie que dejó
 * la anterior. Si igual perdió la carrera (navegador sin Web Locks), la API responde 401 sin cerrar
 * la sesión durante su margen de gracia, y se reintenta una vez con la cookie nueva.
 */
async function pedirRefresh(): Promise<Respuesta<Tokens>> {
  const pedir = () => llamarApi<Tokens>('/auth/refresh');
  const candados = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (candados) return candados.request(CANDADO_REFRESH, pedir);
  const r = await pedir();
  if (r.ok || r.estado !== 401) return r;
  await new Promise((listo) => setTimeout(listo, 300));
  return pedir();
}

/**
 * El refresh que ya pidió el guion en línea al cargar la página (#400), o uno nuevo. El precargado
 * se espera siempre: ya rotó la cookie, y otro refresh en paralelo enviaría la anterior.
 */
async function refreshInicial(): Promise<{ r: Respuesta<Tokens>; recibida: number }> {
  const precargado: ResultadoPrecarga | null = await (tomarRefreshPrecargado() ?? null);
  if (precargado) {
    return {
      r: respuestaDe<Tokens>(precargado.estado, precargado.texto),
      recibida: precargado.recibida,
    };
  }
  const r = await pedirRefresh();
  return { r, recibida: Date.now() };
}

/** Rota el refresh. Una sola llamada a la vez, también entre pestañas (#143, B3). */
export function refrescar(): Promise<Tokens | null> {
  refrescando ??= refreshInicial().then(({ r, recibida }) => {
    refrescando = null;
    refreshSinRed = !r.ok && r.estado === 0;
    if (!r.ok) {
      acceso = null;
      perfilDeSesion = null;
      return null;
    }
    const perfil = perfilDeSesion;
    guardarTokens(r.datos, recibida);
    perfilDeSesion = perfil;
    return r.datos;
  });
  return refrescando;
}

/** Token de acceso vigente, renovándolo si hace falta; null si no hay sesión. */
export async function tokenVigente(): Promise<{ token: string; tokens: Tokens } | null> {
  if (acceso && acceso.vence > Date.now()) return { token: acceso.token, tokens: acceso.tokens };
  // Sin red no se intenta: el portal abre lo descargado (HU-T13 #86).
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    refreshSinRed = true;
    return null;
  }
  const tokens = await refrescar();
  return tokens && acceso ? { token: acceso.token, tokens } : null;
}

export async function cerrarSesion(): Promise<void> {
  const vigente = await tokenVigente();
  if (vigente) await llamarApi('/auth/logout', { token: vigente.token });
  acceso = null;
  perfilDeSesion = null;
  // #400: nada de lo precargado para esta sesión queda para la siguiente.
  descartarPrecargas();
  olvidarCompania();
}

/** Pantalla de entrada de cada portal (documento funcional, sección 1). */
export function destinoDe(tokens: Pick<Tokens, 'portal' | 'debe_cambiar_password'>): string {
  if (tokens.debe_cambiar_password) return '/cambiar-contrasena';
  switch (tokens.portal) {
    case 'consola':
      // T-69 (#410, decisión de NOVIT en #45): el superadmin y el admin de aseguradora entran al
      // Tablero consolidado.
      return '/consola/tablero';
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
