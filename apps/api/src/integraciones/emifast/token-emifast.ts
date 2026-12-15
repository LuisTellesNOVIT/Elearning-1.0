import { createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ALCANCE_EMIFAST, VIGENCIA_TOKEN_EMIFAST_SEGUNDOS } from '@novit/reglas';
import { igualesEnTiempoConstante } from '../../acceso/criptografia.js';
import type { Configuracion } from '../../configuracion/configuracion.js';

/**
 * Token client_credentials de Emifast (RN-INT-17, HU-E01 #76): JWT HS256 de 1 hora con alcance
 * emifast:write. Se firma con una clave propia, derivada de JWT_SECRETO con HKDF y otra etiqueta:
 * un token de usuario (aunque sea de un superadmin) nunca vale en la API de Emifast, ni uno de
 * Emifast en las rutas de usuarios (CP-EMI-18).
 */
export interface ReclamosEmifast {
  /** integracion.id de la Emifast de la aseguradora. */
  sub: string;
  aseguradora_id: string;
  scope: typeof ALCANCE_EMIFAST;
  typ: 'emifast';
  iat: number;
  exp: number;
}

export const CLAVE_TOKEN_EMIFAST = Symbol('CLAVE_TOKEN_EMIFAST');

/** Etiqueta HKDF de la clave de los tokens de Emifast. Cambiarla invalida los tokens emitidos. */
export const ETIQUETA_TOKEN_EMIFAST = 'novit-learning/emifast-token/v1';

export function derivarClaveTokenEmifast(secretoJwt: string): string {
  return Buffer.from(
    hkdfSync('sha256', secretoJwt, Buffer.alloc(0), ETIQUETA_TOKEN_EMIFAST, 32),
  ).toString('hex');
}

/** Sin JWT_SECRETO (local o pruebas sin él) se usa una clave por arranque, como en el acceso. */
export function crearClaveTokenEmifast(config: Configuracion): string {
  if (config.JWT_SECRETO === undefined) {
    new Logger('Emifast').warn('Sin JWT_SECRETO: los tokens de Emifast valen hasta el reinicio.');
    return derivarClaveTokenEmifast(randomBytes(32).toString('hex'));
  }
  return derivarClaveTokenEmifast(config.JWT_SECRETO);
}

const CABECERA = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

const firma = (clave: string, contenido: string): string =>
  createHmac('sha256', clave).update(contenido).digest('base64url');

export function firmarTokenEmifast(
  clave: string,
  d: { integracionId: string; aseguradoraId: string },
  ahora: Date,
): { token: string; reclamos: ReclamosEmifast } {
  const iat = Math.floor(ahora.getTime() / 1000);
  const reclamos: ReclamosEmifast = {
    sub: d.integracionId,
    aseguradora_id: d.aseguradoraId,
    scope: ALCANCE_EMIFAST,
    typ: 'emifast',
    iat,
    exp: iat + VIGENCIA_TOKEN_EMIFAST_SEGUNDOS,
  };
  const cuerpo = Buffer.from(JSON.stringify(reclamos)).toString('base64url');
  const contenido = `${CABECERA}.${cuerpo}`;
  return { token: `${contenido}.${firma(clave, contenido)}`, reclamos };
}

/** Reclamos del token si la firma es válida, es de Emifast y no venció; si no, null. */
export function verificarTokenEmifast(
  clave: string,
  token: string,
  ahora: Date,
): ReclamosEmifast | null {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const [cabecera, cuerpo, f] = partes as [string, string, string];
  if (cabecera !== CABECERA) return null;
  if (!igualesEnTiempoConstante(f, firma(clave, `${cabecera}.${cuerpo}`))) return null;
  let r: Partial<ReclamosEmifast>;
  try {
    r = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8')) as Partial<ReclamosEmifast>;
  } catch {
    return null;
  }
  if (
    r.typ !== 'emifast' ||
    r.scope !== ALCANCE_EMIFAST ||
    typeof r.sub !== 'string' ||
    typeof r.aseguradora_id !== 'string' ||
    typeof r.exp !== 'number' ||
    r.exp * 1000 <= ahora.getTime()
  ) {
    return null;
  }
  return r as ReclamosEmifast;
}

// ── X-Firma (RN-INT-17) ──────────────────────────────────────────────────────

/** HMAC-SHA256 del cuerpo, en hexadecimal, con el secreto compartido (client_secret). */
export function firmarCuerpo(secreto: string, cuerpo: Buffer | string): string {
  return createHmac('sha256', secreto).update(cuerpo).digest('hex');
}

/**
 * ¿X-Firma corresponde al cuerpo? Acepta el hexadecimal solo o con el prefijo «sha256=», y cualquiera
 * de los secretos vigentes (el actual y el anterior durante 24 horas tras «Rotar», RN-INT-02).
 */
export function firmaCuerpoValida(
  secretos: readonly string[],
  cuerpo: Buffer,
  presentada: string | undefined,
): boolean {
  if (presentada === undefined) return false;
  const hex = presentada
    .trim()
    .replace(/^sha256=/i, '')
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) return false;
  let valida = false;
  for (const s of secretos) {
    // Se comparan todos, sin cortar en el primero: el tiempo no dice cuál coincidió.
    if (igualesEnTiempoConstante(hex, firmarCuerpo(s, cuerpo))) valida = true;
  }
  return valida;
}
