/**
 * Volver a la página pedida después de ingresar (T-136): quien abre el enlace de un correo sin sesión
 * pasa por Ingresar y continúa donde iba, no en Inicio. La ruta se guarda en la pestaña y no en la
 * dirección: nadie puede armar un enlace que lleve a otro sitio al ingresar.
 */
import type { Tokens } from './sesion';

const CLAVE = 'novit.volver';
/** Pasado este tiempo la persona ya no espera volver ahí. */
const VIGENCIA_MS = 30 * 60_000;

type Portal = Tokens['portal'];

const dentroDe = (ruta: string, base: string) => ruta === base || ruta.startsWith(`${base}/`);

/** La ruta es de la propia web y del portal de quien ingresó. */
export function esDelPortal(destino: string, portal: Portal): boolean {
  if (!destino.startsWith('/') || /^\/[/\\]/.test(destino)) return false;
  const ruta = destino.split(/[?#]/)[0] ?? '';
  if (ruta === '/' || dentroDe(ruta, '/ingresar') || dentroDe(ruta, '/cambiar-contrasena')) {
    return false;
  }
  if (dentroDe(ruta, '/exportaciones')) return true;
  if (dentroDe(ruta, '/admin')) return portal === 'admin';
  if (dentroDe(ruta, '/consola')) return portal === 'consola';
  // El ícono instalado abre /inicio (CP-PRO-21): quien gestiona entra igual a su Tablero.
  if (portal === 'admin' && dentroDe(ruta, '/inicio')) return false;
  // Quien gestiona una empresa puede ser también trabajador (T-139 #570); si no lo es, el portal lo
  // lleva a su Tablero.
  return portal !== 'consola';
}

/** Anota la página abierta antes de mandar a Ingresar. */
export function recordarDestino(): void {
  try {
    const { pathname, search } = window.location;
    sessionStorage.setItem(CLAVE, JSON.stringify({ ruta: pathname + search, en: Date.now() }));
  } catch {
    // Sin almacenamiento en el navegador se entra por Inicio, como siempre.
  }
}

export function olvidarDestino(): void {
  try {
    sessionStorage.removeItem(CLAVE);
  } catch {
    // Nada que olvidar.
  }
}

/** Devuelve la página anotada una sola vez, si es del portal de quien ingresó. */
export function tomarDestino(portal: Portal): string | null {
  try {
    const guardado = sessionStorage.getItem(CLAVE);
    olvidarDestino();
    if (!guardado) return null;
    const { ruta, en } = JSON.parse(guardado) as { ruta?: unknown; en?: unknown };
    if (typeof ruta !== 'string' || typeof en !== 'number') return null;
    if (Date.now() - en > VIGENCIA_MS) return null;
    return esDelPortal(ruta, portal) ? ruta : null;
  } catch {
    return null;
  }
}
