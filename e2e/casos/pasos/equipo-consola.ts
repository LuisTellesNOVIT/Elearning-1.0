import { randomUUID } from 'node:crypto';
import { expect, type Page, type Response } from '@playwright/test';
import { adminDeAseguradora, tokenAseguradora } from '../datos-aseguradora.js';
import {
  api,
  cantidadCodigos2fa,
  codigoTotp,
  correosDe,
  crearCuenta,
  type Cuenta,
  type RespuestaApi,
  tokenDe,
  ultimoCodigo2fa,
} from '../datos-acceso.js';
import { superadminEnNavegador } from '../datos-integraciones.js';
import {
  bd,
  CLAVE_E2E,
  correoUnico,
  crearAndina,
  credencialesDe,
  crearUsuario,
  dniAleatorio,
} from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

// HU-S06 (#325, P-157 #321): «Equipo» de la consola, casos CP-USR-22 a CP-USR-25 de
// usuarios.feature. El superadmin entra con su app autenticadora (decisión #7); los demás con el
// login real y el código por correo (#139). Los correos son únicos por ejecución: la base de la e2e
// es compartida y el correo no se repite entre las cuentas sin empresa (decisión #116).
//
// CP-USR-24 (T-55 #374): «Los dos superadmin se desactivan uno al otro al mismo tiempo» corre en la
// API controlada del escenario (casos/api-controlada.ts). La regla cuenta TODOS los superadmin
// activos de la plataforma y la base de la e2e tiene los de los demás escenarios, que corren en
// paralelo; la API controlada cuenta solo a los dos del escenario, con el candado de la base y la
// misma consulta (superadmins.ts), así la carrera es reproducible.

const RUTA = '/consola/equipo';

interface Llamada {
  actor: string;
  ruta: string;
  estado: number;
  codigo: string | undefined;
}

interface Estado {
  /** Superadmin con la sesión abierta en el navegador y su token. */
  superadmin?: { id: string; token: string };
  actores?: { nombre: string; id: string; token: string; portal: string; inicio: string }[];
  veEquipo?: Record<string, boolean>;
  llamadas?: Llamada[];
  objetivoActivo?: string;
  objetivoInvitado?: string;
  tokensAntes?: number;
  usuariosAntes?: number;
  lista?: { datos: { id: string; rol: string; estado: string }[] };
  aa?: { id: string; email: string };
  altas?: { email: string; cuerpo: Record<string, unknown> }[];
  selectorVisible?: boolean;
  aseguradorasActivas?: number;
  sinCorreo?: { estado: number; cuerpo: Record<string, unknown> };
  activaciones?: Record<string, { r: RespuestaApi; codigosAntes: number }>;
  propio?: RespuestaApi;
  estadoPropio?: string;
  bajaAa?: RespuestaApi;
  carla?: { id: string; email: string };
  otroSuperadmin?: string;
  /** CP-USR-24: token del segundo superadmin. */
  tokenOtro?: string;
  carrera?: RespuestaApi[];
  trabajador?: string;
  reenvios?: Response[];
  alActivo?: RespuestaApi;
  alTrabajador?: RespuestaApi;
}

const estado = (mundo: Mundo) => mundo as unknown as Estado;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

/** Token de un superadmin con su app autenticadora ya registrada (secreto TOTP conocido). */
async function tokenConTotp(email: string, password: string, totp: string): Promise<string> {
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: email, clave: password },
  });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
  const v = await api('POST', '/auth/2fa/verificar', {
    cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: codigoTotp(totp) },
  });
  expect(v.estado, JSON.stringify(v.cuerpo)).toBe(200);
  return String(v.cuerpo.access_token);
}

/** Superadmin nuevo que registra la app autenticadora en su primer ingreso (decisión #7). */
async function superadminConToken(nombres = 'Diego'): Promise<{ cuenta: Cuenta; token: string }> {
  const cuenta = await crearCuenta('superadmin', { nombres, apellido: 'Salas' });
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: cuenta.email, clave: cuenta.password },
  });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
  const registro = login.cuerpo.registro_app as { secreto: string };
  const v = await api('POST', '/auth/2fa/verificar', {
    cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: codigoTotp(registro.secreto) },
  });
  expect(v.estado, JSON.stringify(v.cuerpo)).toBe(200);
  return { cuenta, token: String(v.cuerpo.access_token) };
}

/** Abre el navegador como un superadmin nuevo y guarda su token para las llamadas directas. */
async function superadminEnEquipo(
  page: Page,
  mundo: Mundo,
): Promise<{ id: string; token: string }> {
  const sa = await superadminEnNavegador(page);
  const token = await tokenConTotp(sa.email, sa.password, sa.totp);
  estado(mundo).superadmin = { id: sa.id, token };
  return estado(mundo).superadmin as { id: string; token: string };
}

async function abrirEquipo(page: Page): Promise<Response> {
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/consola/usuarios') && r.request().method() === 'GET',
    ),
    page.goto(RUTA),
  ]);
  await expect(page.getByRole('heading', { name: 'Equipo', level: 1 })).toBeVisible();
  return respuesta;
}

const datosAlta = (o: Record<string, unknown> = {}) => ({
  tipo_documento: 'dni',
  nro_documento: dniAleatorio(),
  nombres: 'Carla',
  apellido_paterno: 'Rojas',
  email: correoEquipo('carla.rojas'),
  rol: 'admin_aseguradora',
  ...o,
});

/** carla.rojas@example.com del caso, con un sufijo único por ejecución (decisión #116). */
function correoEquipo(nombre: string): string {
  return `${nombre}+${randomUUID().slice(0, 8)}@example.com`;
}

async function aseguradoraFeSeguros(): Promise<string> {
  const a = await bd().aseguradora.findFirstOrThrow({
    where: { estado: 'activa', razon_social: { startsWith: 'FeSeguros' } },
    orderBy: { creado_en: 'asc' },
    select: { id: true },
  });
  return a.id;
}

/** Token del enlace de invitación del último correo de `email` (/activar/{token}). */
async function enlaceInvitacion(email: string, cantidadMinima = 1): Promise<string> {
  let token: string | undefined;
  await expect
    .poll(async () => {
      const lista = (await correosDe(email)).filter((m) => /\/activar\/[\w-]+/.test(m.texto));
      token = /\/activar\/([\w-]+)/.exec(lista.at(-1)?.texto ?? '')?.[1];
      return lista.length >= cantidadMinima && token !== undefined;
    })
    .toBe(true);
  return token ?? '';
}

// ── CP-USR-22 · Solo el superadmin gestiona el equipo de la consola ─────────

Dado(
  'un admin de FeSeguros, el admin de Empresa Andina, un supervisor de Planta Lima y un trabajador de Andina, cada uno con su sesión',
  async ({ mundo }) => {
    const e = estado(mundo);
    const andina = await crearAndina();
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
      where: { id: andina.empresa },
      select: { aseguradora_id: true },
    });
    const aa = await adminDeAseguradora(aseguradora_id, 'Lucía');
    const supervisor = await crearUsuario(andina.empresa, {
      nombres: 'Pedro',
      paterno: 'Mendoza',
      sede: andina.sedes.lima,
      puesto: andina.puestos.jefe,
      email: correoUnico('pedro.mendoza'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'trabajador' }, { clave: 'supervisor', sede: andina.sedes.lima }],
    });
    const trabajador = await crearUsuario(andina.empresa, {
      nombres: 'Rosa',
      paterno: 'Quispe',
      sede: andina.sedes.lima,
      puesto: andina.puestos.soldador,
      email: correoUnico('rosa.quispe'),
      verificado: true,
      clave: CLAVE_E2E,
    });
    e.actores = [
      {
        nombre: 'admin de FeSeguros',
        id: aa.id,
        token: await tokenAseguradora(aa),
        portal: 'consola',
        inicio: '/consola',
      },
      {
        nombre: 'admin de Empresa Andina',
        id: andina.maria,
        token: await tokenDe(andina.maria),
        portal: 'admin',
        inicio: '/admin/usuarios',
      },
      {
        nombre: 'supervisor de Planta Lima',
        id: supervisor,
        token: await tokenDe(supervisor),
        portal: 'admin',
        inicio: '/admin/usuarios',
      },
      {
        nombre: 'trabajador de Andina',
        id: trabajador,
        token: await tokenDe(trabajador),
        portal: 'trabajador',
        inicio: '/inicio',
      },
    ];
    e.aa = { id: aa.id, email: aa.email };
    // Objetivos de las llamadas: un superadmin activo y un admin de aseguradora invitado.
    e.objetivoActivo = (await crearCuenta('superadmin', { nombres: 'Ana', apellido: 'Torres' })).id;
    const invitado = await bd().usuario.create({
      data: {
        aseguradora_id,
        tipo_documento: 'dni',
        nro_documento: dniAleatorio(),
        nombres: 'Elena',
        apellido_paterno: 'Vargas',
        email: correoEquipo('elena.vargas'),
        debe_cambiar_password: false,
        estado: 'invitado',
        origen: 'manual',
      },
    });
    const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'admin_aseguradora' } });
    await bd().usuarioRol.create({ data: { usuario_id: invitado.id, rol_id: rol.id } });
    e.objetivoInvitado = invitado.id;
  },
);

Cuando('Cada uno busca el menú «Equipo» en su portal o en la consola', async ({ page, mundo }) => {
  const e = estado(mundo);
  e.veEquipo = {};
  for (const actor of exigir(e.actores, 'los actores')) {
    await page.context().clearCookies();
    const { email, clave } =
      actor.portal === 'consola'
        ? { email: exigir(e.aa, 'el admin de FeSeguros').email, clave: CLAVE_E2E }
        : credencialesDe(actor.id);
    const antes = await cantidadCodigos2fa(email);
    const login = await page.request.post('/v1/auth/login', {
      data: { identificador: email, clave },
    });
    expect(login.status()).toBe(200);
    const cuerpo = (await login.json()) as { requiere_2fa?: boolean; desafio_id?: string };
    if (cuerpo.requiere_2fa === true) {
      const v = await page.request.post('/v1/auth/2fa/verificar', {
        data: { desafio_id: cuerpo.desafio_id, codigo: await ultimoCodigo2fa(email, antes + 1) },
      });
      expect(v.status()).toBe(200);
    }
    await page.goto(actor.inicio);
    const menu = page.getByRole('navigation', { name: 'Menú principal' });
    await expect(menu.getByRole('link').first()).toBeVisible();
    e.veEquipo[actor.nombre] = (await menu.getByRole('link', { name: 'Equipo' }).count()) > 0;
  }
});

Cuando(
  /^Cada uno llama a GET y POST \/consola\/usuarios, POST \/consola\/usuarios\/\{id\}\/desactivar y POST \/consola\/usuarios\/\{id\}\/reenviar-invitacion$/,
  async ({ mundo }) => {
    const e = estado(mundo);
    const activo = exigir(e.objetivoActivo, 'el superadmin activo');
    const invitado = exigir(e.objetivoInvitado, 'el invitado');
    e.usuariosAntes = await bd().usuario.count();
    e.tokensAntes = await bd().tokenAcceso.count({ where: { usuario_id: invitado } });
    e.llamadas = [];
    for (const actor of exigir(e.actores, 'los actores')) {
      const pedidos: [string, Promise<RespuestaApi>][] = [
        ['GET /consola/usuarios', api('GET', '/consola/usuarios', { token: actor.token })],
        [
          'POST /consola/usuarios',
          api('POST', '/consola/usuarios', { token: actor.token, cuerpo: datosAlta() }),
        ],
        [
          'POST desactivar',
          api('POST', `/consola/usuarios/${activo}/desactivar`, { token: actor.token }),
        ],
        [
          'POST reenviar-invitacion',
          api('POST', `/consola/usuarios/${invitado}/reenviar-invitacion`, { token: actor.token }),
        ],
      ];
      for (const [ruta, pedido] of pedidos) {
        const r = await pedido;
        e.llamadas.push({
          actor: actor.nombre,
          ruta,
          estado: r.estado,
          codigo: (r.cuerpo.error as { codigo?: string } | undefined)?.codigo,
        });
      }
    }
  },
);

Cuando('El superadmin abre «Equipo»', async ({ page, mundo }) => {
  await page.context().clearCookies();
  await superadminEnEquipo(page, mundo);
  const r = await abrirEquipo(page);
  expect(r.status()).toBe(200);
  estado(mundo).lista = (await r.json()) as Estado['lista'];
  await expect(
    page.getByRole('navigation', { name: 'Menú principal' }).getByRole('link', { name: 'Equipo' }),
  ).toBeVisible();
});

Entonces('Ninguno de los cuatro ve «Equipo»', ({ mundo }) => {
  const ve = exigir(estado(mundo).veEquipo, 'la búsqueda del menú');
  expect(Object.keys(ve)).toHaveLength(4);
  for (const [actor, visto] of Object.entries(ve)) expect(visto, actor).toBe(false);
});

Entonces('Todas sus llamadas responden 403 SIN_PERMISO y no cambia nada', async ({ mundo }) => {
  const e = estado(mundo);
  const llamadas = exigir(e.llamadas, 'las llamadas');
  expect(llamadas).toHaveLength(16);
  for (const l of llamadas) {
    expect({ actor: l.actor, ruta: l.ruta, estado: l.estado, codigo: l.codigo }).toEqual({
      actor: l.actor,
      ruta: l.ruta,
      estado: 403,
      codigo: 'SIN_PERMISO',
    });
  }
  const activo = await bd().usuario.findUniqueOrThrow({
    where: { id: exigir(e.objetivoActivo, 'el superadmin activo') },
  });
  expect(activo.estado).toBe('activo');
  const invitado = exigir(e.objetivoInvitado, 'el invitado');
  expect(await bd().tokenAcceso.count({ where: { usuario_id: invitado } })).toBe(e.tokensAntes);
  expect(
    await bd().registroAuditoria.count({
      where: { entidad_id: { in: [invitado, activo.id] } },
    }),
  ).toBe(0);
});

Entonces(
  'El superadmin ve solo a los admin de aseguradora y a los superadmin, con su rol y su estado, sin trabajadores, supervisores ni admins de empresa',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const datos = exigir(e.lista, 'la lista').datos;
    expect(datos.every((d) => ['admin_aseguradora', 'superadmin'].includes(d.rol))).toBe(true);
    const ids = datos.map((d) => d.id);
    for (const actor of exigir(e.actores, 'los actores')) {
      expect(ids.includes(actor.id), actor.nombre).toBe(actor.portal === 'consola');
    }
    const aa = exigir(e.aa, 'el admin de FeSeguros');
    expect(datos.find((d) => d.id === aa.id)).toMatchObject({
      rol: 'admin_aseguradora',
      estado: 'activo',
    });
    const fila = page.getByRole('row').filter({ hasText: aa.email });
    await expect(fila).toContainText('Admin aseguradora');
    await expect(fila).toContainText('Activo');
  },
);

// ── CP-USR-23 · Agregar un admin de aseguradora y un superadmin ─────────────

Dado('el superadmin en «Equipo» de la consola', async ({ page, mundo }) => {
  await superadminEnEquipo(page, mundo);
  await abrirEquipo(page);
  estado(mundo).altas = [];
});

async function agregar(
  page: Page,
  mundo: Mundo,
  d: { nombres: string; paterno: string; email: string | null; rol: string },
): Promise<Response> {
  const e = estado(mundo);
  if ((await page.getByRole('button', { name: 'Agregar a otra persona' }).count()) > 0) {
    await page.getByRole('button', { name: 'Agregar a otra persona' }).click();
  } else if ((await page.getByRole('form', { name: 'Agregar al equipo' }).count()) === 0) {
    await page.getByRole('button', { name: '+ Agregar' }).click();
  }
  const formulario = page.getByRole('form', { name: 'Agregar al equipo' });
  await expect(formulario).toBeVisible();
  const campo = (nombre: string) => formulario.locator(`[name="${nombre}"]`);
  await campo('nro_documento').fill(dniAleatorio());
  await campo('nombres').fill(d.nombres);
  await campo('apellido_paterno').fill(d.paterno);
  await campo('email').fill(d.email ?? '');
  await campo('rol').selectOption(d.rol);
  if (d.rol === 'admin_aseguradora') {
    e.aseguradorasActivas = await bd().aseguradora.count({ where: { estado: 'activa' } });
    e.selectorVisible = (await campo('aseguradora_id').count()) > 0;
    if (e.selectorVisible) await campo('aseguradora_id').selectOption(await aseguradoraFeSeguros());
  }
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/consola/usuarios') && r.request().method() === 'POST',
    ),
    formulario.getByRole('button', { name: 'Enviar invitación' }).click(),
  ]);
  return respuesta;
}

Cuando(
  'Agrega a Carla Rojas, con carla.rojas@example.com, como admin de aseguradora',
  async ({ page, mundo }) => {
    const email = correoEquipo('carla.rojas');
    const r = await agregar(page, mundo, {
      nombres: 'Carla',
      paterno: 'Rojas',
      email,
      rol: 'admin_aseguradora',
    });
    expect(r.status()).toBe(201);
    await expect(page.getByText('Invitación enviada')).toBeVisible();
    estado(mundo).altas?.push({ email, cuerpo: (await r.json()) as Record<string, unknown> });
  },
);

Cuando(
  'Agrega a Diego Salas, con diego.salas@example.com, como superadmin',
  async ({ page, mundo }) => {
    const email = correoEquipo('diego.salas');
    const r = await agregar(page, mundo, {
      nombres: 'Diego',
      paterno: 'Salas',
      email,
      rol: 'superadmin',
    });
    expect(r.status()).toBe(201);
    await expect(page.getByText('Invitación enviada')).toBeVisible();
    estado(mundo).altas?.push({ email, cuerpo: (await r.json()) as Record<string, unknown> });
  },
);

Cuando('Intenta agregar a otra persona sin correo', async ({ page, mundo }) => {
  const r = await agregar(page, mundo, {
    nombres: 'Mario',
    paterno: 'Pérez',
    email: null,
    rol: 'superadmin',
  });
  estado(mundo).sinCorreo = {
    estado: r.status(),
    cuerpo: (await r.json()) as Record<string, unknown>,
  };
  await expect(page.getByText('Ingresa un correo válido.')).toBeVisible();
});

Cuando('Carla y Diego aceptan su invitación', async ({ mundo }) => {
  const e = estado(mundo);
  e.activaciones = {};
  for (const alta of exigir(e.altas, 'las altas')) {
    const token = await enlaceInvitacion(alta.email);
    const codigosAntes = await cantidadCodigos2fa(alta.email);
    const r = await api('POST', '/auth/activar', { cuerpo: { token, password: CLAVE_E2E } });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    e.activaciones[alta.email] = { r, codigosAntes };
  }
});

Entonces(
  'Las dos cuentas quedan invitadas, sin empresa, y reciben por correo un enlace de 7 días',
  async ({ mundo }) => {
    const altas = exigir(estado(mundo).altas, 'las altas');
    expect(altas).toHaveLength(2);
    for (const alta of altas) {
      const { usuario, invitacion } = alta.cuerpo as {
        usuario: { id: string; estado: string };
        invitacion: { enviada_por_correo: boolean; expira_en: string };
      };
      expect(usuario.estado).toBe('invitado');
      expect(invitacion.enviada_por_correo).toBe(true);
      const dias = (Date.parse(invitacion.expira_en) - Date.now()) / 86_400_000;
      expect(dias).toBeGreaterThan(6.9);
      expect(dias).toBeLessThanOrEqual(7);
      const u = await bd().usuario.findUniqueOrThrow({ where: { id: usuario.id } });
      expect(u.empresa_id).toBeNull();
      expect(await enlaceInvitacion(alta.email)).not.toBe('');
    }
  },
);

Entonces('Carla queda con la aseguradora FeSeguros, sin selector', async ({ mundo }) => {
  const e = estado(mundo);
  const carla = exigir(e.altas?.[0], 'el alta de Carla');
  const id = (carla.cuerpo.usuario as { id: string }).id;
  const u = await bd().usuario.findUniqueOrThrow({
    where: { id },
    include: { aseguradora: true, roles: { include: { rol: true } } },
  });
  expect(u.roles.map((r) => r.rol.clave)).toEqual(['admin_aseguradora']);
  expect(u.aseguradora?.razon_social).toMatch(/^FeSeguros/);
  // P-157: sin selector mientras haya una sola aseguradora activa. La base compartida de la e2e
  // puede tener varias (cada escenario crea la suya): entonces el selector sí debe aparecer.
  expect(e.selectorVisible).toBe(exigir(e.aseguradorasActivas, 'las aseguradoras') > 1);
});

Entonces('Sin correo responde 422 VALIDACION en correo', ({ mundo }) => {
  const r = exigir(estado(mundo).sinCorreo, 'el alta sin correo');
  expect(r.estado).toBe(422);
  const error = r.cuerpo.error as { codigo: string; fields: { campo: string; mensaje: string }[] };
  expect(error.codigo).toBe('VALIDACION');
  expect(error.fields).toContainEqual({
    campo: 'email',
    codigo: 'RN-USR-03',
    mensaje: 'Ingresa un correo válido.',
  });
});

Entonces(
  'Carla entra con el código 2FA por correo y Diego registra la app autenticadora',
  async ({ mundo }) => {
    const e = estado(mundo);
    const [carla, diego] = exigir(e.altas, 'las altas');
    const activaciones = exigir(e.activaciones, 'las activaciones');
    const ac = exigir(activaciones[exigir(carla, 'Carla').email], 'la activación de Carla');
    expect(ac.r.cuerpo).toMatchObject({ requiere_2fa: true, canal: 'correo' });
    const email = exigir(carla, 'Carla').email;
    const vc = await api('POST', '/auth/2fa/verificar', {
      cuerpo: {
        desafio_id: ac.r.cuerpo.desafio_id,
        codigo: await ultimoCodigo2fa(email, ac.codigosAntes + 1),
      },
    });
    expect(vc.estado, JSON.stringify(vc.cuerpo)).toBe(200);
    expect(vc.cuerpo.portal).toBe('consola');

    const ad = exigir(activaciones[exigir(diego, 'Diego').email], 'la activación de Diego');
    expect(ad.r.cuerpo).toMatchObject({ requiere_2fa: true, canal: 'app' });
    const secreto = (ad.r.cuerpo.registro_app as { secreto: string }).secreto;
    const vd = await api('POST', '/auth/2fa/verificar', {
      cuerpo: { desafio_id: ad.r.cuerpo.desafio_id, codigo: codigoTotp(secreto) },
    });
    expect(vd.estado, JSON.stringify(vd.cuerpo)).toBe(200);
    expect(vd.cuerpo.portal).toBe('consola');
    expect(vd.cuerpo.codigos_recuperacion).toHaveLength(10);
  },
);

Entonces('Cada alta queda en registro_auditoria con quién la hizo', async ({ mundo }) => {
  const e = estado(mundo);
  const quien = exigir(e.superadmin, 'el superadmin').id;
  for (const alta of exigir(e.altas, 'las altas')) {
    const id = (alta.cuerpo.usuario as { id: string }).id;
    const a = await bd().registroAuditoria.findFirstOrThrow({
      where: { entidad_id: id, accion: 'usuario.crear' },
    });
    expect(a.usuario_id).toBe(quien);
  }
});

// ── CP-USR-24 · No se desactiva a sí mismo ni al último superadmin activo ───

Dado('dos superadmin activos y un admin de FeSeguros activo', async ({ mundo }) => {
  const e = estado(mundo);
  const uno = await superadminConToken('Ana');
  e.superadmin = { id: uno.cuenta.id, token: uno.token };
  const beto = await superadminConToken('Beto');
  e.otroSuperadmin = beto.cuenta.id;
  e.tokenOtro = beto.token;
  const aa = await adminDeAseguradora(await aseguradoraFeSeguros(), 'Lucía');
  // Un ingreso deja historial (auditoría del login) que debe conservarse.
  await tokenAseguradora(aa);
  e.aa = aa;
});

Cuando('Un superadmin intenta desactivarse a sí mismo desde «Equipo»', async ({ mundo }) => {
  const sa = exigir(estado(mundo).superadmin, 'el superadmin');
  estado(mundo).propio = await api('POST', `/consola/usuarios/${sa.id}/desactivar`, {
    token: sa.token,
  });
  // Se lee ahora: después, en la carrera entre los dos superadmin, uno de ellos queda inactivo.
  estado(mundo).estadoPropio = (
    await bd().usuario.findUniqueOrThrow({ where: { id: sa.id }, select: { estado: true } })
  ).estado;
});

Cuando('Desactiva al admin de FeSeguros', async ({ mundo }) => {
  const e = estado(mundo);
  e.bajaAa = await api('POST', `/consola/usuarios/${exigir(e.aa, 'el admin').id}/desactivar`, {
    token: exigir(e.superadmin, 'el superadmin').token,
  });
});

Cuando(
  'Los dos superadmin se desactivan uno al otro al mismo tiempo',
  async ({ mundo, apiControlada }) => {
    const e = estado(mundo);
    const ana = exigir(e.superadmin, 'el superadmin');
    const beto = exigir(e.otroSuperadmin, 'el otro superadmin');
    const tokenBeto = exigir(e.tokenOtro, 'el token del otro superadmin');
    // Los dos del escenario son «los últimos»: la API controlada cuenta solo a ellos (RN-USR-08).
    const controlada = await apiControlada();
    await controlada.superadmins([ana.id, beto]);
    e.carrera = await Promise.all([
      api('POST', `/consola/usuarios/${beto}/desactivar`, {
        token: ana.token,
        base: controlada.url,
      }),
      api('POST', `/consola/usuarios/${ana.id}/desactivar`, {
        token: tokenBeto,
        base: controlada.url,
      }),
    ]);
  },
);

Entonces(
  // Expresión regular: en una expresión de Cucumber los paréntesis marcan texto opcional.
  /^Solo una desactivación pasa; la otra responde 409 CONFLICTO «Debe quedar al menos un superadmin activo\.» \(401 si la cuenta ya quedó inactiva antes de autenticarse\) y queda un superadmin activo$/,
  async ({ mundo }) => {
    const e = estado(mundo);
    const carrera = exigir(e.carrera, 'las dos desactivaciones');
    // Exactamente una pasa. La otra responde 409 si llega al candado, o 401 si su cuenta ya quedó
    // inactiva antes de autenticarse (aprobado por NOVIT el 21/12/2026, #463).
    expect(carrera.filter((r) => r.estado === 200)).toHaveLength(1);
    const rechazo = exigir(
      carrera.find((r) => r.estado !== 200),
      'la desactivación rechazada',
    );
    expect([401, 409]).toContain(rechazo.estado);
    if (rechazo.estado === 409) {
      expect(rechazo.cuerpo.error).toMatchObject({
        codigo: 'CONFLICTO',
        mensaje: 'Debe quedar al menos un superadmin activo.',
      });
    } else {
      expect(rechazo.cuerpo.error).toMatchObject({ codigo: 'NO_AUTENTICADO' });
    }
    const ana = exigir(e.superadmin, 'el superadmin').id;
    const beto = exigir(e.otroSuperadmin, 'el otro');
    const ids = [ana, beto];
    // RN-USR-08: queda activo el superadmin cuya desactivación pasó (la primera es la de Ana).
    const ganador = carrera[0]?.estado === 200 ? ana : beto;
    const activos = await bd().usuario.findMany({
      where: { id: { in: ids }, estado: 'activo' },
      select: { id: true },
    });
    expect(activos.map((u) => u.id)).toEqual([ganador]);
    // La que pasó quedó auditada una sola vez.
    expect(
      await bd().registroAuditoria.count({
        where: { entidad_id: { in: ids }, accion: 'usuario.desactivar' },
      }),
    ).toBe(1);
  },
);

Entonces(
  'Desactivarse a sí mismo responde 403 «No puedes cambiar tu propio acceso.»',
  ({ mundo }) => {
    const e = estado(mundo);
    const r = exigir(e.propio, 'la respuesta');
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error).toMatchObject({
      codigo: 'SIN_PERMISO',
      mensaje: 'No puedes cambiar tu propio acceso.',
    });
    expect(exigir(e.estadoPropio, 'su estado tras intentarlo')).toBe('activo');
  },
);

Entonces(
  'El admin de FeSeguros queda inactivo, no puede ingresar y su historial se conserva',
  async ({ mundo }) => {
    const e = estado(mundo);
    const aa = exigir(e.aa, 'el admin');
    expect(exigir(e.bajaAa, 'la baja').estado).toBe(200);
    const u = await bd().usuario.findUniqueOrThrow({ where: { id: aa.id } });
    expect(u.estado).toBe('inactivo');
    expect(u.eliminado_en).toBeNull();
    const login = await api('POST', '/auth/login', {
      cuerpo: { identificador: aa.email, clave: CLAVE_E2E },
    });
    expect(login.estado).not.toBe(200);
    expect(await bd().registroAuditoria.count({ where: { usuario_id: aa.id } })).toBeGreaterThan(0);
    const baja = await bd().registroAuditoria.findFirstOrThrow({
      where: { entidad_id: aa.id, accion: 'usuario.desactivar' },
    });
    expect(baja.usuario_id).toBe(exigir(e.superadmin, 'el superadmin').id);
  },
);

// ── CP-USR-25 · Reenviar la invitación del equipo ───────────────────────────

Dado(
  'Carla Rojas, admin de aseguradora invitada, un superadmin activo y un trabajador de Andina',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const sa = await superadminEnEquipo(page, mundo);
    const email = correoEquipo('carla.rojas');
    const alta = await api('POST', '/consola/usuarios', {
      token: sa.token,
      cuerpo: datosAlta({ email, aseguradora_id: await aseguradoraFeSeguros() }),
    });
    expect(alta.estado, JSON.stringify(alta.cuerpo)).toBe(201);
    e.carla = { id: (alta.cuerpo.usuario as { id: string }).id, email };
    await enlaceInvitacion(email);
    e.otroSuperadmin = (await crearCuenta('superadmin', { nombres: 'Ana', apellido: 'Torres' })).id;
    const andina = await crearAndina();
    e.trabajador = await crearUsuario(andina.empresa, {
      nombres: 'Rosa',
      paterno: 'Quispe',
      sede: andina.sedes.lima,
      puesto: andina.puestos.soldador,
    });
    e.reenvios = [];
    await abrirEquipo(page);
  },
);

async function reenviarDesdeEquipo(page: Page, mundo: Mundo): Promise<void> {
  const carla = exigir(estado(mundo).carla, 'Carla');
  const fila = page.getByRole('row').filter({ hasText: carla.email });
  const [r] = await Promise.all([
    page.waitForResponse((x) =>
      x.url().endsWith(`/v1/consola/usuarios/${carla.id}/reenviar-invitacion`),
    ),
    fila.getByRole('button', { name: /Reenviar invitación/ }).click(),
  ]);
  estado(mundo).reenvios?.push(r);
}

Cuando('Reenvía la invitación a Carla desde «Equipo»', async ({ page, mundo }) => {
  await reenviarDesdeEquipo(page, mundo);
  await expect(page.getByText('Reenviamos la invitación a Carla Rojas.')).toBeVisible();
});

Cuando('La reenvía otra vez en la misma hora', async ({ page, mundo }) => {
  await reenviarDesdeEquipo(page, mundo);
  await expect(
    page.getByText('Ya reenviaste la invitación. Podrás hacerlo de nuevo en una hora.'),
  ).toBeVisible();
});

Cuando('Reenvía la invitación al superadmin activo', async ({ mundo }) => {
  const e = estado(mundo);
  e.alActivo = await api(
    'POST',
    `/consola/usuarios/${exigir(e.otroSuperadmin, 'el superadmin activo')}/reenviar-invitacion`,
    { token: exigir(e.superadmin, 'el superadmin').token },
  );
});

Cuando(
  /^Llama a POST \/consola\/usuarios\/\{id\}\/reenviar-invitacion con el id del trabajador de Andina$/,
  async ({ mundo }) => {
    const e = estado(mundo);
    e.alTrabajador = await api(
      'POST',
      `/consola/usuarios/${exigir(e.trabajador, 'el trabajador')}/reenviar-invitacion`,
      { token: exigir(e.superadmin, 'el superadmin').token },
    );
  },
);

Entonces(
  'Carla recibe un enlace nuevo de 7 días y el anterior queda anulado',
  async ({ mundo }) => {
    const e = estado(mundo);
    const carla = exigir(e.carla, 'Carla');
    expect(exigir(e.reenvios?.[0], 'el reenvío').status()).toBe(200);
    await enlaceInvitacion(carla.email, 2);
    const enlaces = await bd().tokenAcceso.findMany({
      where: { usuario_id: carla.id, tipo: 'invitacion' },
      orderBy: { creado_en: 'asc' },
    });
    expect(enlaces).toHaveLength(2);
    const [anterior, nuevo] = enlaces;
    expect(anterior?.anulado_en).not.toBeNull();
    expect(nuevo?.anulado_en).toBeNull();
    const dias = ((nuevo?.expira_en.getTime() ?? 0) - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.9);
    expect(dias).toBeLessThanOrEqual(7);
  },
);

Entonces(
  'El segundo reenvío responde 429 LIMITE «Ya reenviaste la invitación. Podrás hacerlo de nuevo en una hora.»',
  async ({ mundo }) => {
    const r = exigir(estado(mundo).reenvios?.[1], 'el segundo reenvío');
    expect(r.status()).toBe(429);
    expect(Number(r.headers()['retry-after'])).toBeGreaterThan(0);
    expect(((await r.json()) as { error: unknown }).error).toMatchObject({
      codigo: 'LIMITE',
      mensaje: 'Ya reenviaste la invitación. Podrás hacerlo de nuevo en una hora.',
    });
  },
);

Entonces(
  'Al superadmin activo responde 409 CONFLICTO «Solo se reenvía la invitación a un usuario invitado.»',
  ({ mundo }) => {
    const r = exigir(estado(mundo).alActivo, 'la respuesta');
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Solo se reenvía la invitación a un usuario invitado.',
    });
  },
);

Entonces('Con el trabajador responde 404 NO_ENCONTRADO', ({ mundo }) => {
  const r = exigir(estado(mundo).alTrabajador, 'la respuesta');
  expect(r.estado).toBe(404);
  expect((r.cuerpo.error as { codigo: string }).codigo).toBe('NO_ENCONTRADO');
});
