import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTPayload, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarConfiguracion } from '../../configuracion/configuracion.js';
import {
  crearProveedoresIdentidad,
  DESCRIPTORES_OIDC,
  descriptorSimulado,
  ProveedorOidc,
} from './oidc.js';
import { ErrorProveedorSso } from './proveedor-identidad.js';

// Emisor local con llaves propias: mismas validaciones que con Microsoft y Google, sin red.
const CLIENTE = 'cliente-novit';
const TENANT = '11111111-2222-4333-8444-555555555555';
const NONCE = 'nonce-de-prueba';

type Llave = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
let privada: Llave;
let ajena: Llave;
let llaves: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const par = await generateKeyPair('RS256');
  privada = par.privateKey;
  ajena = (await generateKeyPair('RS256')).privateKey;
  const publica = { ...(await exportJWK(par.publicKey)), kid: 'k1', alg: 'RS256' };
  llaves = createLocalJWKSet({ keys: [publica] });
});

async function token(payload: JWTPayload, llave: Llave = privada): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(llave);
}

function proveedor(
  tipo: 'microsoft' | 'google',
  respuesta: () => Promise<Response>,
  pedidos: RequestInit[] = [],
) {
  return new ProveedorOidc({
    proveedor: tipo,
    clientId: CLIENTE,
    clientSecret: 'clave-de-prueba',
    llaves,
    fetch: (async (_url: string, init: RequestInit) => {
      pedidos.push(init);
      return respuesta();
    }) as typeof fetch,
  });
}

const json = (cuerpo: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(cuerpo), { status }));

const canje = {
  code: 'c',
  redirectUri: 'http://localhost:4000/r',
  nonce: NONCE,
  codeVerifier: 'v',
};

const google = (extra: JWTPayload = {}) => ({
  iss: 'https://accounts.google.com',
  aud: CLIENTE,
  nonce: NONCE,
  email: 'Rosa.Quispe@Andina.pe',
  email_verified: true,
  ...extra,
});

const microsoft = (extra: JWTPayload = {}) => ({
  iss: `https://login.microsoftonline.com/${TENANT}/v2.0`,
  tid: TENANT,
  aud: CLIENTE,
  nonce: NONCE,
  email: 'maria.fuentes@andina.pe',
  xms_edov: true,
  ...extra,
});

describe('SSO con OpenID Connect (RN-SEG-10, P-70 #132)', () => {
  it('arma la URL de autorización con PKCE S256, state y nonce', () => {
    const url = new URL(
      proveedor('google', () => json({})).urlAutorizacion({
        redirectUri: 'http://localhost:4000/v1/auth/sso/google/retorno',
        state: 's',
        nonce: 'n',
        codeChallenge: 'desafio',
      }),
    );
    expect(url.origin + url.pathname).toBe(DESCRIPTORES_OIDC.google.autorizacion);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: CLIENTE,
      response_type: 'code',
      scope: 'openid email profile',
      state: 's',
      nonce: 'n',
      code_challenge: 'desafio',
      code_challenge_method: 'S256',
    });
  });

  it('Google: canjea el código y entrega el correo en minúscula y verificado', async () => {
    const pedidos: RequestInit[] = [];
    const id = await token(google());
    const p = proveedor('google', () => json({ id_token: id }), pedidos);
    await expect(p.canjearCodigo(canje)).resolves.toEqual({
      email: 'rosa.quispe@andina.pe',
      email_verificado: true,
    });
    const cuerpo = new URLSearchParams(pedidos[0]?.body as string);
    expect(cuerpo.get('code_verifier')).toBe('v');
    expect(cuerpo.get('grant_type')).toBe('authorization_code');
  });

  it('P-70: Google sin email_verified y Microsoft sin xms_edov no verifican el correo', async () => {
    const g = await token(google({ email_verified: false }));
    await expect(
      proveedor('google', () => json({ id_token: g })).canjearCodigo(canje),
    ).resolves.toMatchObject({ email_verificado: false });
    const m = await token(microsoft({ xms_edov: undefined }));
    await expect(
      proveedor('microsoft', () => json({ id_token: m })).canjearCodigo(canje),
    ).resolves.toMatchObject({ email_verificado: false });
    const ok = await token(microsoft());
    await expect(
      proveedor('microsoft', () => json({ id_token: ok })).canjearCodigo(canje),
    ).resolves.toEqual({ email: 'maria.fuentes@andina.pe', email_verificado: true });
  });

  it.each([
    ['firma de otra llave', async () => token(google(), ajena)],
    ['otra audiencia', async () => token(google({ aud: 'otro-cliente' }))],
    ['otro emisor', async () => token(google({ iss: 'https://otro.example' }))],
    ['otro nonce', async () => token(google({ nonce: 'reutilizado' }))],
    ['sin correo', async () => token(google({ email: undefined }))],
  ])('rechaza un token con %s', async (_caso, crear) => {
    const id = await crear();
    await expect(
      proveedor('google', () => json({ id_token: id })).canjearCodigo(canje),
    ).rejects.toBeInstanceOf(ErrorProveedorSso);
  });

  it('Microsoft: el emisor debe ser el del inquilino del token', async () => {
    const id = await token(microsoft({ iss: 'https://login.microsoftonline.com/otro/v2.0' }));
    await expect(
      proveedor('microsoft', () => json({ id_token: id })).canjearCodigo(canje),
    ).rejects.toBeInstanceOf(ErrorProveedorSso);
  });

  it('un código rechazado, sin token o sin red es ErrorProveedorSso', async () => {
    await expect(
      proveedor('google', () => json({ error: 'invalid_grant' }, 400)).canjearCodigo(canje),
    ).rejects.toBeInstanceOf(ErrorProveedorSso);
    await expect(proveedor('google', () => json({})).canjearCodigo(canje)).rejects.toBeInstanceOf(
      ErrorProveedorSso,
    );
    await expect(
      proveedor('google', () => Promise.reject(new Error('sin red'))).canjearCodigo(canje),
    ).rejects.toBeInstanceOf(ErrorProveedorSso);
  });

  it('P-70: solo hay proveedor si su identificador y su clave están en el entorno', () => {
    expect([...crearProveedoresIdentidad(cargarConfiguracion({})).keys()]).toEqual([]);
    const config = cargarConfiguracion({
      SSO_GOOGLE_CLIENT_ID: 'id',
      SSO_GOOGLE_CLIENT_SECRET: 'clave',
      SSO_MICROSOFT_CLIENT_ID: 'solo-id',
    });
    expect([...crearProveedoresIdentidad(config).keys()]).toEqual(['google']);
  });

  it('T-56 (#375): con el proveedor simulado solo cambian las rutas; el token se valida igual', () => {
    const config = cargarConfiguracion({
      SSO_OIDC_SIMULADO_URL: 'http://localhost:4610/',
      SSO_MICROSOFT_CLIENT_ID: 'id',
      SSO_MICROSOFT_CLIENT_SECRET: 'clave',
    });
    const ms = crearProveedoresIdentidad(config).get('microsoft');
    const url = new URL(
      ms?.urlAutorizacion({
        redirectUri: 'http://localhost:4000/v1/auth/sso/microsoft/retorno',
        state: 's',
        nonce: 'n',
        codeChallenge: 'c',
      }) ?? '',
    );
    expect(`${url.origin}${url.pathname}`).toBe('http://localhost:4610/microsoft/autorizar');
    const d = descriptorSimulado('http://localhost:4610', 'google');
    expect(d.token).toBe('http://localhost:4610/google/token');
    expect(d.jwks).toBe('http://localhost:4610/google/jwks');
    expect(d.emisorValido).toBe(DESCRIPTORES_OIDC.google.emisorValido);
    expect(d.correoVerificado).toBe(DESCRIPTORES_OIDC.google.correoVerificado);
  });

  it('T-56 (#375): crearProveedoresIdentidad rechaza el simulado fuera de local aunque la configuración llegue armada', () => {
    const config = {
      ...cargarConfiguracion({ SSO_GOOGLE_CLIENT_ID: 'id', SSO_GOOGLE_CLIENT_SECRET: 'clave' }),
      APP_ENTORNO: 'pruebas' as const,
      SSO_OIDC_SIMULADO_URL: 'http://localhost:4610',
    };
    expect(() => crearProveedoresIdentidad(config)).toThrow(/solo se permite en la e2e/);
    expect(() =>
      crearProveedoresIdentidad({ ...config, APP_ENTORNO: 'local', VERCEL: '1' }),
    ).toThrow(/solo se permite en la e2e/);
  });
});
