import type { CookieOptions, Request, Response } from 'express';
import type { Configuracion } from '../configuracion/configuracion.js';
import { LIMITES_ACCESO } from '@novit/reglas';

/** Refresh rotativo en cookie httpOnly (RN-SEG-09). */
export const COOKIE_REFRESH = 'novit_refresh';
/** Dispositivo recordado (RN-SEG-07). */
export const COOKIE_DISPOSITIVO = 'novit_dispositivo';

/** Solo la leen las rutas de /v1/auth: no viaja en el resto de solicitudes. */
const RUTA_COOKIES = '/v1/auth';

/** Lee una cookie del encabezado sin dependencias extra. */
export function leerCookie(req: Pick<Request, 'headers'>, nombre: string): string | null {
  const encabezado = req.headers.cookie;
  if (typeof encabezado !== 'string') return null;
  for (const parte of encabezado.split(';')) {
    const igual = parte.indexOf('=');
    if (igual === -1) continue;
    if (parte.slice(0, igual).trim() !== nombre) continue;
    try {
      return decodeURIComponent(parte.slice(igual + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function opciones(config: Configuracion, maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    // En local la web y la API corren en http://localhost; en Vercel siempre hay HTTPS.
    secure: config.APP_ENTORNO !== 'local',
    sameSite: 'lax',
    path: RUTA_COOKIES,
    maxAge,
  };
}

export function ponerRefresh(res: Response, config: Configuracion, token: string): void {
  res.cookie(COOKIE_REFRESH, token, opciones(config, LIMITES_ACCESO.refreshMs));
}

export function borrarRefresh(res: Response, config: Configuracion): void {
  // Express 5 ignora maxAge al borrar: basta con la misma ruta y atributos.
  res.clearCookie(COOKIE_REFRESH, opciones(config, 0));
}

export function ponerDispositivo(res: Response, config: Configuracion, token: string): void {
  res.cookie(COOKIE_DISPOSITIVO, token, opciones(config, LIMITES_ACCESO.dispositivoMs));
}
