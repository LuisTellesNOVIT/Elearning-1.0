/**
 * Pasos del SSO de acceso-y-seguridad.feature (T-56 #375): CP-SEG-14, CP-SEG-15 y CP-SEG-18
 * (RN-SEG-10, RN-SEG-04, RN-SEG-07; decisiones #99, #132 y #140).
 *
 * Microsoft y Google son el proveedor OIDC simulado (`casos/oidc-simulado.ts`), que levanta
 * `playwright.config.ts`. La navegación es completa en el navegador: la ida por
 * `/v1/auth/sso/{proveedor}` (mientras el login no muestre los botones, decisión #140, punto 5),
 * «Elige una cuenta» en el proveedor, la vuelta a `/ingresar/sso`, el código 2FA y el portal.
 *
 * Cada escenario crea su empresa con su conexión SSO para `andina.test`. Las demás empresas de
 * otros escenarios pueden tener la misma conexión: el dominio puede estar en varias (decisión #132)
 * y cada cuenta tiene un correo único.
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page, type Response } from '@playwright/test';
import {
  bd,
  cantidadCodigos2fa,
  crearCuenta,
  type Cuenta,
  ultimoCodigo2fa,
  URL_API,
} from '../datos-acceso.js';
import { crearConexionSso, type ProveedorSso, URL_OIDC, usuariosConCorreo } from '../datos-sso.js';
import { Cuando, Dado, Entonces } from './bdd.js';
import { cerrarSesionDesdeMenu } from '../menu-cuenta.js';

const MENSAJE_RN_SEG_10 = 'Tu cuenta no está registrada en esta empresa.';
const DOMINIO = 'andina.test';
const NOMBRE: Record<ProveedorSso, string> = { microsoft: 'Microsoft', google: 'Google' };

/** Paso con el texto exacto del .feature (sin expresiones de Cucumber: el texto trae «()» y «/»). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

/** Lo que los pasos de un escenario se pasan entre sí. */
interface Estado {
  empresa_id: string;
  cuenta: Cuenta;
  /** Correos con los que se intentó entrar (CP-SEG-14). */
  intentos: { email: string; pantalla: number; api: number; mensaje: string | undefined }[];
  /** Retorno del primer ingreso con Microsoft de CP-SEG-18, antes del código. */
  antes_del_codigo: {
    estado: number;
    destino: string;
    cookies: string[];
    sesiones: number;
    refresh: number;
  };
  /** CP-SEG-18: el código correcto llevó al Tablero. */
  tablero_con_codigo: boolean;
  /** CP-SEG-18: códigos 2FA enviados hasta el primer ingreso. */
  codigos_primera_vez: number;
  /** CP-SEG-18: la segunda vez, ¿se mostró el paso del código o se envió otro? */
  segunda_vez: { destino: string; pidio_codigo: boolean; codigos: number };
}

type Contexto = Map<string, unknown>;
function leer<K extends keyof Estado>(contexto: Contexto, clave: K): Estado[K] {
  if (!contexto.has(clave)) throw new Error(`El escenario no definió «${clave}».`);
  return contexto.get(clave) as Estado[K];
}

/**
 * Ida y vuelta en el navegador: abre `/v1/auth/sso/{proveedor}` en la web, elige la cuenta en el
 * proveedor simulado y espera la vuelta a `/ingresar/sso`. Devuelve la respuesta del retorno de la
 * API (302 o 303 a la web).
 */
async function pasarPorProveedor(
  page: Page,
  proveedor: ProveedorSso,
  email: string,
): Promise<Response> {
  await page.goto(`/v1/auth/sso/${proveedor}`);
  const raiz = `${URL_OIDC}/${proveedor}/autorizar?`.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  await expect(page).toHaveURL(new RegExp(`^${raiz}`));
  await expect(
    page.getByRole('heading', { level: 1, name: `${NOMBRE[proveedor]} (simulado)` }),
  ).toBeVisible();
  await page.getByLabel('Correo de la cuenta').fill(email);
  const retorno = page.waitForResponse((r) =>
    new URL(r.url()).pathname.endsWith(`/v1/auth/sso/${proveedor}/retorno`),
  );
  await page.getByRole('button', { name: 'Continuar' }).click();
  return retorno;
}

/** Galletas `nombre=valor` de un Set-Cookie (sin atributos). */
function galletas(r: globalThis.Response): string[] {
  return r.headers.getSetCookie().map((l) => l.split(';')[0] ?? '');
}

/**
 * Ida y vuelta como cliente de la API (no un navegador): el retorno responde el error en JSON
 * (decisión #140). Sigue las mismas redirecciones que el navegador, con el estado en su cookie.
 */
async function pasarComoCliente(
  proveedor: ProveedorSso,
  email: string,
): Promise<{ estado: number; mensaje: string | undefined }> {
  const ida = await fetch(`${URL_API}/v1/auth/sso/${proveedor}`, { redirect: 'manual' });
  expect(ida.status).toBe(302);
  const cookie = galletas(ida).join('; ');
  const autorizar = new URL(ida.headers.get('location') ?? '');
  const formulario = new URLSearchParams(autorizar.searchParams);
  formulario.set('email', email);
  const eleccion = await fetch(`${autorizar.origin}${autorizar.pathname}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: formulario.toString(),
    redirect: 'manual',
  });
  expect(eleccion.status).toBe(302);
  const retorno = await fetch(eleccion.headers.get('location') ?? '', {
    headers: { cookie, accept: 'application/json' },
    redirect: 'manual',
  });
  const cuerpo = (await retorno.json()) as { error?: { mensaje?: string } };
  return { estado: retorno.status, mensaje: cuerpo.error?.mensaje };
}

const sesionesDe = (usuarioId: string) =>
  bd().sesionAcceso.count({ where: { usuario_id: usuarioId } });

// ── CP-SEG-14 ────────────────────────────────────────────────────────────────

Dado(
  exacto('Empresa Andina con conexión Microsoft activa y dominio_permitido = andina.test'),
  async ({ contexto }) => {
    const andina = await crearCuenta('admin_empresa');
    if (andina.empresa_id === null) throw new Error('La cuenta no tiene empresa.');
    await crearConexionSso(andina.empresa_id, 'microsoft', DOMINIO);
    contexto.set('empresa_id', andina.empresa_id);
    contexto.set('intentos', []);
  },
);

async function intentar(page: Page, contexto: Contexto, email: string): Promise<void> {
  const retorno = await pasarPorProveedor(page, 'microsoft', email);
  // En el navegador, el rechazo vuelve a la web con el código del error (#139, decisión #140).
  await expect(page).toHaveURL(/\/ingresar\/sso$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No pudimos iniciar tu sesión');
  await expect(page.getByText(MENSAJE_RN_SEG_10)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Volver a ingresar' })).toBeVisible();
  const cliente = await pasarComoCliente('microsoft', email);
  leer(contexto, 'intentos').push({
    email,
    pantalla: retorno.status(),
    api: cliente.estado,
    mensaje: cliente.mensaje,
  });
}

Cuando(
  exacto('Ingresa con Microsoft usando una cuenta @otraempresa.pe'),
  async ({ page, contexto }) => {
    await intentar(page, contexto, `rosa.quispe.${randomUUID().slice(0, 8)}@otraempresa.pe`);
  },
);

Cuando(
  exacto('Ingresa con Microsoft usando nuevo@andina.test, que no existe en la empresa'),
  async ({ page, contexto }) => {
    expect(await usuariosConCorreo('nuevo@andina.test')).toBe(0);
    await intentar(page, contexto, 'nuevo@andina.test');
  },
);

Entonces(
  exacto('Las dos veces responde 403 «Tu cuenta no está registrada en esta empresa.»'),
  ({ contexto }) => {
    const intentos = leer(contexto, 'intentos');
    expect(intentos).toHaveLength(2);
    for (const intento of intentos) {
      // El navegador recibe 303 a /ingresar/sso#error=SIN_PERMISO; un cliente, el 403 en JSON.
      expect(intento.pantalla, intento.email).toBe(303);
      expect(intento.api, intento.email).toBe(403);
      expect(intento.mensaje, intento.email).toBe(MENSAJE_RN_SEG_10);
    }
  },
);

Entonces(exacto('No se crea ningún usuario'), async ({ contexto }) => {
  for (const { email } of leer(contexto, 'intentos')) {
    expect(await usuariosConCorreo(email), email).toBe(0);
  }
  expect(await bd().usuario.count({ where: { empresa_id: leer(contexto, 'empresa_id') } })).toBe(1);
});

// ── CP-SEG-15 ────────────────────────────────────────────────────────────────

Dado(
  exacto(
    'un trabajador activo con correo @andina.test y la conexión Google de su empresa activa para ese dominio',
  ),
  async ({ contexto }) => {
    const cuenta = await crearCuenta('trabajador', { nombres: 'Juan', apellido: 'Pérez' });
    if (cuenta.empresa_id === null) throw new Error('La cuenta no tiene empresa.');
    expect(cuenta.email.endsWith(`@${DOMINIO}`)).toBe(true);
    await crearConexionSso(cuenta.empresa_id, 'google', DOMINIO);
    contexto.set('cuenta', cuenta);
  },
);

Cuando(exacto('Pulsa «Google» e inicia sesión con ese correo'), async ({ page, contexto }) => {
  const retorno = await pasarPorProveedor(page, 'google', leer(contexto, 'cuenta').email);
  // Sin 2FA (RN-SEG-04): la sesión queda en la cookie del refresh y nada viaja en la URL.
  expect(retorno.status()).toBe(302);
  expect(retorno.headers().location).toMatch(/\/ingresar\/sso$/);
});

Entonces(exacto('Entra a su Inicio con su cuenta existente'), async ({ page, contexto }) => {
  await expect(page).toHaveURL(/\/inicio$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Inicio' })).toBeVisible();
  const cuenta = leer(contexto, 'cuenta');
  // El ingreso quedó auditado en su cuenta, como ingreso con Google (RN-SEG-12).
  const ingreso = await bd().registroAuditoria.findFirst({
    where: { usuario_id: cuenta.id, accion: 'login', entidad: 'usuario' },
    orderBy: { creado_en: 'desc' },
  });
  expect(ingreso?.despues).toMatchObject({ metodo: 'sso', proveedor: 'google' });
  // Un solo inicio de sesión: una familia de sesiones (la web ya rotó el refresh, #143).
  const sesiones = await bd().sesionAcceso.findMany({
    where: { usuario_id: cuenta.id },
    select: { familia_id: true },
  });
  expect(new Set(sesiones.map((x) => x.familia_id)).size).toBe(1);
});

Entonces(exacto('No se crea otro usuario'), async ({ contexto }) => {
  const cuenta = leer(contexto, 'cuenta');
  const usuarios = await bd().usuario.findMany({ where: { email: cuenta.email } });
  expect(usuarios.map((u) => u.id)).toEqual([cuenta.id]);
});

// ── CP-SEG-18 ────────────────────────────────────────────────────────────────

Dado(
  exacto(
    'María Fuentes (admin_empresa) con la conexión Microsoft de su empresa activa y sin dispositivo recordado',
  ),
  async ({ contexto }) => {
    const cuenta = await crearCuenta('admin_empresa', { nombres: 'María', apellido: 'Fuentes' });
    if (cuenta.empresa_id === null) throw new Error('La cuenta no tiene empresa.');
    await crearConexionSso(cuenta.empresa_id, 'microsoft', DOMINIO);
    expect(await bd().dispositivoConfiable.count({ where: { usuario_id: cuenta.id } })).toBe(0);
    contexto.set('cuenta', cuenta);
  },
);

Cuando(exacto('Ingresa con Microsoft'), async ({ page, contexto }) => {
  const cuenta = leer(contexto, 'cuenta');
  const retorno = await pasarPorProveedor(page, 'microsoft', cuenta.email);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Verificación en dos pasos');
  await expect(page.getByLabel('Código de verificación')).toBeVisible();
  // Lo que hay antes de escribir el código (decisión #99): se revisa en «Entonces».
  const refresh = (await page.context().cookies()).filter((c) => c.name === 'novit_refresh');
  contexto.set('antes_del_codigo', {
    estado: retorno.status(),
    destino: retorno.headers().location ?? '',
    cookies: (await retorno.headersArray())
      .filter((h) => h.name.toLowerCase() === 'set-cookie')
      .map((h) => h.value.split(';')[0] ?? ''),
    sesiones: await sesionesDe(cuenta.id),
    refresh: refresh.length,
  });
});

Cuando(
  exacto('Escribe el código de 6 dígitos que recibe por correo y marca «Recordar dispositivo»'),
  async ({ page, contexto }) => {
    const cuenta = leer(contexto, 'cuenta');
    const codigo = await ultimoCodigo2fa(cuenta.email);
    expect(codigo).toMatch(/^\d{6}$/);
    await page.getByLabel('Código de verificación').fill(codigo);
    await page.getByLabel('Recordar este dispositivo por 30 días').check();
    const verificar = page.waitForResponse((r) => r.url().endsWith('/v1/auth/2fa/verificar'));
    await page.getByRole('button', { name: 'Verificar' }).click();
    expect((await verificar).status()).toBe(200);
    await expect(page).toHaveURL(/\/admin\/tablero$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Tablero de control' })).toBeVisible();
    contexto.set('tablero_con_codigo', true);
    contexto.set('codigos_primera_vez', await cantidadCodigos2fa(cuenta.email));
    // RN-SEG-07: el dispositivo quedó recordado.
    expect(
      await bd().dispositivoConfiable.count({
        where: { usuario_id: cuenta.id, expira_en: { gt: new Date() } },
      }),
    ).toBe(1);
  },
);

Cuando(
  exacto('Cierra sesión e ingresa otra vez con Microsoft desde el mismo navegador'),
  async ({ page, contexto }) => {
    await cerrarSesionDesdeMenu(page);
    await expect(page).toHaveURL(/\/ingresar$/);
    const { email } = leer(contexto, 'cuenta');
    const retorno = await pasarPorProveedor(page, 'microsoft', email);
    await expect(page).toHaveURL(/\/admin\/tablero$/);
    contexto.set('segunda_vez', {
      destino: retorno.headers().location ?? '',
      pidio_codigo: (await page.getByLabel('Código de verificación').count()) > 0,
      codigos: await cantidadCodigos2fa(email),
    });
  },
);

Entonces(
  exacto('Después de Microsoft no recibe tokens hasta escribir el código'),
  ({ contexto }) => {
    const antes = leer(contexto, 'antes_del_codigo');
    expect(antes.estado).toBe(302);
    // La web recibe solo el desafío en el fragmento; ningún token viaja en la URL.
    const destino = new URL(antes.destino);
    expect(destino.pathname).toBe('/ingresar/sso');
    expect(destino.search).toBe('');
    const fragmento = new URLSearchParams(destino.hash.slice(1));
    expect([...fragmento.keys()].sort()).toEqual(['canal', 'desafio']);
    expect(fragmento.get('canal')).toBe('correo');
    // Ni la cookie del refresh ni una sesión antes del código.
    expect(
      antes.cookies.filter((c) => c.startsWith('novit_refresh=') && c !== 'novit_refresh='),
    ).toEqual([]);
    expect(antes.refresh).toBe(0);
    expect(antes.sesiones).toBe(0);
    expect(leer(contexto, 'tablero_con_codigo')).toBe(true);
  },
);

Entonces(exacto('La segunda vez no pide código'), async ({ page, contexto }) => {
  const segunda = leer(contexto, 'segunda_vez');
  // RN-SEG-07: con el dispositivo recordado, el retorno ya trae la sesión (sin desafío).
  expect(new URL(segunda.destino).hash).toBe('');
  expect(segunda.pidio_codigo).toBe(false);
  await expect(page).toHaveURL(/\/admin\/tablero$/);
  await expect(page.getByLabel('Código de verificación')).toHaveCount(0);
  // Tampoco se envió otro código por correo.
  expect(segunda.codigos).toBe(leer(contexto, 'codigos_primera_vez'));
});
