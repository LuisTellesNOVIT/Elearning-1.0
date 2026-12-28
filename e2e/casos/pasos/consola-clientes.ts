/**
 * HU-S01 · Consola de clientes (#90): CP-ORG-01, 02, 10, 11 y 15 a 19 de
 * organizacion-y-empresas.feature (P-136 #257, P-156 #320, P-160 #330).
 *
 * Cada escenario crea su propia aseguradora «FeSeguros S.A.» con `crearAndina` y su admin de
 * aseguradora: la base de la e2e es compartida y el alcance del AA es su aseguradora (RN-ORG-02).
 * El superadmin ve todas las empresas de la base, así que sus comprobaciones buscan por RUC.
 *
 * CP-ORG-02 usa el RUC del caso (20512345671): si ya existe de otra ejecución, el «Dado» lo reutiliza.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { expect, type Page, type Response } from '@playwright/test';
import {
  adminDeAseguradora,
  aseguradoraEnNavegador,
  type CuentaAseguradora,
  tokenAseguradora,
} from '../datos-aseguradora.js';
import {
  conCompania,
  api,
  codigoTotp,
  correosDe,
  crearCuenta,
  type RespuestaApi,
  tokenDe,
} from '../datos-acceso.js';
import { superadminEnNavegador } from '../datos-integraciones.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario, dniAleatorio } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const RUTA = '/consola/clientes';
const MENSAJE_RUC = 'El RUC no es válido.';
const MENSAJE_RUC_DUPLICADO = 'Ya existe una empresa con ese RUC.';
const MENSAJE_CON_ADMIN = 'La empresa ya tiene un admin.';

/** Paso con el texto exacto del .feature (el texto trae «.», «%», «/» y «»»). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Llamada {
  estado: number;
  cuerpo: Record<string, unknown>;
}

interface Persona {
  id: string;
  empresa: string;
  dni: string;
  email: string;
  pin?: string;
}

interface Estado {
  aseguradora?: string;
  aa?: CuentaAseguradora;
  tokenAa?: string;
  superadmin?: { id: string; token: string };
  rucs?: string[];
  intentos?: Llamada[];
  rucCaso?: string;
  duplicado?: Llamada;
  sinAdmin?: Llamada;
  rucCompleto?: string;
  correoAdmin?: string;
  empresa?: string;
  otraEmpresa?: string;
  adminEmpresa?: string;
  trabajador?: { email: string };
  llamadas?: Record<string, Llamada>;
  listaAa?: { datos: { id: string }[] };
  estadoTrasSinMotivo?: string;
  conAdmin?: string;
  boton?: Record<string, boolean>;
  persona?: { email: string; dni: string; id?: string; estadoAlNombrar?: string };
  personas?: Record<'rosa' | 'juan' | 'carla', Persona>;
  nombrados?: Record<string, Llamada>;
  activados?: Record<string, Llamada>;
}

const estado = (mundo: Mundo) => mundo as unknown as Estado;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

/** RUC de 11 dígitos con su dígito verificador (RN-ORG-01), único por ejecución. */
function rucValido(): string {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const base = `20${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
  const suma = pesos.reduce((s, p, i) => s + p * Number(base.charAt(i)), 0);
  const resto = 11 - (suma % 11);
  return `${base}${resto === 10 ? 0 : resto === 11 ? 1 : resto}`;
}

const llamada = (r: RespuestaApi): Llamada => ({ estado: r.estado, cuerpo: r.cuerpo });
const error = (l: Llamada) => (l.cuerpo.error ?? {}) as { codigo?: string; mensaje?: string };

/** Aseguradora nueva con Empresa Andina y su admin de aseguradora con token. */
async function aseguradoraConAndina(mundo: Mundo): Promise<string> {
  const e = estado(mundo);
  const andina = await crearAndina();
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
    where: { id: andina.empresa },
    select: { aseguradora_id: true },
  });
  e.aseguradora = aseguradora_id;
  e.empresa = andina.empresa;
  e.aa = await adminDeAseguradora(aseguradora_id, 'Lucía');
  e.tokenAa = await tokenAseguradora(e.aa);
  return andina.empresa;
}

/** Token del superadmin con su app autenticadora (decisión #7). */
async function superadmin(mundo: Mundo, page?: Page): Promise<{ id: string; token: string }> {
  const e = estado(mundo);
  if (e.superadmin !== undefined) return e.superadmin;
  let cuenta: { id: string; email: string; password: string; totp?: string };
  if (page !== undefined) {
    cuenta = await superadminEnNavegador(page, e.empresa);
  } else {
    cuenta = await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' });
  }
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: cuenta.email, clave: cuenta.password },
  });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
  const secreto =
    cuenta.totp ?? (login.cuerpo.registro_app as { secreto: string } | undefined)?.secreto ?? '';
  const v = await api('POST', '/auth/2fa/verificar', {
    cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: codigoTotp(secreto) },
  });
  expect(v.estado, JSON.stringify(v.cuerpo)).toBe(200);
  e.superadmin = { id: cuenta.id, token: String(v.cuerpo.access_token) };
  return e.superadmin;
}

async function abrirClientes(page: Page): Promise<Response> {
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => /\/v1\/empresas(\?|$)/.test(r.url()) && r.request().method() === 'GET',
    ),
    page.goto(RUTA),
  ]);
  await expect(page.getByRole('heading', { name: 'Clientes', level: 1 })).toBeVisible();
  return respuesta;
}

async function abrirDetalle(page: Page, empresa: string): Promise<void> {
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith(`/v1/empresas/${empresa}`) && r.request().method() === 'GET',
    ),
    page.goto(`${RUTA}/${empresa}`),
  ]);
  expect(respuesta.status()).toBe(200);
  await expect(page.getByRole('link', { name: '← Volver a Clientes' })).toBeVisible();
}

/** Llena el formulario «Crear cliente» y lo envía; devuelve la respuesta de POST /v1/empresas. */
async function guardarCliente(
  page: Page,
  d: { ruc: string; email?: string; dni?: string },
): Promise<Llamada> {
  const formulario = page.getByRole('form', { name: 'Crear cliente' });
  await formulario.getByLabel('RUC').fill(d.ruc);
  await formulario.getByLabel('Razón social').fill('Constructora Los Andes S.A.C.');
  await formulario.getByLabel('Rubro').selectOption('construccion');
  await formulario.getByLabel('Número de documento').fill(d.dni ?? dniAleatorio());
  await formulario.getByLabel('Nombres').fill('Patricia');
  await formulario.getByLabel('Apellido paterno').fill('Huamán');
  await formulario.getByLabel('Correo').fill(d.email ?? correoUnico('patricia.huaman'));
  const [r] = await Promise.all([
    page.waitForResponse((x) => /\/v1\/empresas$/.test(x.url()) && x.request().method() === 'POST'),
    formulario.getByRole('button', { name: 'Crear cliente' }).click(),
  ]);
  return { estado: r.status(), cuerpo: (await r.json()) as Record<string, unknown> };
}

const datosAdmin = (o: Record<string, unknown> = {}) => ({
  tipo_documento: 'dni',
  nro_documento: dniAleatorio(),
  nombres: 'Patricia',
  apellido_paterno: 'Huamán',
  email: correoUnico('patricia.huaman'),
  ...o,
});

/** Token del enlace de invitación del último correo de `email` (/activar/{token}). */
async function enlaceInvitacion(email: string): Promise<string> {
  let token: string | undefined;
  await expect
    .poll(async () => {
      const lista = (await correosDe(email)).filter((m) => /\/activar\/[\w-]+/.test(m.texto));
      token = /\/activar\/([\w-]+)/.exec(lista.at(-1)?.texto ?? '')?.[1];
      return token !== undefined;
    })
    .toBe(true);
  return token ?? '';
}

async function rolesDe(usuario: string): Promise<string[]> {
  const filas = await bd().usuarioRol.findMany({
    where: { usuario_id: usuario },
    include: { rol: { select: { clave: true } } },
  });
  return filas.map((f) => f.rol.clave).sort();
}

async function plantillasEnviadas(usuario: string): Promise<string[]> {
  const filas = await bd().envioMensaje.findMany({
    where: { usuario_id: usuario },
    include: { plantilla: { select: { clave: true } } },
  });
  return filas.map((f) => f.plantilla.clave);
}

/** Empresa de la aseguradora del escenario, como la crea Emifast, sin admin. */
async function empresaSinAdmin(aseguradora: string, nombre: string): Promise<string> {
  const empresa = await bd().empresa.create({
    data: {
      aseguradora_id: aseguradora,
      razon_social: nombre,
      ruc: rucValido(),
      rubro: 'construccion',
      origen: 'emifast',
      estado: 'activa',
    },
  });
  // Emifast crea la empresa con su póliza vigente y su enlace de activación: el Kit de arranque
  // (RN-ACT-16) lleva ese enlace y sale al aceptar la invitación del admin.
  const dia = (d: number) => {
    const hoy = new Date();
    return new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + d));
  };
  const poliza = await bd().polizaSctr.create({
    data: {
      empresa_id: empresa.id,
      numero: `SCTR-E2E-${randomUUID().slice(0, 8).toUpperCase()}`,
      vigencia_desde: dia(-30),
      vigencia_hasta: dia(300),
      estado: 'vigente',
      trabajadores_planilla: 0,
    },
  });
  const codigo = `CLI-${randomUUID().slice(0, 8).toUpperCase()}`;
  await bd().enlaceActivacion.create({
    data: {
      empresa_id: empresa.id,
      poliza_id: poliza.id,
      codigo,
      url: `https://escuela.e2e.test/a/${codigo}`,
      qr_png_key: `qr/${codigo}.png`,
      activo: true,
    },
  });
  return empresa.id;
}

// ── CP-ORG-01 y CP-ORG-10 · Formulario de alta manual ───────────────────────

Dado('el formulario de alta manual de empresa', async ({ page, mundo }) => {
  await aseguradoraConAndina(mundo);
  await aseguradoraEnNavegador(page, exigir(estado(mundo).aa, 'el admin de aseguradora'));
  await abrirClientes(page);
  await page.getByRole('button', { name: '+ Crear cliente' }).click();
  await expect(page.getByRole('heading', { name: 'Crear cliente' })).toBeVisible();
});

const intentoRuc = async (page: Page, mundo: Mundo, ruc: string) => {
  const e = estado(mundo);
  (e.rucs ??= []).push(ruc);
  (e.intentos ??= []).push(await guardarCliente(page, { ruc }));
  await expect(
    page.getByRole('form', { name: 'Crear cliente' }).getByText(MENSAJE_RUC),
  ).toBeVisible();
};

Cuando(exacto('Guarda una empresa con RUC 2051234567 (10 dígitos)'), ({ page, mundo }) =>
  intentoRuc(page, mundo, '2051234567'),
);
Cuando(exacto('Repite con 15512345678 (no empieza con 10 ni 20)'), ({ page, mundo }) =>
  intentoRuc(page, mundo, '15512345678'),
);
Cuando(exacto('Repite con 20512345678 (dígito verificador incorrecto)'), ({ page, mundo }) =>
  intentoRuc(page, mundo, '20512345678'),
);

Entonces(exacto(`Las tres veces responde 422 «${MENSAJE_RUC}»`), ({ mundo }) => {
  const intentos = exigir(estado(mundo).intentos, 'los intentos');
  expect(intentos).toHaveLength(3);
  for (const i of intentos) {
    expect(i.estado).toBe(422);
    expect(error(i).codigo).toBe('VALIDACION');
    const campos = (error(i) as { fields?: { campo: string; mensaje: string }[] }).fields ?? [];
    expect(campos).toContainEqual(expect.objectContaining({ campo: 'ruc', mensaje: MENSAJE_RUC }));
  }
});

Entonces('No se crea ninguna empresa', async ({ mundo }) => {
  const e = estado(mundo);
  expect(await bd().empresa.count({ where: { ruc: { in: exigir(e.rucs, 'los RUC') } } })).toBe(0);
  expect(await bd().empresa.count({ where: { aseguradora_id: e.aseguradora } })).toBe(1);
});

Cuando('Guarda sin los datos del admin inicial', async ({ mundo }) => {
  const e = estado(mundo);
  e.rucCompleto = rucValido();
  e.sinAdmin = llamada(
    await api('POST', '/empresas', {
      token: exigir(e.tokenAa, 'el token del AA'),
      cuerpo: {
        ruc: e.rucCompleto,
        razon_social: 'Constructora Los Andes S.A.C.',
        rubro: 'construccion',
      },
    }),
  );
});

Cuando('Guarda con los datos completos', async ({ page, mundo }) => {
  const e = estado(mundo);
  e.correoAdmin = correoUnico('patricia.huaman');
  const r = await guardarCliente(page, {
    ruc: exigir(e.rucCompleto, 'el RUC'),
    email: e.correoAdmin,
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  await expect(page.getByText('Cliente creado')).toBeVisible();
});

Entonces('Sin admin responde 422 VALIDACION y no se crea la empresa', ({ mundo }) => {
  const r = exigir(estado(mundo).sinAdmin, 'el alta sin admin');
  expect(r.estado).toBe(422);
  expect(error(r).codigo).toBe('VALIDACION');
});

Entonces('Con los datos se crea la empresa, con origen manual', async ({ mundo }) => {
  const e = estado(mundo);
  const empresas = await bd().empresa.findMany({ where: { ruc: e.rucCompleto } });
  expect(empresas).toHaveLength(1);
  expect(empresas[0]).toMatchObject({
    origen: 'manual',
    estado: 'activa',
    aseguradora_id: e.aseguradora,
  });
});

Entonces('Su admin queda invitado y recibe el enlace por correo', async ({ mundo }) => {
  const e = estado(mundo);
  const empresa = await bd().empresa.findFirstOrThrow({ where: { ruc: e.rucCompleto } });
  const admin = await bd().usuario.findFirstOrThrow({
    where: { empresa_id: empresa.id, email: e.correoAdmin },
  });
  expect(admin.estado).toBe('invitado');
  expect(await rolesDe(admin.id)).toEqual(['admin_empresa']);
  expect(await enlaceInvitacion(exigir(e.correoAdmin, 'el correo'))).not.toBe('');
});

// ── CP-ORG-02 · RUC repetido en la plataforma ───────────────────────────────

Dado('existe una empresa con RUC 20512345671 en otra aseguradora', async ({ mundo }) => {
  const e = estado(mundo);
  e.rucCaso = '20512345671';
  const existe = await bd().empresa.findFirst({ where: { ruc: e.rucCaso } });
  if (existe === null) {
    const otra = await crearAndina();
    await bd().empresa.update({ where: { id: otra.empresa }, data: { ruc: e.rucCaso } });
  }
  await aseguradoraConAndina(mundo);
});

Cuando('Crea una empresa con RUC 20512345671', async ({ mundo }) => {
  const e = estado(mundo);
  e.duplicado = llamada(
    await api('POST', '/empresas', {
      token: exigir(e.tokenAa, 'el token del AA'),
      cuerpo: {
        ruc: e.rucCaso,
        razon_social: 'Constructora Los Andes S.A.C.',
        rubro: 'construccion',
        admin: datosAdmin(),
      },
    }),
  );
});

Entonces(exacto(`Responde 409 «${MENSAJE_RUC_DUPLICADO}»`), ({ mundo }) => {
  const r = exigir(estado(mundo).duplicado, 'la respuesta');
  expect(r.estado).toBe(409);
  expect(error(r).mensaje).toBe(MENSAJE_RUC_DUPLICADO);
});

Entonces('No se crea la empresa', async ({ mundo }) => {
  const e = estado(mundo);
  expect(await bd().empresa.count({ where: { ruc: e.rucCaso } })).toBe(1);
  expect(await bd().empresa.count({ where: { aseguradora_id: e.aseguradora } })).toBe(1);
});

// ── CP-ORG-11 · Solo el superadmin suspende empresas ────────────────────────

Dado('una empresa activa de FeSeguros', async ({ mundo }) => {
  await aseguradoraConAndina(mundo);
});

Cuando('El admin de aseguradora intenta suspenderla', async ({ mundo }) => {
  const e = estado(mundo);
  (e.llamadas ??= {}).aa = llamada(
    await api('POST', `/empresas/${exigir(e.empresa, 'la empresa')}/suspender`, {
      token: exigir(e.tokenAa, 'el token del AA'),
      cuerpo: { accion: 'suspender', motivo: 'Solicitud del cliente' },
    }),
  );
});

Cuando('El superadmin la suspende y luego la reactiva', async ({ mundo }) => {
  const e = estado(mundo);
  const { token } = await superadmin(mundo);
  const ruta = `/empresas/${exigir(e.empresa, 'la empresa')}/suspender`;
  const llamadas = (e.llamadas ??= {});
  llamadas.suspender = llamada(
    await api('POST', ruta, {
      token,
      cuerpo: { accion: 'suspender', motivo: 'Solicitud del cliente' },
    }),
  );
  llamadas.reactivar = llamada(await api('POST', ruta, { token, cuerpo: { accion: 'reactivar' } }));
});

Entonces('El admin de aseguradora recibe 403', ({ mundo }) => {
  const r = exigir(estado(mundo).llamadas?.aa, 'la llamada del AA');
  expect(r.estado).toBe(403);
  expect(error(r).codigo).toBe('SIN_PERMISO');
});

Entonces('El superadmin puede suspenderla y reactivarla', async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.llamadas?.suspender).toMatchObject({ estado: 200, cuerpo: { estado: 'suspendida' } });
  expect(e.llamadas?.reactivar).toMatchObject({ estado: 200, cuerpo: { estado: 'activa' } });
  const empresa = await bd().empresa.findUniqueOrThrow({ where: { id: e.empresa } });
  expect(empresa.estado).toBe('activa');
});

// ── CP-ORG-15 · Cada aseguradora ve solo sus clientes ───────────────────────

Dado('FeSeguros con Empresa Andina y otra aseguradora con una empresa', async ({ mundo }) => {
  const e = estado(mundo);
  const andina = await aseguradoraConAndina(mundo);
  const otra = await crearAndina();
  await bd().empresa.update({
    where: { id: otra.empresa },
    data: { razon_social: 'Minera del Sur S.A.' },
  });
  e.otraEmpresa = otra.empresa;
  e.adminEmpresa = await crearUsuario(andina, {
    nombres: 'Mónica',
    paterno: 'Salazar',
    email: correoUnico('monica.salazar'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }],
  });
});

Cuando(
  'Un admin de FeSeguros abre Clientes y pide el detalle de la empresa de la otra aseguradora por su id',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    await aseguradoraEnNavegador(page, exigir(e.aa, 'el AA'));
    const respuesta = await abrirClientes(page);
    expect(respuesta.status()).toBe(200);
    e.listaAa = (await respuesta.json()) as { datos: { id: string }[] };
    await expect(page.getByRole('link', { name: 'Empresa Andina S.A.C.' })).toBeVisible();
    (e.llamadas ??= {}).otra = llamada(
      await api('GET', `/empresas/${exigir(e.otraEmpresa, 'la otra empresa')}`, {
        token: exigir(e.tokenAa, 'el token del AA'),
      }),
    );
  },
);

Cuando(exacto('Un admin_empresa de Andina pide GET /v1/empresas'), async ({ mundo }) => {
  const e = estado(mundo);
  (e.llamadas ??= {}).adminEmpresa = llamada(
    await api('GET', '/empresas', {
      token: await tokenDe(exigir(e.adminEmpresa, 'el admin de empresa')),
    }),
  );
});

Entonces(
  'El admin de FeSeguros ve solo Andina y la otra empresa responde 404 NO_ENCONTRADO',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    expect(exigir(e.listaAa, 'la lista').datos.map((d) => d.id)).toEqual([e.empresa]);
    await expect(page.getByText('Minera del Sur S.A.')).toHaveCount(0);
    const otra = exigir(e.llamadas?.otra, 'el detalle de la otra');
    expect(otra.estado).toBe(404);
    expect(error(otra).codigo).toBe('NO_ENCONTRADO');
  },
);

Entonces('El admin_empresa recibe 403 SIN_PERMISO', ({ mundo }) => {
  const r = exigir(estado(mundo).llamadas?.adminEmpresa, 'la llamada del admin de empresa');
  expect(r.estado).toBe(403);
  expect(error(r).codigo).toBe('SIN_PERMISO');
});

Entonces('El superadmin ve las dos empresas', async ({ mundo }) => {
  const e = estado(mundo);
  const { token } = await superadmin(mundo);
  for (const id of [exigir(e.empresa, 'Andina'), exigir(e.otraEmpresa, 'la otra')]) {
    const { ruc } = await bd().empresa.findUniqueOrThrow({ where: { id }, select: { ruc: true } });
    const r = await api('GET', `/empresas?q=${ruc}`, {
      token,
      cabeceras: await conCompania(id),
    });
    expect(r.estado).toBe(200);
    expect((r.cuerpo.datos as { id: string }[]).map((d) => d.id)).toEqual([id]);
  }
});

// ── CP-ORG-16 · Indicadores de uso y cumplimiento de la consola ─────────────

Dado(
  'Empresa Andina con 48 usuarios activos, de los cuales 30 ingresaron en los últimos 30 días',
  async ({ mundo }) => {
    const e = estado(mundo);
    const andina = await crearAndina();
    const sufijo = randomUUID().slice(0, 6).toUpperCase();
    // Solo María, la trabajadora de crearAndina, ya está: se completan 48 cuentas activas.
    await bd().empresa.update({
      where: { id: andina.empresa },
      data: { razon_social: `Empresa Andina ${sufijo} S.A.C.`, origen: 'emifast' },
    });
    const ya = await bd().usuario.count({
      where: { empresa_id: andina.empresa, estado: { not: 'inactivo' }, eliminado_en: null },
    });
    const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000);
    await bd().usuario.updateMany({
      where: { empresa_id: andina.empresa },
      data: { ultimo_acceso: hace(2) },
    });
    await bd().usuario.createMany({
      data: Array.from({ length: 48 - ya }, (_, i) => ({
        empresa_id: andina.empresa,
        tipo_documento: 'dni' as const,
        nro_documento: dniAleatorio(),
        nombres: `Trabajador ${String(i + 1)}`,
        apellido_paterno: 'Quispe',
        estado: 'activo' as const,
        origen: 'emifast' as const,
        debe_cambiar_password: false,
        ultimo_acceso: i < 30 - ya ? hace(5) : i < 40 ? hace(45) : null,
      })),
    });
    e.empresa = andina.empresa;
  },
);

Cuando('El superadmin abre Clientes', async ({ page, mundo }) => {
  await superadmin(mundo, page);
  const r = await abrirClientes(page);
  expect(r.status()).toBe(200);
});

Cuando(
  'Filtra por origen emifast y busca «andina» sin tilde ni mayúsculas',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    await page.getByLabel('Origen').selectOption('emifast');
    const busqueda = page.getByRole('searchbox', { name: 'Buscar' });
    await busqueda.fill('andina');
    const [r] = await Promise.all([
      page.waitForResponse(
        (x) => x.url().includes('/v1/empresas?') && x.url().includes('q=andina'),
      ),
      page.getByRole('button', { name: 'Buscar', exact: true }).click(),
    ]);
    (e.llamadas ??= {}).filtro = {
      estado: r.status(),
      cuerpo: (await r.json()) as Record<string, unknown>,
    };
    // La base compartida tiene muchas «Andina»: la fila del escenario se busca por su nombre.
    const { razon_social } = await bd().empresa.findUniqueOrThrow({
      where: { id: exigir(e.empresa, 'la empresa') },
    });
    await busqueda.fill(razon_social.toLowerCase());
    await Promise.all([
      page.waitForResponse((x) => x.url().includes('/v1/empresas?') && x.url().includes('q=')),
      page.getByRole('button', { name: 'Buscar', exact: true }).click(),
    ]);
  },
);

Entonces(
  exacto(
    'La fila de Andina muestra 48 usuarios activos, 63 % de ingreso en 30 días y el mismo % de cumplimiento que GET /v1/tablero',
  ),
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const { token } = await superadmin(mundo);
    const empresa = exigir(e.empresa, 'la empresa');
    const datos = await bd().empresa.findUniqueOrThrow({ where: { id: empresa } });
    const ruc = exigir(datos.ruc ?? undefined, 'el RUC');
    const lista = await api('GET', `/empresas?q=${ruc}`, {
      token,
      cabeceras: await conCompania(empresa),
    });
    const fila = (lista.cuerpo.datos as Record<string, unknown>[])[0];
    expect(fila).toMatchObject({ id: empresa, usuarios_activos: 48, porcentaje_ingreso_30d: 63 });
    const tablero = await api('GET', `/tablero?empresa_id=${empresa}`, { token });
    expect(tablero.estado).toBe(200);
    const cumplimiento = (tablero.cuerpo.cumplimiento as { porcentaje: number | null }).porcentaje;
    expect(fila?.porcentaje_cumplimiento).toBe(cumplimiento);
    const celda = page.getByRole('row').filter({ hasText: ruc });
    await expect(celda.getByRole('cell', { name: '48', exact: true })).toBeVisible();
    await expect(celda.getByRole('cell', { name: '63 %', exact: true })).toBeVisible();
  },
);

Entonces('No aparecen planes, pagos, almacenamiento ni «Entrar como soporte»', async ({ page }) => {
  const texto = (await page.locator('#contenido').innerText()).toLowerCase();
  for (const palabra of ['plan', 'pago', 'almacenamiento', 'soporte', 'renovación']) {
    expect(texto).not.toContain(palabra);
  }
});

Entonces('El filtro y la búsqueda traen solo las empresas que corresponden', ({ mundo }) => {
  const r = exigir(estado(mundo).llamadas?.filtro, 'la búsqueda');
  expect(r.estado).toBe(200);
  const datos = r.cuerpo.datos as { razon_social: string; origen: string }[];
  expect(datos.length).toBeGreaterThan(0);
  for (const d of datos) {
    expect(d.origen).toBe('emifast');
    expect(d.razon_social.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()).toContain(
      'andina',
    );
  }
});

// ── CP-ORG-17 · Suspender con motivo y reactivar ────────────────────────────

Dado('Empresa Andina activa', async ({ page, mundo }) => {
  const e = estado(mundo);
  const andina = await crearAndina();
  e.empresa = andina.empresa;
  const email = correoUnico('rosa.quispe');
  await crearUsuario(andina.empresa, {
    nombres: 'Rosa',
    paterno: 'Quispe',
    email,
    verificado: true,
    clave: CLAVE_E2E,
  });
  e.trabajador = { email };
  await superadmin(mundo, page);
  await abrirDetalle(page, andina.empresa);
});

Cuando('El superadmin la suspende sin motivo', async ({ page, mundo }) => {
  const e = estado(mundo);
  await page.getByRole('button', { name: 'Suspender', exact: true }).click();
  await expect(
    page.getByText('Sus usuarios no podrán ingresar y no se les enviarán mensajes.', {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar suspensión' }).click();
  await expect(page.getByText('Escribe un motivo de 5 a 300 caracteres.')).toBeVisible();
  // La API también lo rechaza (RN-ORG-03), no solo la pantalla.
  (e.llamadas ??= {}).sinMotivo = llamada(
    await api('POST', `/empresas/${exigir(e.empresa, 'la empresa')}/suspender`, {
      token: (await superadmin(mundo)).token,
      cuerpo: { accion: 'suspender' },
    }),
  );
  e.estadoTrasSinMotivo = (
    await bd().empresa.findUniqueOrThrow({ where: { id: e.empresa } })
  ).estado;
});

Cuando('La suspende con el motivo «Solicitud del cliente»', async ({ page }) => {
  await page.getByLabel('Motivo').fill('Solicitud del cliente');
  const [r] = await Promise.all([
    page.waitForResponse((x) => x.url().endsWith('/suspender') && x.request().method() === 'POST'),
    page.getByRole('button', { name: 'Confirmar suspensión' }).click(),
  ]);
  expect(r.status()).toBe(200);
  await expect(page.getByText('quedó suspendida.')).toBeVisible();
});

Cuando('Intenta suspenderla otra vez', async ({ mundo }) => {
  const e = estado(mundo);
  (e.llamadas ??= {}).otraVez = llamada(
    await api('POST', `/empresas/${exigir(e.empresa, 'la empresa')}/suspender`, {
      token: (await superadmin(mundo)).token,
      cuerpo: { accion: 'suspender', motivo: 'Solicitud del cliente' },
    }),
  );
});

Cuando('La reactiva', async ({ page }) => {
  await page.getByRole('button', { name: 'Reactivar', exact: true }).click();
  const [r] = await Promise.all([
    page.waitForResponse((x) => x.url().endsWith('/suspender') && x.request().method() === 'POST'),
    page.getByRole('button', { name: 'Confirmar reactivación' }).click(),
  ]);
  expect(r.status()).toBe(200);
  await expect(page.getByText('quedó activa de nuevo.')).toBeVisible();
});

Entonces('Sin motivo responde 422 y la empresa sigue activa', ({ mundo }) => {
  const e = estado(mundo);
  const r = exigir(e.llamadas?.sinMotivo, 'el pedido sin motivo');
  expect(r.estado).toBe(422);
  expect(error(r).codigo).toBe('VALIDACION');
  expect(e.estadoTrasSinMotivo).toBe('activa');
});

Entonces(
  'Con motivo queda suspendida y la auditoría guarda el motivo y quién lo hizo',
  async ({ mundo }) => {
    const e = estado(mundo);
    const auditoria = await bd().registroAuditoria.findFirstOrThrow({
      where: { accion: 'empresa.suspender', entidad_id: e.empresa },
    });
    expect(auditoria.usuario_id).toBe((await superadmin(mundo)).id);
    expect(auditoria.despues).toMatchObject({
      estado: 'suspendida',
      motivo: 'Solicitud del cliente',
    });
  },
);

Entonces('Suspenderla otra vez responde 409 TRANSICION_INVALIDA', ({ mundo }) => {
  const r = exigir(estado(mundo).llamadas?.otraVez, 'el segundo pedido');
  expect(r.estado).toBe(409);
  expect(error(r).codigo).toBe('TRANSICION_INVALIDA');
});

Entonces('Al reactivarla sus usuarios vuelven a ingresar', async ({ mundo }) => {
  const e = estado(mundo);
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: exigir(e.trabajador, 'el trabajador').email, clave: CLAVE_E2E },
  });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
});

// ── CP-ORG-18 · Nombrar el admin de una empresa que llegó sin admin ─────────

Dado(
  'una empresa de FeSeguros que llegó de Emifast sin admin, y Empresa Andina, que tiene un admin activo',
  async ({ mundo }) => {
    const e = estado(mundo);
    const andina = await aseguradoraConAndina(mundo);
    await crearUsuario(andina, {
      nombres: 'Mónica',
      paterno: 'Salazar',
      email: correoUnico('monica.salazar'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'admin_empresa' }],
    });
    e.conAdmin = andina;
    e.empresa = await empresaSinAdmin(
      exigir(e.aseguradora, 'la aseguradora'),
      'Constructora Los Andes S.A.C.',
    );
  },
);

Cuando(
  'Un admin de FeSeguros abre el detalle de la empresa sin admin y el de Empresa Andina',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    await aseguradoraEnNavegador(page, exigir(e.aa, 'el AA'));
    const boton = page.getByRole('button', { name: 'Nombrar admin' });
    await abrirDetalle(page, exigir(e.conAdmin, 'Andina'));
    await expect(page.getByText('Admins de la empresa')).toBeVisible();
    const enAndina = await boton.count();
    await abrirDetalle(page, exigir(e.empresa, 'la empresa sin admin'));
    await expect(boton).toBeVisible();
    e.boton = { sinAdmin: true, andina: enAndina > 0 };
  },
);

Cuando(
  'En la empresa sin admin usa «Nombrar admin» con el documento, los nombres, los apellidos y el correo de una persona nueva',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const persona = { email: correoUnico('patricia.huaman'), dni: dniAleatorio() };
    await page.getByRole('button', { name: 'Nombrar admin' }).click();
    const formulario = page.getByRole('form', { name: 'Nombrar admin' });
    await formulario.getByLabel('Número de documento').fill(persona.dni);
    await formulario.getByLabel('Nombres').fill('Patricia');
    await formulario.getByLabel('Apellido paterno').fill('Huamán');
    await formulario.getByLabel('Apellido materno').fill('Torres');
    await formulario.getByLabel('Correo').fill(persona.email);
    const [r] = await Promise.all([
      page.waitForResponse((x) => x.url().endsWith('/admin') && x.request().method() === 'POST'),
      formulario.getByRole('button', { name: 'Nombrar admin' }).click(),
    ]);
    expect(r.status()).toBe(201);
    await expect(page.getByText('el enlace para activar su cuenta de admin')).toBeVisible();
    const u = await bd().usuario.findFirstOrThrow({
      where: { empresa_id: e.empresa, nro_documento: persona.dni },
    });
    e.persona = { ...persona, id: u.id, estadoAlNombrar: u.estado };
  },
);

Cuando('La persona acepta la invitación', async ({ mundo }) => {
  const e = estado(mundo);
  const persona = exigir(e.persona, 'la persona');
  const r = await api('POST', '/auth/activar', {
    cuerpo: { token: await enlaceInvitacion(persona.email), password: CLAVE_E2E },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
});

Cuando(exacto('Envía POST /empresas/{id}/admin para Empresa Andina'), async ({ mundo }) => {
  const e = estado(mundo);
  (e.llamadas ??= {}).andina = llamada(
    await api('POST', `/empresas/${exigir(e.conAdmin, 'Andina')}/admin`, {
      token: exigir(e.tokenAa, 'el token del AA'),
      cuerpo: datosAdmin(),
    }),
  );
});

Entonces('«Nombrar admin» aparece solo en el detalle de la empresa sin admin', ({ mundo }) => {
  expect(estado(mundo).boton).toEqual({ sinAdmin: true, andina: false });
});

Entonces(
  'La persona queda invitada con el rol admin_empresa y recibe la invitación por correo',
  async ({ mundo }) => {
    const persona = exigir(estado(mundo).persona, 'la persona');
    expect(persona.estadoAlNombrar).toBe('invitado');
    expect(await rolesDe(exigir(persona.id, 'su id'))).toEqual(['admin_empresa']);
    expect(await enlaceInvitacion(persona.email)).not.toBe('');
  },
);

Entonces('Al aceptarla queda activa y se le envía el Kit de arranque', async ({ mundo }) => {
  const persona = exigir(estado(mundo).persona, 'la persona');
  const id = exigir(persona.id, 'su id');
  expect((await bd().usuario.findUniqueOrThrow({ where: { id } })).estado).toBe('activo');
  await expect.poll(() => plantillasEnviadas(id)).toContain('kit_arranque');
});

Entonces(exacto(`Empresa Andina responde 409 CONFLICTO «${MENSAJE_CON_ADMIN}»`), ({ mundo }) => {
  const r = exigir(estado(mundo).llamadas?.andina, 'la respuesta de Andina');
  expect(r.estado).toBe(409);
  expect(error(r)).toMatchObject({ codigo: 'CONFLICTO', mensaje: MENSAJE_CON_ADMIN });
});

Entonces('El nombramiento queda en registro_auditoria con quién lo hizo', async ({ mundo }) => {
  const e = estado(mundo);
  const auditoria = await bd().registroAuditoria.findFirstOrThrow({
    where: { accion: 'empresa.nombrar_admin', entidad_id: e.persona?.id },
  });
  expect(auditoria).toMatchObject({ usuario_id: e.aa?.id, empresa_id: e.empresa });
});

// ── CP-ORG-19 · Nombrar admin a una persona que ya tiene cuenta (P-160) ─────

Dado(
  'tres empresas de FeSeguros sin admin: en una está Rosa, pre-matriculada; en otra, Juan, activo con PIN; y en la tercera, Carla, activa con contraseña',
  async ({ mundo }) => {
    const e = estado(mundo);
    await aseguradoraConAndina(mundo);
    const aseguradora = exigir(e.aseguradora, 'la aseguradora');
    const persona = async (
      nombre: string,
      d: { estado: 'pre_matriculado' | 'activo'; pin?: string; clave?: boolean },
    ): Promise<Persona> => {
      const empresa = await empresaSinAdmin(aseguradora, `Empresa de ${nombre} S.A.C.`);
      const dni = dniAleatorio();
      const email = correoUnico(nombre.toLowerCase());
      const u = await bd().usuario.create({
        data: {
          empresa_id: empresa,
          tipo_documento: 'dni',
          nro_documento: dni,
          nombres: nombre,
          apellido_paterno: 'Quispe',
          apellido_materno: 'Huamán',
          email: d.estado === 'pre_matriculado' ? null : email,
          correo_verificado_en: d.estado === 'pre_matriculado' ? null : new Date(),
          pin_hash: d.pin === undefined ? null : await hash(d.pin),
          password_hash: d.clave === true ? await hash(CLAVE_E2E) : null,
          debe_cambiar_password: false,
          estado: d.estado,
          origen: 'emifast',
        },
      });
      const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
      await bd().usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
      return { id: u.id, empresa, dni, email, ...(d.pin === undefined ? {} : { pin: d.pin }) };
    };
    e.personas = {
      rosa: await persona('Rosa', { estado: 'pre_matriculado' }),
      juan: await persona('Juan', { estado: 'activo', pin: String(randomInt(100_000, 999_999)) }),
      carla: await persona('Carla', { estado: 'activo', clave: true }),
    };
  },
);

async function nombrar(mundo: Mundo, quien: 'rosa' | 'juan' | 'carla'): Promise<void> {
  const e = estado(mundo);
  const p = exigir(e.personas, 'las personas')[quien];
  (e.nombrados ??= {})[quien] = llamada(
    await api('POST', `/empresas/${p.empresa}/admin`, {
      token: exigir(e.tokenAa, 'el token del AA'),
      cuerpo: datosAdmin({
        nro_documento: p.dni,
        nombres: quien.charAt(0).toUpperCase() + quien.slice(1),
        apellido_paterno: 'Quispe',
        email: p.email,
      }),
    }),
  );
}

async function aceptar(mundo: Mundo, quien: 'rosa' | 'juan'): Promise<void> {
  const e = estado(mundo);
  const p = exigir(e.personas, 'las personas')[quien];
  (e.activados ??= {})[quien] = llamada(
    await api('POST', '/auth/activar', {
      cuerpo: { token: await enlaceInvitacion(p.email), password: CLAVE_E2E },
    }),
  );
}

Cuando(
  'Un admin de FeSeguros nombra admin a Rosa y Rosa acepta la invitación',
  async ({ mundo }) => {
    await nombrar(mundo, 'rosa');
    await aceptar(mundo, 'rosa');
  },
);

Cuando('Nombra admin a Juan y Juan acepta la invitación', async ({ mundo }) => {
  await nombrar(mundo, 'juan');
  await aceptar(mundo, 'juan');
});

Cuando('Nombra admin a Carla', async ({ mundo }) => {
  await nombrar(mundo, 'carla');
});

Entonces(
  'Rosa y Juan reciben el rol admin_empresa en su misma cuenta, sin cuenta nueva, y el enlace de invitación de 7 días por correo',
  async ({ mundo }) => {
    const e = estado(mundo);
    for (const quien of ['rosa', 'juan'] as const) {
      const p = exigir(e.personas, 'las personas')[quien];
      const r = exigir(e.nombrados?.[quien], `el nombramiento de ${quien}`);
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
      expect(r.cuerpo).toMatchObject({ usuario_id: p.id, cuenta_existente: true });
      const vence = new Date((r.cuerpo.invitacion as { expira_en: string }).expira_en);
      expect(Math.round((vence.getTime() - Date.now()) / 86_400_000)).toBe(7);
      expect(await rolesDe(p.id)).toEqual(['admin_empresa', 'trabajador']);
      expect(
        await bd().usuario.count({ where: { empresa_id: p.empresa, nro_documento: p.dni } }),
      ).toBe(1);
    }
  },
);

Entonces(
  'Al definir su contraseña Rosa pasa de pre_matriculado a activo, Juan sigue activo y ya no ingresa con su PIN',
  async ({ mundo }) => {
    const e = estado(mundo);
    const { rosa, juan } = exigir(e.personas, 'las personas');
    expect(e.activados?.rosa?.estado).toBe(200);
    expect(e.activados?.juan?.estado).toBe(200);
    for (const p of [rosa, juan]) {
      const u = await bd().usuario.findUniqueOrThrow({ where: { id: p.id } });
      expect(u).toMatchObject({ estado: 'activo', pin_hash: null });
      expect(u.password_hash).not.toBeNull();
    }
    const auditoria = await bd().registroAuditoria.findFirstOrThrow({
      where: { accion: 'usuario.activar', entidad_id: rosa.id },
    });
    expect(auditoria.antes).toMatchObject({ estado: 'pre_matriculado' });
    const conPin = await api('POST', '/auth/login', {
      cuerpo: { identificador: juan.dni, clave: exigir(juan.pin, 'el PIN') },
    });
    expect(conPin.estado).toBe(401);
  },
);

Entonces(
  'Carla recibe el rol admin_empresa y un aviso por correo, sin enlace, y sigue ingresando con su contraseña',
  async ({ mundo }) => {
    const e = estado(mundo);
    const carla = exigir(e.personas, 'las personas').carla;
    const r = exigir(e.nombrados?.carla, 'el nombramiento de Carla');
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    expect(r.cuerpo).toMatchObject({
      usuario_id: carla.id,
      cuenta_existente: true,
      invitacion: null,
    });
    expect(await rolesDe(carla.id)).toEqual(['admin_empresa', 'trabajador']);
    await expect.poll(() => plantillasEnviadas(carla.id)).toContain('admin_nombrado');
    expect(
      await bd().tokenAcceso.count({ where: { usuario_id: carla.id, tipo: 'invitacion' } }),
    ).toBe(0);
    const login = await api('POST', '/auth/login', {
      cuerpo: { identificador: carla.email, clave: CLAVE_E2E },
    });
    expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
  },
);
