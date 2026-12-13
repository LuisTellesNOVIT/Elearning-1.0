import type { ProveedorSso } from '../dominio.js';

/** Identidad que entrega el proveedor después de validar el token. */
export interface IdentidadSso {
  /** Correo en minúscula. */
  email: string;
  /** El proveedor confirma que el correo es de quien ingresó (P-70, #132). */
  email_verificado: boolean;
}

export interface ParametrosAutorizacion {
  redirectUri: string;
  state: string;
  nonce: string;
  /** PKCE S256. */
  codeChallenge: string;
}

export interface ParametrosCanje {
  code: string;
  redirectUri: string;
  nonce: string;
  codeVerifier: string;
}

/**
 * Proveedor de identidad (Microsoft o Google) detrás de una interfaz propia: las pruebas usan uno
 * falso y producción el de OpenID Connect (`ProveedorOidc`).
 */
export interface ProveedorIdentidad {
  readonly proveedor: ProveedorSso;
  urlAutorizacion(parametros: ParametrosAutorizacion): string;
  /** Canjea el código y valida el token de identidad. Lanza ErrorProveedorSso si algo falla. */
  canjearCodigo(parametros: ParametrosCanje): Promise<IdentidadSso>;
}

/** Proveedores configurados: `Map<ProveedorSso, ProveedorIdentidad>`. */
export const PROVEEDORES_IDENTIDAD = Symbol('PROVEEDORES_IDENTIDAD');
export type ProveedoresIdentidad = ReadonlyMap<ProveedorSso, ProveedorIdentidad>;

/** El proveedor rechazó el código o el token no es válido. No se muestra al usuario. */
export class ErrorProveedorSso extends Error {}
