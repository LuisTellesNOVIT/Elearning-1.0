import { createHash, randomBytes } from 'node:crypto';
import type { CifradoSecretos } from '../seguridad/cifrado-secretos.js';
import { esProveedorSso, type ProveedorSso } from './dominio.js';

/**
 * Estado del ingreso con SSO entre la ida al proveedor y el retorno: protege contra CSRF (state),
 * reproducción del token (nonce) y robo del código (PKCE). Viaja cifrado y autenticado en una
 * cookie httpOnly que vence en 10 minutos y sirve una sola vez.
 */
export const COOKIE_ESTADO_SSO = 'novit_sso';
export const VIGENCIA_ESTADO_SSO_MS = 10 * 60 * 1000;
const CONTEXTO = 'sso:estado';

export interface EstadoSso {
  proveedor: ProveedorSso;
  state: string;
  nonce: string;
  verificador: string;
  /** Empresa elegida en el selector (decisiones #4 y #116); null si no se eligió. */
  empresa_id: string | null;
  /** Milisegundos desde 1970. */
  expira: number;
}

const aleatorio = (): string => randomBytes(32).toString('base64url');

export function nuevoEstado(
  proveedor: ProveedorSso,
  empresaId: string | null = null,
  ahora = Date.now(),
): EstadoSso {
  return {
    proveedor,
    state: aleatorio(),
    nonce: aleatorio(),
    verificador: aleatorio(),
    empresa_id: empresaId,
    expira: ahora + VIGENCIA_ESTADO_SSO_MS,
  };
}

/** PKCE S256: base64url(sha256(verificador)). */
export function desafioPkce(verificador: string): string {
  return createHash('sha256').update(verificador).digest('base64url');
}

export function sellarEstado(cifrado: CifradoSecretos, estado: EstadoSso): string {
  return cifrado.cifrarJson(estado, CONTEXTO).toString('base64url');
}

/** Devuelve el estado si la cookie es auténtica, no venció y es del proveedor; si no, null. */
export function abrirEstado(
  cifrado: CifradoSecretos,
  sello: string | undefined,
  proveedor: ProveedorSso,
  ahora = Date.now(),
): EstadoSso | null {
  if (sello === undefined || sello === '') return null;
  try {
    const estado = cifrado.descifrarJson(Buffer.from(sello, 'base64url'), CONTEXTO) as Partial<
      Record<keyof EstadoSso, unknown>
    >;
    const { state, nonce, verificador, expira } = estado;
    const empresaId = estado.empresa_id ?? null;
    if (
      !esProveedorSso(estado.proveedor) ||
      estado.proveedor !== proveedor ||
      typeof state !== 'string' ||
      typeof nonce !== 'string' ||
      typeof verificador !== 'string' ||
      typeof expira !== 'number' ||
      (empresaId !== null && typeof empresaId !== 'string') ||
      expira <= ahora
    ) {
      return null;
    }
    return {
      proveedor: estado.proveedor,
      state,
      nonce,
      verificador,
      empresa_id: empresaId,
      expira,
    };
  } catch {
    return null;
  }
}

/** Lee una cookie del encabezado Cookie sin depender de cookie-parser. */
export function leerCookie(encabezado: string | undefined, nombre: string): string | undefined {
  if (encabezado === undefined) return undefined;
  for (const parte of encabezado.split(';')) {
    const [clave, ...valor] = parte.trim().split('=');
    if (clave === nombre) return decodeURIComponent(valor.join('='));
  }
  return undefined;
}
