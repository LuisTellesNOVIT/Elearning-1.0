/**
 * Proveedor OpenID Connect simulado de la e2e (T-56 #375): hace de Microsoft y de Google para los
 * casos CP-SEG-14, CP-SEG-15 y CP-SEG-18 sin cuentas reales ni red. Lo levanta
 * `playwright.config.ts` con `node casos/oidc-simulado.ts` (sin Docker ni servicios locales) y la
 * API lo usa con SSO_OIDC_SIMULADO_URL, que solo acepta con APP_ENTORNO=local, fuera de Vercel y en
 * localhost. No forma parte de la API ni de la web: nunca llega a Vercel.
 *
 * Hace lo que hace un proveedor real con el flujo de código de autorización:
 * - `GET /{proveedor}/autorizar`: valida client_id, redirect_uri, PKCE S256 y nonce, y muestra
 *   «Elige una cuenta» con el correo que escribe el paso.
 * - `POST /{proveedor}/autorizar`: vuelve a redirect_uri con `code` y `state`.
 * - `POST /{proveedor}/token`: canjea el código una sola vez (client_secret, redirect_uri y
 *   code_verifier) y entrega un token de identidad RS256 con los claims del proveedor real: emisor
 *   del inquilino y `xms_edov` en Microsoft, `email_verified` en Google.
 * - `GET /{proveedor}/jwks`: llave pública con la que la API valida la firma.
 *
 * Variables: OIDC_SIMULADO_PUERTO y las mismas credenciales de la API (SSO_MICROSOFT_CLIENT_ID,
 * SSO_MICROSOFT_CLIENT_SECRET, SSO_GOOGLE_CLIENT_ID, SSO_GOOGLE_CLIENT_SECRET).
 *
 * Usa solo módulos de Node para correr sin compilar (Node 24 quita los tipos al vuelo).
 */
import { createHash, createSign, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

type Proveedor = 'microsoft' | 'google';

interface Cliente {
  id: string;
  secreto: string;
}

interface Codigo {
  proveedor: Proveedor;
  clientId: string;
  redirectUri: string;
  nonce: string;
  desafio: string;
  email: string;
  vence: number;
}

/** Inquilino fijo de Microsoft: el emisor del token es el de ese inquilino. */
const INQUILINO_SIMULADO = '0c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d4e5';

const KID = 'oidc-simulado-1';
const VIGENCIA_CODIGO_MS = 2 * 60_000;

const clientes: Record<Proveedor, Cliente | null> = {
  microsoft: cliente('SSO_MICROSOFT_CLIENT_ID', 'SSO_MICROSOFT_CLIENT_SECRET'),
  google: cliente('SSO_GOOGLE_CLIENT_ID', 'SSO_GOOGLE_CLIENT_SECRET'),
};

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: KID, alg: 'RS256', use: 'sig' };
const codigos = new Map<string, Codigo>();

function cliente(id: string, secreto: string): Cliente | null {
  const valorId = process.env[id];
  const valorSecreto = process.env[secreto];
  return valorId && valorSecreto ? { id: valorId, secreto: valorSecreto } : null;
}

const base64url = (datos: Buffer | string): string => Buffer.from(datos).toString('base64url');

function firmar(payload: Record<string, unknown>): string {
  const cabecera = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: KID }));
  const cuerpo = base64url(JSON.stringify(payload));
  const firma = createSign('RSA-SHA256').update(`${cabecera}.${cuerpo}`).sign(privateKey);
  return `${cabecera}.${cuerpo}.${base64url(firma)}`;
}

/** Claims del token de identidad como los emite cada proveedor real. */
function tokenDeIdentidad(c: Codigo): string {
  const ahora = Math.floor(Date.now() / 1000);
  const comunes = {
    aud: c.clientId,
    sub: createHash('sha256').update(`${c.proveedor}:${c.email}`).digest('hex').slice(0, 32),
    email: c.email,
    nonce: c.nonce,
    iat: ahora,
    exp: ahora + 600,
  };
  return firmar(
    c.proveedor === 'microsoft'
      ? {
          ...comunes,
          iss: `https://login.microsoftonline.com/${INQUILINO_SIMULADO}/v2.0`,
          tid: INQUILINO_SIMULADO,
          xms_edov: true,
        }
      : { ...comunes, iss: 'https://accounts.google.com', email_verified: true },
  );
}

const escapar = (texto: string): string =>
  texto.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

const NOMBRES: Record<Proveedor, string> = { microsoft: 'Microsoft', google: 'Google' };

/** Pantalla «Elige una cuenta» del proveedor: el paso escribe el correo y pulsa «Continuar». */
function pantallaCuenta(proveedor: Proveedor, ocultos: Record<string, string>): string {
  const campos = Object.entries(ocultos)
    .map(([k, v]) => `<input type="hidden" name="${escapar(k)}" value="${escapar(v)}">`)
    .join('');
  return `<!doctype html>
<html lang="es-PE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${NOMBRES[proveedor]} (simulado)</title></head>
<body><main>
<h1>${NOMBRES[proveedor]} (simulado)</h1>
<p>Proveedor de identidad de las pruebas e2e. Elige una cuenta.</p>
<form method="post">${campos}
<label for="email">Correo de la cuenta</label>
<input id="email" name="email" type="email" required autocomplete="off">
<button type="submit">Continuar</button>
</form></main></body></html>`;
}

function responder(res: ServerResponse, estado: number, cuerpo: unknown): void {
  res.writeHead(estado, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(cuerpo));
}

async function leerFormulario(req: IncomingMessage): Promise<URLSearchParams> {
  const partes: Buffer[] = [];
  for await (const parte of req) partes.push(parte as Buffer);
  return new URLSearchParams(Buffer.concat(partes).toString('utf8'));
}

/** Errores de la autorización: un proveedor real no vuelve a un redirect_uri que no validó. */
function validarAutorizacion(proveedor: Proveedor, p: URLSearchParams): string | null {
  const c = clientes[proveedor];
  if (c === null || p.get('client_id') !== c.id) return 'client_id desconocido';
  if (p.get('response_type') !== 'code') return 'response_type debe ser code';
  if (p.get('code_challenge_method') !== 'S256' || !p.get('code_challenge')) return 'falta PKCE';
  if (!p.get('nonce') || !p.get('state')) return 'faltan nonce o state';
  const retorno = p.get('redirect_uri') ?? '';
  if (!URL.canParse(retorno) || !retorno.endsWith(`/v1/auth/sso/${proveedor}/retorno`)) {
    return 'redirect_uri no registrado';
  }
  return null;
}

async function autorizar(proveedor: Proveedor, req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const p = req.method === 'POST' ? await leerFormulario(req) : url.searchParams;
  const error = validarAutorizacion(proveedor, p);
  if (error !== null) {
    responder(res, 400, { error: 'invalid_request', detalle: error });
    return;
  }
  if (req.method === 'GET') {
    const ocultos: Record<string, string> = { code_challenge_method: 'S256' };
    for (const k of [
      'client_id',
      'response_type',
      'redirect_uri',
      'state',
      'nonce',
      'code_challenge',
    ]) {
      ocultos[k] = p.get(k) ?? '';
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(pantallaCuenta(proveedor, ocultos));
    return;
  }
  const email = (p.get('email') ?? '').trim().toLowerCase();
  if (email === '') {
    responder(res, 400, { error: 'invalid_request', detalle: 'sin correo' });
    return;
  }
  const code = base64url(randomBytes(24));
  codigos.set(code, {
    proveedor,
    clientId: p.get('client_id') ?? '',
    redirectUri: p.get('redirect_uri') ?? '',
    nonce: p.get('nonce') ?? '',
    desafio: p.get('code_challenge') ?? '',
    email,
    vence: Date.now() + VIGENCIA_CODIGO_MS,
  });
  const destino = new URL(p.get('redirect_uri') ?? '');
  destino.searchParams.set('code', code);
  destino.searchParams.set('state', p.get('state') ?? '');
  res.writeHead(302, { location: destino.toString(), 'cache-control': 'no-store' });
  res.end();
}

async function canjear(proveedor: Proveedor, req: IncomingMessage, res: ServerResponse) {
  const p = await leerFormulario(req);
  const code = p.get('code') ?? '';
  const guardado = codigos.get(code);
  // El código sirve una sola vez, salga bien o mal.
  codigos.delete(code);
  const c = clientes[proveedor];
  const verificador = p.get('code_verifier') ?? '';
  const valido =
    guardado !== undefined &&
    c !== null &&
    p.get('grant_type') === 'authorization_code' &&
    guardado.proveedor === proveedor &&
    guardado.vence > Date.now() &&
    p.get('client_id') === c.id &&
    p.get('client_secret') === c.secreto &&
    p.get('redirect_uri') === guardado.redirectUri &&
    base64url(createHash('sha256').update(verificador).digest()) === guardado.desafio;
  if (!valido) {
    responder(res, 400, { error: 'invalid_grant' });
    return;
  }
  responder(res, 200, {
    token_type: 'Bearer',
    access_token: base64url(randomBytes(24)),
    expires_in: 3600,
    id_token: tokenDeIdentidad(guardado),
  });
}

const servidor = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const [, nombre, accion] = url.pathname.split('/');
  const manejar = async (): Promise<void> => {
    if (url.pathname === '/salud') {
      responder(res, 200, { ok: true, id: randomUUID() });
    } else if (nombre !== 'microsoft' && nombre !== 'google') {
      responder(res, 404, {});
    } else if (accion === 'autorizar' && (req.method === 'GET' || req.method === 'POST')) {
      await autorizar(nombre, req, res);
    } else if (accion === 'token' && req.method === 'POST') {
      await canjear(nombre, req, res);
    } else if (accion === 'jwks' && req.method === 'GET') {
      responder(res, 200, { keys: [jwk] });
    } else {
      responder(res, 404, {});
    }
  };
  manejar().catch((error: unknown) => {
    console.error('[oidc-simulado]', error);
    if (!res.headersSent) responder(res, 500, { error: 'server_error' });
  });
});

const puerto = Number(process.env.OIDC_SIMULADO_PUERTO ?? '4610');
servidor.listen(puerto, '127.0.0.1', () => {
  console.log(`[oidc-simulado] Microsoft y Google simulados en http://127.0.0.1:${puerto}`);
});
