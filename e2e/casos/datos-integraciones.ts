/**
 * Datos y utilidades de los casos de integraciones (HU-S04, #75): claves de cifrado de la API de la
 * e2e, sesión del superadmin sin 2FA reciente, lectura de las claves cifradas y respaldo de las
 * filas de integración, que son únicas y comparten todos los escenarios.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { conCompania, crearCuenta, type Cuenta } from './datos-acceso.js';
import { bd } from './datos.js';
import { ARCHIVO_DNS } from './rutas.js';

const URL_WEB = process.env.E2E_URL_WEB ?? 'http://localhost:3000';

/** SECRETOS_CLAVE_CIFRADO de la API de la e2e (32 bytes en base64). Solo para pruebas. */
export const CLAVE_CIFRADO_E2E = Buffer.from('claves-de-integraciones-e2e-novi').toString('base64');

/** TOTP_CLAVE_CIFRADO de la API de la e2e. Solo para pruebas. */
export const TOTP_CLAVE_E2E = 'clave-totp-solo-para-las-pruebas-e2e-de-novit';

/** Clave de correo que el proveedor simulado acepta (CorreoLocal) y una que rechaza. */
export const CLAVE_CORREO_VALIDA = 're_e2e_clave_nueva_2026';
export const CLAVE_CORREO_RECHAZADA = 'clave-que-el-proveedor-rechaza';
/** Token de Meta que el simulado acepta y secreto de la app (32 hex) para firmar el webhook. */
export const TOKEN_META = 'EAAe2eToken2026abc';
export const SECRETO_APP_META = 'f0e1d2c3b4a5968778695a4b3c2d1e0f';

/** usuario.totp_secreto como lo cifra la API (AES-256-GCM, «v1.iv.etiqueta.cifrado»). */
function cifrarTotp(texto: string): string {
  const iv = randomBytes(12);
  const clave = createHash('sha256').update(TOTP_CLAVE_E2E).digest();
  const cifrador = createCipheriv('aes-256-gcm', clave, iv);
  const cifrado = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()]);
  return ['v1', iv, cifrador.getAuthTag(), cifrado]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.');
}

export interface Superadmin extends Cuenta {
  totp: string;
}

/**
 * Superadmin con su app autenticadora registrada y una sesión abierta en el navegador SIN 2FA en
 * los últimos 10 minutos (RN-SEG-11): la sesión se crea en la base con su cookie de refresh, como
 * la que dejó un ingreso anterior. La pantalla pide el token con POST /auth/refresh al cargar.
 * T-173 (#626): entra con una compañía ya elegida, la de `compania` (id de una empresa o aseguradora)
 * o, si falta, la de la semilla. Un enlace a un registro de otra cambia a esa.
 */
export async function superadminEnNavegador(page: Page, compania?: string): Promise<Superadmin> {
  const cuenta = await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' });
  const totp = Array.from(randomBytes(32), (b) =>
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.charAt(b % 32),
  ).join('');
  await bd().usuario.update({
    where: { id: cuenta.id },
    data: { totp_secreto: cifrarTotp(totp) },
  });
  const refresh = randomBytes(32).toString('base64url');
  const sesion = await bd().sesionAcceso.create({
    data: {
      usuario_id: cuenta.id,
      refresh_hash: createHash('sha256').update(refresh).digest('hex'),
      expira_en: new Date(Date.now() + 24 * 3_600_000),
    },
  });
  await bd().sesionAcceso.update({ where: { id: sesion.id }, data: { familia_id: sesion.id } });
  await page.context().addCookies([
    {
      name: 'novit_refresh',
      value: refresh,
      url: `${URL_WEB}/v1/auth`,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  const id =
    compania ??
    (await emifastSemilla()).aseguradora_id ??
    (await bd().aseguradora.findFirstOrThrow({ orderBy: { creado_en: 'asc' } })).id;
  const marca = (await conCompania(id))['X-Marca'];
  await page.addInitScript((clave) => {
    if (window.sessionStorage.getItem('novit-compania') === null) {
      window.sessionStorage.setItem('novit-compania', clave);
    }
  }, marca);
  return { ...cuenta, totp };
}

/** Claves de una integración, descifradas como lo hace la API (solo para verificar). */
export async function secretosDe(integracionId: string): Promise<{
  valores: Record<string, string>;
  anteriores: Record<string, { valor: string; vence_en: string }[]>;
}> {
  const f = await bd().integracion.findUniqueOrThrow({ where: { id: integracionId } });
  const bytes = Buffer.from(f.secretos_cifrados);
  if (bytes.length === 0) return { valores: {}, anteriores: {} };
  const clave = Buffer.from(CLAVE_CIFRADO_E2E, 'base64');
  const descifrador = createDecipheriv('aes-256-gcm', clave, bytes.subarray(1, 13));
  descifrador.setAAD(Buffer.from(`integracion:${integracionId}`, 'utf8'));
  descifrador.setAuthTag(bytes.subarray(13, 29));
  const datos = Buffer.concat([descifrador.update(bytes.subarray(29)), descifrador.final()]);
  return JSON.parse(datos.toString('utf8')) as Awaited<ReturnType<typeof secretosDe>>;
}

/** Guarda las claves de una integración cifradas como lo hace la API (para preparar datos). */
export async function guardarSecretosDe(
  integracionId: string,
  valores: Record<string, string>,
): Promise<void> {
  const iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', Buffer.from(CLAVE_CIFRADO_E2E, 'base64'), iv);
  cifrador.setAAD(Buffer.from(`integracion:${integracionId}`, 'utf8'));
  const datos = Buffer.concat([
    cifrador.update(JSON.stringify({ valores, anteriores: {} })),
    cifrador.final(),
  ]);
  const bytes = Buffer.concat([Buffer.from([1]), iv, cifrador.getAuthTag(), datos]);
  await bd().integracion.update({
    where: { id: integracionId },
    data: { secretos_cifrados: new Uint8Array(bytes) },
  });
}

export interface FilaIntegracion {
  id: string;
  aseguradora_id: string | null;
  activa: boolean;
  estado: string;
  config: unknown;
  secretos_cifrados: Uint8Array;
  ultima_prueba_en: Date | null;
  ultima_prueba_ok: boolean | null;
}

/** Fila de integración de la plataforma (correo, WhatsApp o token). */
export async function integracion(
  tipo: 'correo' | 'whatsapp' | 'token_2fa',
): Promise<FilaIntegracion> {
  return bd().integracion.findFirstOrThrow({ where: { tipo, aseguradora_id: null } });
}

/** La Emifast de FeSeguros que crea la semilla (la primera que existe). */
export async function emifastSemilla(): Promise<FilaIntegracion> {
  return bd().integracion.findFirstOrThrow({
    where: { tipo: 'emifast' },
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
  });
}

/** WhatsApp conectado con número verificado, claves y la plantilla de por vencer aprobada. */
export async function conectarWhatsappEnBase(): Promise<string> {
  const w = await integracion('whatsapp');
  await bd().integracion.update({
    where: { id: w.id },
    data: {
      activa: true,
      estado: 'conectada',
      config: { numero: '+51 1 640 2200', numero_id: '1234567890', numero_verificado: true },
    },
  });
  await guardarSecretosDe(w.id, {
    token_acceso: TOKEN_META,
    secreto_app: SECRETO_APP_META,
    token_verificacion: 'token-de-verificacion-e2e',
  });
  await bd().plantillaMensaje.update({
    where: { clave_canal: { clave: 'certificado_por_vencer', canal: 'whatsapp' } },
    data: { activa: true, meta_template: 'novit_certificado_por_vencer' },
  });
  return w.id;
}

/** Registros DNS simulados: por dominio, qué falta (p. ej. `{ dmarc: false }`). */
export async function publicarDns(
  registros: Record<string, { spf?: boolean; dkim?: boolean; dmarc?: boolean }>,
): Promise<void> {
  await writeFile(ARCHIVO_DNS, JSON.stringify(registros));
}

interface Respaldo {
  integraciones: {
    id: string;
    activa: boolean;
    estado: 'conectada' | 'requiere_revision' | 'desactivada';
    config: unknown;
    secretos_cifrados: Uint8Array<ArrayBuffer>;
    ultima_prueba_en: Date | null;
    ultima_prueba_ok: boolean | null;
  }[];
  plantillas: {
    clave: string;
    canal: 'correo' | 'whatsapp';
    activa: boolean;
    meta_template: string | null;
  }[];
}

/** Estado de las integraciones y de las plantillas de WhatsApp antes del escenario. */
export async function respaldarIntegraciones(): Promise<Respaldo> {
  return {
    integraciones: await bd().integracion.findMany({
      select: {
        id: true,
        activa: true,
        estado: true,
        config: true,
        secretos_cifrados: true,
        ultima_prueba_en: true,
        ultima_prueba_ok: true,
      },
    }),
    plantillas: await bd().plantillaMensaje.findMany({
      where: { canal: 'whatsapp' },
      select: { clave: true, canal: true, activa: true, meta_template: true },
    }),
  };
}

/** Deja las integraciones como estaban: otros escenarios cuentan con el correo y el token de siempre. */
export async function restaurarIntegraciones(r: Respaldo): Promise<void> {
  await publicarDns({});
  for (const f of r.integraciones) {
    await bd().integracionFlujo.deleteMany({ where: { integracion_id: f.id } });
    await bd().integracion.update({
      where: { id: f.id },
      data: {
        activa: f.activa,
        estado: f.estado,
        config: f.config as never,
        secretos_cifrados: f.secretos_cifrados,
        ultima_prueba_en: f.ultima_prueba_en,
        ultima_prueba_ok: f.ultima_prueba_ok,
      },
    });
  }
  for (const p of r.plantillas) {
    await bd().plantillaMensaje.update({
      where: { clave_canal: { clave: p.clave, canal: p.canal } },
      data: { activa: p.activa, meta_template: p.meta_template },
    });
  }
}
