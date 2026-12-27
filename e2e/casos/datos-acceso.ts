/**
 * Datos y utilidades de los casos de acceso (HU-T01, #59): cuentas en la base de pruebas, correos
 * que la API guarda como JSON, llamadas directas a la API con cookies, TOTP y JWT.
 */
import { createHmac, randomInt } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash } from '@node-rs/argon2';
import { expect, type Page } from '@playwright/test';
import { bd, credencialesDe } from './datos.js';
import { CARPETA_CORREOS } from './rutas.js';

export const URL_API = process.env.E2E_URL_API ?? 'http://localhost:4000';

/** Mismo valor que recibe la API en playwright.config.ts (solo para pruebas). */
export const JWT_SECRETO_E2E = 'secreto-jwt-solo-para-las-pruebas-e2e-de-novit';

/** Cliente con el rol dueño de la base (el mismo de datos.ts): los pasos preparan datos sin RLS. */
export { bd };

export const digitos = (n: number): string =>
  Array.from({ length: n }, () => randomInt(0, 10)).join('');

export interface Cuenta {
  id: string;
  dni: string;
  email: string;
  password: string;
  empresa_id: string | null;
}

type Rol = 'trabajador' | 'supervisor' | 'admin_empresa' | 'superadmin';

interface OpcionesCuenta {
  dni?: string;
  tipo_documento?: 'dni' | 'ce';
  password?: string;
  nombres?: string;
  apellido?: string;
  debe_cambiar_password?: boolean;
  /** Empresa ya creada; si falta, se crea una nueva (salvo para superadmin). */
  empresa_id?: string;
}

/** Empresa nueva con su aseguradora, para que cada escenario tenga datos propios. */
export async function crearEmpresa(razonSocial = 'Empresa Andina S.A.C.'): Promise<string> {
  const sufijo = digitos(9);
  const aseguradora = await bd().aseguradora.create({
    data: {
      razon_social: 'FeSeguros S.A.',
      ruc: `20${sufijo}`,
      nombre_portal: 'Escuela de Prevención',
      dominio: `e2e-${sufijo}.prueba.pe`,
      logo_url: '/marca/feseguros-logo.png',
      color_primario: '#287DA1',
      estado: 'activa',
    },
  });
  const empresa = await bd().empresa.create({
    data: {
      aseguradora_id: aseguradora.id,
      razon_social: razonSocial,
      ruc: `10${digitos(9)}`,
      rubro: 'mineria',
      origen: 'manual',
      estado: 'activa',
    },
  });
  return empresa.id;
}

const sinTildes = (texto: string) => texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

export async function crearCuenta(rol: Rol, opciones: OpcionesCuenta = {}): Promise<Cuenta> {
  const empresaId = rol === 'superadmin' ? null : (opciones.empresa_id ?? (await crearEmpresa()));
  const dni = opciones.dni ?? `6${digitos(7)}`;
  const password = opciones.password ?? 'Planta2026';
  const nombres = opciones.nombres ?? 'Carlos';
  const apellido = opciones.apellido ?? 'Ramos';
  const email = `${sinTildes(nombres)}.${sinTildes(apellido)}.${digitos(8)}@andina.test`;
  const usuario = await bd().usuario.create({
    data: {
      empresa_id: empresaId,
      tipo_documento: opciones.tipo_documento ?? 'dni',
      nro_documento: dni,
      nombres,
      apellido_paterno: apellido,
      email,
      password_hash: await hash(password),
      debe_cambiar_password: opciones.debe_cambiar_password ?? false,
      estado: 'activo',
      origen: 'manual',
    },
  });
  const r = await bd().rol.findUniqueOrThrow({ where: { clave: rol } });
  await bd().usuarioRol.create({ data: { usuario_id: usuario.id, rol_id: r.id } });
  return { id: usuario.id, dni, email, password, empresa_id: empresaId };
}

/** DNI de CP-SEG-01 y CP-SEG-19: Norma Quispe Huamán, de la semilla de Empresa Andina (#54). */
export const DNI_NORMA = '45392423';

/**
 * Deja a Norma Quispe como única cuenta vigente con su DNI, activa y con la clave del caso. Usa la
 * cuenta de la semilla si está cargada; si no, la crea. Las cuentas con ese DNI que dejaron otras
 * ejecuciones se dan de baja (eliminado_en), para que el login no muestre el selector de empresa.
 */
export async function prepararNorma(password: string): Promise<Cuenta> {
  const vigentes = await bd().usuario.findMany({
    where: { nro_documento: DNI_NORMA, eliminado_en: null },
    include: { empresa: { select: { razon_social: true } } },
    orderBy: { creado_en: 'asc' },
  });
  const semilla = vigentes.find(
    (u) => u.empresa?.razon_social === 'Empresa Andina S.A.C.' && u.nombres === 'Norma',
  );
  const otras = vigentes.filter((u) => u.id !== semilla?.id).map((u) => u.id);
  if (otras.length > 0) {
    await bd().usuario.updateMany({
      where: { id: { in: otras } },
      data: { eliminado_en: new Date(), estado: 'inactivo' },
    });
  }
  if (semilla === undefined) {
    return crearCuenta('trabajador', {
      dni: DNI_NORMA,
      password,
      nombres: 'Norma',
      apellido: 'Quispe',
    });
  }
  await bd().usuario.update({
    where: { id: semilla.id },
    data: {
      password_hash: await hash(password),
      estado: 'activo',
      intentos_fallidos: 0,
      bloqueado_hasta: null,
      debe_cambiar_password: false,
    },
  });
  return {
    id: semilla.id,
    dni: DNI_NORMA,
    email: semilla.email ?? '',
    password,
    empresa_id: semilla.empresa_id,
  };
}

interface Correo {
  asunto: string;
  texto: string;
}

/** Correos guardados por la API para `email`, del más antiguo al más reciente. */
export async function correosDe(email: string): Promise<Correo[]> {
  const archivos = await readdir(CARPETA_CORREOS).catch(() => [] as string[]);
  const mensajes = await Promise.all(
    archivos
      .filter((a) => a.endsWith('.json'))
      .map(async (a) => {
        // Otro escenario puede estar escribiendo ese correo: un JSON a medias se omite y la
        // espera (ultimoCodigo, ultimoEnlace) lo vuelve a leer en la siguiente vuelta.
        try {
          return JSON.parse(await readFile(join(CARPETA_CORREOS, a), 'utf8')) as {
            fecha: string;
            para: string[];
            asunto: string;
            texto?: string;
          };
        } catch {
          return null;
        }
      }),
  );
  return mensajes
    .filter((m) => m !== null)
    .filter((m) => m.para.includes(email))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((m) => ({ asunto: m.asunto, texto: m.texto ?? '' }));
}

/** Espera a que haya al menos `cantidadMinima` correos y devuelve el código del último. */
export async function ultimoCodigo(email: string, cantidadMinima = 1): Promise<string> {
  let codigo: string | undefined;
  await expect
    .poll(async () => {
      const lista = await correosDe(email);
      codigo = lista.at(-1)?.texto.match(/\b(\d{6,8})\b/)?.[1];
      return lista.length >= cantidadMinima && codigo !== undefined;
    })
    .toBe(true);
  return codigo ?? '';
}

/** Asunto de la plantilla codigo_2fa (semilla de la etapa 2). */
const ASUNTO_2FA = 'Tu código para ingresar a la Escuela de Prevención';

/** Correos del código 2FA de `email`, del más antiguo al más reciente. */
async function correos2faDe(email: string): Promise<Correo[]> {
  return (await correosDe(email)).filter((m) => m.asunto === ASUNTO_2FA);
}

/** Cuántos códigos 2FA recibió `email` hasta ahora (se cuenta antes de pedir el login). */
export async function cantidadCodigos2fa(email: string): Promise<number> {
  return (await correos2faDe(email)).length;
}

/**
 * Espera a que `email` tenga al menos `cantidadMinima` correos del código 2FA y devuelve el código
 * del último. Solo mira esos correos: un aviso que llega en medio (la alerta de activación con un
 * DNI de 8 dígitos, por ejemplo) no se confunde con el código (T-42 #297).
 */
export async function ultimoCodigo2fa(email: string, cantidadMinima = 1): Promise<string> {
  let codigo: string | undefined;
  await expect
    .poll(async () => {
      const lista = await correos2faDe(email);
      codigo = lista.at(-1)?.texto.match(/\b(\d{6,8})\b/)?.[1];
      return lista.length >= cantidadMinima && codigo !== undefined;
    })
    .toBe(true);
  return codigo ?? '';
}

/** Enlace de recuperación del último correo de `email`. */
export async function ultimoEnlace(email: string): Promise<string> {
  let enlace: string | undefined;
  await expect
    .poll(async () => {
      const lista = await correosDe(email);
      enlace = lista.at(-1)?.texto.match(/https?:\/\/\S+\/restablecer\?token=[\w-]+/)?.[0];
      return enlace !== undefined;
    })
    .toBe(true);
  return enlace ?? '';
}

// ── Llamadas directas a la API ───────────────────────────────────────────────

export interface RespuestaApi {
  estado: number;
  cuerpo: Record<string, unknown>;
  /** Cookies que la respuesta fijó (nombre → valor; vacío si la borró). */
  cookies: Record<string, string>;
}

/** Cookies del navegador simulado: refresh y dispositivo recordado (path /v1/auth). */
export type Galleta = Record<string, string>;

/**
 * Cabecera con la compañía de una empresa o aseguradora (T-173 #626): el superadmin lista una a la vez.
 */
export async function conCompania(id: string): Promise<{ 'X-Marca': string }> {
  const { clave } = await bd().aseguradora.findFirstOrThrow({
    where: { OR: [{ id }, { empresas: { some: { id } } }] },
  });
  return { 'X-Marca': clave };
}

export async function api(
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  ruta: string,
  opciones: {
    token?: string;
    cuerpo?: unknown;
    galleta?: Galleta;
    /** Cabeceras extra, p. ej. Idempotency-Key. */
    cabeceras?: Record<string, string>;
    /** Otra API (sin /v1), p. ej. la API controlada de un escenario (T-55 #374). */
    base?: string;
  } = {},
): Promise<RespuestaApi> {
  const encabezados: Record<string, string> = { ...opciones.cabeceras };
  if (opciones.cuerpo !== undefined) encabezados['content-type'] = 'application/json';
  if (opciones.token !== undefined) encabezados.authorization = `Bearer ${opciones.token}`;
  const galleta = Object.entries(opciones.galleta ?? {}).filter(([, v]) => v !== '');
  if (galleta.length > 0) encabezados.cookie = galleta.map(([k, v]) => `${k}=${v}`).join('; ');
  const r = await fetch(`${opciones.base ?? URL_API}/v1${ruta}`, {
    method: metodo,
    headers: encabezados,
    body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
  });
  const texto = await r.text();
  const cookies: Record<string, string> = {};
  for (const linea of r.headers.getSetCookie()) {
    const [par = ''] = linea.split(';');
    const igual = par.indexOf('=');
    cookies[par.slice(0, igual).trim()] = decodeURIComponent(par.slice(igual + 1).trim());
  }
  if (opciones.galleta !== undefined) Object.assign(opciones.galleta, cookies);
  return {
    estado: r.status,
    cuerpo: texto === '' ? {} : (JSON.parse(texto) as Record<string, unknown>),
    cookies,
  };
}

/** Mensaje de error de una respuesta `{ error: { codigo, mensaje } }`. */
export function mensajeError(r: RespuestaApi): string | undefined {
  const error = r.cuerpo.error as { mensaje?: string } | undefined;
  return error?.mensaje;
}

// ── TOTP (RFC 6238) y JWT ────────────────────────────────────────────────────

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Código de la app autenticadora para el secreto base32, como lo calcula el celular. */
export function codigoTotp(secreto: string, ahora = Date.now()): string {
  let bits = '';
  for (const c of secreto.replace(/=+$/, '').toUpperCase()) {
    bits += BASE32.indexOf(c).toString(2).padStart(5, '0');
  }
  const bytes = Buffer.alloc(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(ahora / 30_000)));
  const hmac = createHmac('sha1', bytes).update(contador).digest();
  const desplazamiento = (hmac[hmac.length - 1] ?? 0) & 0xf;
  return ((hmac.readUInt32BE(desplazamiento) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}

/** Reclamos de un token de acceso (sin verificar la firma). */
export function reclamosDe(token: string): Record<string, unknown> {
  const [, carga = ''] = token.split('.');
  return JSON.parse(Buffer.from(carga, 'base64url').toString('utf8')) as Record<string, unknown>;
}

/** El mismo token firmado como si se hubiera emitido `minutos` antes (vence a los 15). */
export function tokenEmitidoHace(token: string, minutos: number): string {
  const iat = Math.floor(Date.now() / 1000) - minutos * 60;
  const reclamos = { ...reclamosDe(token), iat, exp: iat + 15 * 60 };
  const cabecera = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const carga = Buffer.from(JSON.stringify(reclamos)).toString('base64url');
  const firma = createHmac('sha256', JWT_SECRETO_E2E)
    .update(`${cabecera}.${carga}`)
    .digest('base64url');
  return `${cabecera}.${carga}.${firma}`;
}

// ── Sesión con el login real (#139) ──────────────────────────────────────────

/** Tokens de acceso ya emitidos en este proceso, por usuario (vencen a los 15 minutos). */
const tokens = new Map<string, Promise<{ token: string; vence: number }>>();

/**
 * Inicia sesión por la API con el correo y la clave de la cuenta (POST /auth/login) y, si su rol
 * lo pide, con el código 2FA que llega por correo (POST /auth/2fa/verificar). Reemplaza la
 * cabecera de pruebas x-sesion-prueba de #60. Reutiliza el token mientras le queden 2 minutos.
 */
export async function tokenDe(usuarioId: string): Promise<string> {
  const vigente = await tokens.get(usuarioId);
  if (vigente !== undefined && vigente.vence > Date.now() + 120_000) return vigente.token;
  const nuevo = (async () => {
    const { email, clave } = credencialesDe(usuarioId);
    const antes = await cantidadCodigos2fa(email);
    const login = await api('POST', '/auth/login', { cuerpo: { identificador: email, clave } });
    expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
    let cuerpo = login.cuerpo;
    if (cuerpo.requiere_2fa === true) {
      const verificado = await api('POST', '/auth/2fa/verificar', {
        cuerpo: { desafio_id: cuerpo.desafio_id, codigo: await ultimoCodigo2fa(email, antes + 1) },
      });
      expect(verificado.estado, JSON.stringify(verificado.cuerpo)).toBe(200);
      cuerpo = verificado.cuerpo;
    }
    expect(cuerpo.access_token).toEqual(expect.any(String));
    return { token: String(cuerpo.access_token), vence: Date.now() + 15 * 60_000 };
  })();
  tokens.set(usuarioId, nuevo);
  try {
    return (await nuevo).token;
  } catch (error) {
    tokens.delete(usuarioId);
    throw error;
  }
}

/**
 * Inicia sesión en el navegador de la prueba con el login real: las llamadas van por la web
 * (`/v1/...`), así la cookie httpOnly del refresh queda en el navegador y la pantalla pide el
 * token con POST /auth/refresh al cargar, como después de ingresar por /ingresar.
 */
export async function iniciarSesionEnNavegador(page: Page, usuarioId: string): Promise<void> {
  const { email, clave } = credencialesDe(usuarioId);
  const antes = await cantidadCodigos2fa(email);
  const login = await page.request.post('/v1/auth/login', {
    data: { identificador: email, clave },
  });
  expect(login.status()).toBe(200);
  const cuerpo = (await login.json()) as { requiere_2fa?: boolean; desafio_id?: string };
  if (cuerpo.requiere_2fa === true) {
    const verificado = await page.request.post('/v1/auth/2fa/verificar', {
      data: { desafio_id: cuerpo.desafio_id, codigo: await ultimoCodigo2fa(email, antes + 1) },
    });
    expect(verificado.status()).toBe(200);
  }
}

/**
 * Token de un superadmin nuevo: ingresa con su clave y registra la app autenticadora en el primer
 * ingreso (decisión #7), como en CP-ORG-03. Lo usan los casos que comparan al admin de empresa con
 * NOVIT en el catálogo general (CP-BAN-14).
 */
export async function tokenSuperadmin(): Promise<string> {
  const sa = await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' });
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: sa.email, clave: sa.password },
  });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
  const registro = login.cuerpo.registro_app as { secreto: string };
  const verificado = await api('POST', '/auth/2fa/verificar', {
    cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: codigoTotp(registro.secreto) },
  });
  expect(verificado.estado, JSON.stringify(verificado.cuerpo)).toBe(200);
  return String(verificado.cuerpo.access_token);
}
