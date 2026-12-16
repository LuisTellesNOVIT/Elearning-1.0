import { createRemoteJWKSet, type JWTPayload, type JWTVerifyGetKey, jwtVerify } from 'jose';
import { type Configuracion, simuladoPermitido } from '../../configuracion/configuracion.js';
import type { ProveedorSso } from '../dominio.js';
import {
  ErrorProveedorSso,
  type IdentidadSso,
  type ParametrosAutorizacion,
  type ParametrosCanje,
  type ProveedorIdentidad,
} from './proveedor-identidad.js';

/** Datos públicos de cada proveedor de OpenID Connect. */
export interface DescriptorOidc {
  autorizacion: string;
  token: string;
  jwks: string;
  /** ¿El emisor del token es válido? Microsoft emite uno por inquilino. */
  emisorValido: (iss: string | undefined, payload: JWTPayload) => boolean;
  /** ¿El proveedor confirma el correo? (P-70, #132). */
  correoVerificado: (payload: JWTPayload) => boolean;
}

export const DESCRIPTORES_OIDC: Readonly<Record<ProveedorSso, DescriptorOidc>> = {
  // Solo cuentas de trabajo o escuela («organizations»), no cuentas personales de Microsoft.
  microsoft: {
    autorizacion: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/token',
    jwks: 'https://login.microsoftonline.com/common/discovery/v2.0/keys',
    emisorValido: (iss, payload) =>
      typeof payload.tid === 'string' &&
      iss === `https://login.microsoftonline.com/${payload.tid}/v2.0`,
    // Claim opcional «xms_edov»: Microsoft verificó que el dominio del correo es del inquilino.
    correoVerificado: (payload) => payload.xms_edov === true || payload.xms_edov === '1',
  },
  google: {
    autorizacion: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    jwks: 'https://www.googleapis.com/oauth2/v3/certs',
    emisorValido: (iss) => iss === 'https://accounts.google.com' || iss === 'accounts.google.com',
    correoVerificado: (payload) => payload.email_verified === true,
  },
};

export interface OpcionesOidc {
  proveedor: ProveedorSso;
  clientId: string;
  clientSecret: string;
  descriptor?: DescriptorOidc;
  /** Llaves del proveedor; por defecto, las de su URL JWKS (con caché). */
  llaves?: JWTVerifyGetKey;
  fetch?: typeof fetch;
}

/**
 * SSO con OpenID Connect (código de autorización + PKCE S256 + nonce). NO PROBADO contra Microsoft
 * ni Google reales: necesita las aplicaciones de NOVIT (P-70, #132). Las pruebas usan un emisor
 * local con las mismas validaciones.
 */
export class ProveedorOidc implements ProveedorIdentidad {
  readonly proveedor: ProveedorSso;
  private readonly descriptor: DescriptorOidc;
  private readonly llaves: JWTVerifyGetKey;
  private readonly pedir: typeof fetch;

  constructor(private readonly opciones: OpcionesOidc) {
    this.proveedor = opciones.proveedor;
    this.descriptor = opciones.descriptor ?? DESCRIPTORES_OIDC[opciones.proveedor];
    this.llaves = opciones.llaves ?? createRemoteJWKSet(new URL(this.descriptor.jwks));
    this.pedir = opciones.fetch ?? fetch;
  }

  urlAutorizacion(p: ParametrosAutorizacion): string {
    const url = new URL(this.descriptor.autorizacion);
    url.search = new URLSearchParams({
      client_id: this.opciones.clientId,
      response_type: 'code',
      redirect_uri: p.redirectUri,
      scope: 'openid email profile',
      state: p.state,
      nonce: p.nonce,
      code_challenge: p.codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return url.toString();
  }

  async canjearCodigo(p: ParametrosCanje): Promise<IdentidadSso> {
    let respuesta: Response;
    try {
      respuesta = await this.pedir(this.descriptor.token, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: p.code,
          redirect_uri: p.redirectUri,
          client_id: this.opciones.clientId,
          client_secret: this.opciones.clientSecret,
          code_verifier: p.codeVerifier,
        }).toString(),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ErrorProveedorSso('El proveedor no respondió.');
    }
    if (!respuesta.ok) throw new ErrorProveedorSso('El proveedor rechazó el código.');
    const cuerpo = (await respuesta.json().catch(() => null)) as { id_token?: unknown } | null;
    if (typeof cuerpo?.id_token !== 'string') {
      throw new ErrorProveedorSso('El proveedor no entregó el token de identidad.');
    }
    return this.validarToken(cuerpo.id_token, p.nonce);
  }

  private async validarToken(idToken: string, nonce: string): Promise<IdentidadSso> {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(idToken, this.llaves, {
        audience: this.opciones.clientId,
        algorithms: ['RS256'],
        clockTolerance: 60,
      }));
    } catch {
      throw new ErrorProveedorSso('El token de identidad no es válido.');
    }
    if (!this.descriptor.emisorValido(payload.iss, payload)) {
      throw new ErrorProveedorSso('El emisor del token no es válido.');
    }
    if (payload.nonce !== nonce) throw new ErrorProveedorSso('El nonce no coincide.');
    if (typeof payload.email !== 'string' || payload.email === '') {
      throw new ErrorProveedorSso('El token no trae correo.');
    }
    return {
      email: payload.email.trim().toLowerCase(),
      email_verificado: this.descriptor.correoVerificado(payload),
    };
  }
}

/**
 * T-56 (#375): el proveedor simulado de la e2e solo cambia las rutas (autorización, token y llaves).
 * El token se valida igual que el real: emisor, audiencia, nonce y correo verificado.
 */
export function descriptorSimulado(base: string, proveedor: ProveedorSso): DescriptorOidc {
  const raiz = `${base.replace(/\/$/, '')}/${proveedor}`;
  return {
    ...DESCRIPTORES_OIDC[proveedor],
    autorizacion: `${raiz}/autorizar`,
    token: `${raiz}/token`,
    jwks: `${raiz}/jwks`,
  };
}

/**
 * Proveedores con credenciales en el entorno (P-70, #132). Sin credenciales, no disponible. Con
 * SSO_OIDC_SIMULADO_URL (solo la e2e, #375) usan el proveedor simulado.
 */
export function crearProveedoresIdentidad(
  config: Configuracion,
): Map<ProveedorSso, ProveedorIdentidad> {
  const simulado = config.SSO_OIDC_SIMULADO_URL;
  // La configuración ya lo rechaza; se comprueba otra vez para no depender de un solo lugar.
  if (simulado !== undefined && !simuladoPermitido(config)) {
    throw new Error('El proveedor OIDC simulado solo se permite en la e2e (#375).');
  }
  const proveedores = new Map<ProveedorSso, ProveedorIdentidad>();
  const credenciales: [ProveedorSso, string | undefined, string | undefined][] = [
    ['microsoft', config.SSO_MICROSOFT_CLIENT_ID, config.SSO_MICROSOFT_CLIENT_SECRET],
    ['google', config.SSO_GOOGLE_CLIENT_ID, config.SSO_GOOGLE_CLIENT_SECRET],
  ];
  for (const [proveedor, clientId, clientSecret] of credenciales) {
    if (clientId !== undefined && clientSecret !== undefined) {
      const descriptor =
        simulado === undefined ? undefined : descriptorSimulado(simulado, proveedor);
      proveedores.set(
        proveedor,
        new ProveedorOidc({ proveedor, clientId, clientSecret, descriptor }),
      );
    }
  }
  return proveedores;
}
