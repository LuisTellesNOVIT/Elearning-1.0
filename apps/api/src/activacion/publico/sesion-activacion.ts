import { createHmac } from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import { igualesEnTiempoConstante } from '../../acceso/criptografia.js';
import { leerCookie } from '../../acceso/cookies.js';
import type { Configuracion } from '../../configuracion/configuracion.js';

/**
 * Prueba de que quien sigue con los pasos 4 y 5 es quien pasó el paso 3 (HU-T14 #77).
 *
 * desafio_id es el activacion.id (P-124, #224) y la búsqueda se lo devuelve a cualquiera que escriba
 * el documento. Si con él bastara para registrar el correo y crear el PIN, alguien que conoce el DNI
 * podría esperar a que el trabajador pase el segundo apellido y quedarse con su cuenta. Por eso,
 * al validar el apellido (o al abrir el enlace del aprobado por solicitud) la API deja una cookie
 * httpOnly firmada con el id de la activación, su vencimiento y, para el aprobado, el enlace usado;
 * los pasos de correo, código y PIN la exigen. El cuerpo de cada endpoint sigue siendo el de 07 §14.
 */
export const COOKIE_ACTIVACION = 'novit_activacion';

/** Cookie del dispositivo para el límite de búsquedas por IP y dispositivo (RN-ACT-03). */
export const COOKIE_EQUIPO = 'novit_activacion_equipo';

/** Solo viajan a los pasos públicos de la activación. */
const RUTA = '/v1/public/activacion';

/** La activación completa toma menos de un minuto; 30 minutos dan margen para el correo. */
export const VIGENCIA_SESION_ACTIVACION_MS = 30 * 60_000;

const ETIQUETA = 'novit-learning/activacion/v1';

export interface SesionActivacion {
  activacionId: string;
  /** token_acceso.id del enlace del aprobado por solicitud (RN-ACT-10), si llegó por él. */
  tokenId: string | null;
}

function firma(secreto: string, datos: string): string {
  return createHmac('sha256', secreto).update(`${ETIQUETA}|${datos}`).digest('base64url');
}

export function firmarSesion(
  secreto: string,
  sesion: SesionActivacion,
  ahora = Date.now(),
): string {
  const datos = `${sesion.activacionId}.${ahora + VIGENCIA_SESION_ACTIVACION_MS}.${sesion.tokenId ?? ''}`;
  return `${datos}.${firma(secreto, datos)}`;
}

/** La sesión de la cookie si la firma es válida y no venció; si no, null. */
export function leerSesion(
  secreto: string,
  valor: string | null,
  ahora = Date.now(),
): SesionActivacion | null {
  if (valor === null) return null;
  const partes = valor.split('.');
  if (partes.length !== 4) return null;
  const [id = '', vence = '', token = '', sello = ''] = partes;
  if (!igualesEnTiempoConstante(sello, firma(secreto, `${id}.${vence}.${token}`))) return null;
  if (!/^\d+$/.test(vence) || Number(vence) <= ahora) return null;
  return { activacionId: id, tokenId: token === '' ? null : token };
}

function opciones(config: Configuracion, maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    secure: config.APP_ENTORNO !== 'local',
    sameSite: 'strict',
    path: RUTA,
    maxAge,
  };
}

export function ponerSesion(res: Response, config: Configuracion, valor: string): void {
  res.cookie(COOKIE_ACTIVACION, valor, opciones(config, VIGENCIA_SESION_ACTIVACION_MS));
}

export function borrarSesion(res: Response, config: Configuracion): void {
  res.clearCookie(COOKIE_ACTIVACION, opciones(config, 0));
}

export function leerCookieSesion(req: Pick<Request, 'headers'>): string | null {
  return leerCookie(req, COOKIE_ACTIVACION);
}

/** Un año: identifica el celular, no a la persona. */
export function ponerEquipo(res: Response, config: Configuracion, valor: string): void {
  res.cookie(COOKIE_EQUIPO, valor, {
    ...opciones(config, 365 * 24 * 60 * 60_000),
    sameSite: 'lax',
  });
}

export function leerEquipo(req: Pick<Request, 'headers'>): string | null {
  const v = leerCookie(req, COOKIE_EQUIPO);
  return v !== null && /^[A-Za-z0-9_-]{16,64}$/.test(v) ? v : null;
}
