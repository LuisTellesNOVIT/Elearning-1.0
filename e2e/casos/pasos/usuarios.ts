import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type APIRequestContext, expect, type Page, type Response } from '@playwright/test';
import {
  type Andina,
  bd,
  CLAVE_E2E,
  correosPara,
  correoUnico,
  crearAndina,
  crearUsuario,
  dniAleatorio,
  leerUsuarios,
  plantillaConFilas,
} from '../datos.js';
import { hash } from '@node-rs/argon2';
import {
  cantidadCodigos2fa,
  iniciarSesionEnNavegador,
  tokenDe,
  ultimoCodigo2fa,
} from '../datos-acceso.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

// Casos CP-USR de HU-A02 (#60): usuarios.feature. Las cuentas ingresan con el login real (#59):
// correo, clave y código 2FA del correo (#139).

const URL_API = process.env.E2E_URL_API ?? 'http://localhost:4000';

interface Estado {
  andina?: Andina;
  respuestas: Response[];
  usuario?: string;
  usuarioOtra?: string;
  pedro?: string;
  correo?: string;
  archivo?: string;
  importacion?: { creados: number; con_error: number; url_errores: string | null };
  csv?: Response;
  estados: number[];
  usuariosAntes?: number;
  /** CP-USR-08: token del enlace de invitación y DNI del invitado. */
  token?: string;
  dni?: string;
  sedesAntes?: number;
  puestosAntes?: number;
}

function estado(mundo: Mundo): Estado {
  mundo.respuestas ??= [];
  mundo.estados ??= [];
  return mundo as unknown as Estado;
}

async function andina(mundo: Mundo): Promise<Andina> {
  const e = estado(mundo);
  e.andina ??= await crearAndina();
  return e.andina;
}

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

async function entrarComo(page: Page, usuarioId: string): Promise<void> {
  await iniciarSesionEnNavegador(page, usuarioId);
  await page.goto('/admin/usuarios');
  await expect(page.getByRole('heading', { name: 'Usuarios', level: 1 })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Usuarios' })).toBeVisible();
}

async function abrirFormulario(page: Page, mundo: Mundo): Promise<void> {
  const a = await andina(mundo);
  await entrarComo(page, a.maria);
  await page.getByRole('button', { name: '+ Crear usuario' }).click();
  await expect(page.getByRole('heading', { name: 'Nuevo usuario' })).toBeVisible();
}

interface DatosFormulario {
  dni?: string;
  nombres?: string;
  paterno?: string;
  materno?: string;
  puesto?: string;
  correo?: string;
  celular?: string;
  whatsapp?: boolean;
}

async function llenar(page: Page, d: DatosFormulario): Promise<void> {
  const formulario = page.getByRole('form', { name: 'Nuevo usuario' });
  const campo = (nombre: string) => formulario.locator(`[name="${nombre}"]`);
  if (d.dni !== undefined) await campo('nro_documento').fill(d.dni);
  if (d.nombres !== undefined) await campo('nombres').fill(d.nombres);
  if (d.paterno !== undefined) await campo('apellido_paterno').fill(d.paterno);
  if (d.materno !== undefined) await campo('apellido_materno').fill(d.materno);
  if (d.puesto !== undefined) await campo('puesto_id').selectOption({ label: d.puesto });
  if (d.correo !== undefined) await campo('email').fill(d.correo);
  if (d.celular !== undefined) await campo('celular').fill(d.celular);
  await campo('sede_id').selectOption({ label: 'Planta Lima' });
  if (d.whatsapp === true)
    await formulario.getByLabel('El trabajador aceptó recibir WhatsApp').check();
}

const DATOS_VALIDOS: DatosFormulario = {
  nombres: 'Carlos',
  paterno: 'Ramos',
  materno: 'Quispe',
  puesto: 'Soldador (operativo)',
  celular: '987001001',
};

async function guardar(page: Page, mundo: Mundo): Promise<Response> {
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/usuarios') && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Guardar' }).click(),
  ]);
  estado(mundo).respuestas.push(respuesta);
  return respuesta;
}

const contarUsuarios = (empresa: string) => bd().usuario.count({ where: { empresa_id: empresa } });

/** Llamadas a la API con el token del login real de la cuenta (#139). */
async function api(request: APIRequestContext, usuarioId: string) {
  const headers = { authorization: `Bearer ${await tokenDe(usuarioId)}` };
  return {
    get: (ruta: string) => request.get(`${URL_API}/v1${ruta}`, { headers }),
    patch: (ruta: string, data: unknown) =>
      request.patch(`${URL_API}/v1${ruta}`, { headers, data }),
    post: (ruta: string, data?: unknown) => request.post(`${URL_API}/v1${ruta}`, { headers, data }),
  };
}

// ── Formulario «Nuevo usuario» (CP-USR-01 a CP-USR-04, CP-USR-07, CP-USR-15) ──

Dado('el formulario «Nuevo usuario»', async ({ page, mundo }) => {
  await abrirFormulario(page, mundo);
});

Cuando(
  /^Completa DNI 41671946, nombres, apellidos, puesto Soldador \(operativo\), celular 987001001, sin correo, y marca «El trabajador aceptó recibir WhatsApp»$/,
  async ({ page }) => {
    await llenar(page, { ...DATOS_VALIDOS, dni: '41671946', whatsapp: true });
  },
);

Cuando('Guarda', async ({ page, mundo }) => {
  await guardar(page, mundo);
});

Entonces(
  /^Se crea en estado invitado, con acepta_whatsapp y whatsapp_registrado_por = el admin \(decisión #12\)$/,
  async ({ page, mundo }) => {
    const a = await andina(mundo);
    await expect(page.getByText('Usuario creado')).toBeVisible();
    const usuario = await bd().usuario.findFirstOrThrow({
      where: { empresa_id: a.empresa, nro_documento: '41671946' },
    });
    expect(usuario).toMatchObject({
      estado: 'invitado',
      acepta_whatsapp: true,
      whatsapp_registrado_por: a.maria,
      email: null,
      celular: '+51987001001',
    });
    expect(usuario.fecha_aceptacion_whatsapp).not.toBeNull();
  },
);

Entonces(
  /^Como no tiene correo, no se envía la invitación: el admin copia el enlace de activación, que vence en 7 días, y se lo entrega \(decisión #12\)$/,
  async ({ page, mundo }) => {
    const respuesta = (await exigir(estado(mundo).respuestas.at(-1), 'la respuesta').json()) as {
      invitacion: { enviada_por_correo: boolean; expira_en: string; enlace: string };
    };
    expect(respuesta.invitacion.enviada_por_correo).toBe(false);
    const dias = (new Date(respuesta.invitacion.expira_en).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.99);
    expect(dias).toBeLessThanOrEqual(7);
    await expect(page.getByText('copia el enlace de activación y entrégaselo')).toBeVisible();
    await expect(page.getByLabel(/Enlace de activación/)).toHaveValue(respuesta.invitacion.enlace);
    await expect(page.getByRole('button', { name: 'Copiar enlace' })).toBeVisible();
  },
);

Cuando('Elige un puesto de nivel gerencia', async ({ page, mundo }) => {
  estado(mundo).usuariosAntes = await contarUsuarios((await andina(mundo)).empresa);
  await llenar(page, { ...DATOS_VALIDOS, dni: dniAleatorio(), puesto: 'Gerente (gerencia)' });
});

Cuando('Deja el correo vacío y guarda', async ({ page, mundo }) => {
  await page.getByRole('form', { name: 'Nuevo usuario' }).locator('[name="email"]').fill('');
  await guardar(page, mundo);
});

Entonces('Muestra «Ingresa un correo válido.» y no guarda', async ({ page, mundo }) => {
  await expect(page.getByText('Ingresa un correo válido.')).toBeVisible();
  expect(exigir(estado(mundo).respuestas.at(-1), 'la respuesta').status()).toBe(422);
  expect(await contarUsuarios((await andina(mundo)).empresa)).toBe(estado(mundo).usuariosAntes);
});

Dado('existe el DNI 45392423 en la empresa', async ({ mundo }) => {
  const a = await andina(mundo);
  await crearUsuario(a.empresa, {
    nombres: 'Norma',
    paterno: 'Quispe',
    sede: a.sedes.lima,
    puesto: a.puestos.soldador,
    nroDocumento: '45392423',
  });
});

Cuando('Crea otro usuario con el mismo DNI', async ({ page, mundo }) => {
  await abrirFormulario(page, mundo);
  await llenar(page, { ...DATOS_VALIDOS, dni: '45392423' });
  await guardar(page, mundo);
});

Entonces('Responde 409 «Ya existe un trabajador con ese documento.»', async ({ page, mundo }) => {
  const respuesta = exigir(estado(mundo).respuestas.at(-1), 'la respuesta');
  expect(respuesta.status()).toBe(409);
  expect(await respuesta.json()).toEqual({
    error: { codigo: 'CONFLICTO', mensaje: 'Ya existe un trabajador con ese documento.' },
  });
  await expect(page.getByText('Ya existe un trabajador con ese documento.')).toBeVisible();
});

Cuando('Escribe celular 887001001 y guarda', async ({ page, mundo }) => {
  await llenar(page, { ...DATOS_VALIDOS, dni: dniAleatorio(), celular: '887001001' });
  await guardar(page, mundo);
});

Entonces(
  'Muestra «Ingresa un celular de 9 dígitos que empiece con 9.»',
  async ({ page, mundo }) => {
    expect(exigir(estado(mundo).respuestas.at(-1), 'la respuesta').status()).toBe(422);
    await expect(
      page
        .getByRole('form', { name: 'Nuevo usuario' })
        .getByText('Ingresa un celular de 9 dígitos que empiece con 9.'),
    ).toBeVisible();
  },
);

Dado('el formulario «Nuevo usuario» con los demás datos correctos', async ({ page, mundo }) => {
  await abrirFormulario(page, mundo);
  estado(mundo).usuariosAntes = await contarUsuarios((await andina(mundo)).empresa);
  await llenar(page, { ...DATOS_VALIDOS, dni: dniAleatorio() });
});

async function guardarConNombres(page: Page, mundo: Mundo, nombres: string, paterno?: string) {
  await llenar(page, { nombres, ...(paterno === undefined ? {} : { paterno }) });
  await guardar(page, mundo);
}

Cuando('Guarda con nombres «J»', async ({ page, mundo }) => {
  await guardarConNombres(page, mundo, 'J');
});

Cuando('Guarda con «Juan2» y luego con «Juan@»', async ({ page, mundo }) => {
  await guardarConNombres(page, mundo, 'Juan2');
  await guardarConNombres(page, mundo, 'Juan@');
});

Cuando('Guarda con un nombre de 81 letras', async ({ page, mundo }) => {
  await guardarConNombres(page, mundo, 'a'.repeat(81));
});

Cuando(
  /^Guarda con nombres «María-José» y apellido paterno «D'Angelo»$/,
  async ({ page, mundo }) => {
    await guardarConNombres(page, mundo, 'María-José', "D'Angelo");
  },
);

Entonces('Los cuatro primeros valores responden 422 y no se guardan', async ({ mundo }) => {
  const respuestas = estado(mundo).respuestas;
  expect(respuestas.slice(0, 4).map((r) => r.status())).toEqual([422, 422, 422, 422]);
  for (const r of respuestas.slice(0, 4)) {
    const cuerpo = (await r.json()) as { error: { fields: { campo: string }[] } };
    expect(cuerpo.error.fields.map((f) => f.campo)).toEqual(['nombres']);
  }
});

Entonces(/^«María-José» «D'Angelo» se guarda$/, async ({ page, mundo }) => {
  expect(exigir(estado(mundo).respuestas[4], 'la quinta respuesta').status()).toBe(201);
  await expect(page.getByText('Usuario creado')).toBeVisible();
  const a = await andina(mundo);
  expect(await contarUsuarios(a.empresa)).toBe(
    exigir(estado(mundo).usuariosAntes, 'el conteo') + 1,
  );
  expect(
    await bd().usuario.count({
      where: { empresa_id: a.empresa, nombres: 'María-José', apellido_paterno: "D'Angelo" },
    }),
  ).toBe(1);
});

Dado('un usuario con contraseña y correo jose.ramos@andina.test', async ({ mundo }) => {
  const a = await andina(mundo);
  await crearUsuario(a.empresa, {
    nombres: 'José',
    paterno: 'Ramos',
    sede: a.sedes.lima,
    puesto: a.puestos.jefe,
    email: 'jose.ramos@andina.test',
    verificado: true,
    contrasena: true,
  });
});

Cuando('Crea otro usuario con el correo JOSE.RAMOS@andina.test', async ({ page, mundo }) => {
  await abrirFormulario(page, mundo);
  estado(mundo).usuariosAntes = await contarUsuarios((await andina(mundo)).empresa);
  await llenar(page, {
    ...DATOS_VALIDOS,
    dni: dniAleatorio(),
    puesto: 'Jefe de planta (jefatura)',
    correo: 'JOSE.RAMOS@andina.test',
  });
  await guardar(page, mundo);
});

Entonces('Responde 409 y no se crea el usuario', async ({ page, mundo }) => {
  expect(exigir(estado(mundo).respuestas.at(-1), 'la respuesta').status()).toBe(409);
  await expect(page.getByRole('alert').first()).toBeVisible();
  expect(await contarUsuarios((await andina(mundo)).empresa)).toBe(estado(mundo).usuariosAntes);
});

// ── Importación (CP-USR-06, CP-USR-11) ─────────────────────────────────────

const filaPlantilla = (
  dni: string,
  extra: Partial<Record<'sede' | 'puesto' | 'correo' | 'celular', string>> = {},
) => [
  'DNI',
  dni,
  'Trabajador',
  'Importado',
  '',
  extra.celular ?? '987001001',
  extra.correo ?? '',
  extra.sede ?? 'Planta Lima',
  '',
  extra.puesto ?? 'Soldador',
  'No',
];

async function guardarArchivo(nombre: string, contenido: Buffer | string): Promise<string> {
  const carpeta = await mkdtemp(join(tmpdir(), 'novit-e2e-'));
  const ruta = join(carpeta, nombre);
  await writeFile(ruta, contenido);
  return ruta;
}

async function subirArchivo(page: Page, mundo: Mundo, ruta: string): Promise<Response> {
  const importar = page.getByRole('button', { name: 'Importar Excel' });
  if ((await importar.getAttribute('aria-expanded')) !== 'true') await importar.click();
  await page.getByLabel('Archivo .xlsx').setInputFiles(ruta);
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/usuarios/importaciones') && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Subir archivo' }).click(),
  ]);
  estado(mundo).respuestas.push(respuesta);
  return respuesta;
}

async function resultadoImportacion(page: Page, mundo: Mundo): Promise<void> {
  const final = await page.waitForResponse(
    async (r) =>
      /\/v1\/usuarios\/importaciones\/[0-9a-f-]{36}$/.test(r.url()) &&
      ((await r.json()) as { estado: string }).estado !== 'validando',
    { timeout: 60_000 },
  );
  estado(mundo).importacion = (await final.json()) as Estado['importacion'];
}

Dado(
  /^un \.xlsx con la plantilla oficial, 100 filas y 3 con DNI inválido \(decisión #11\)$/,
  async ({ mundo }) => {
    await andina(mundo);
    const malas = new Set([10, 50, 99]);
    const filas = Array.from({ length: 100 }, (_, i) =>
      filaPlantilla(malas.has(i) ? `12${i}` : dniAleatorio()),
    );
    estado(mundo).archivo = await guardarArchivo('usuarios.xlsx', await plantillaConFilas(filas));
  },
);

// «Sube el archivo» también está en banco-de-preguntas.feature (CP-BAN-05): cada uno con su etiqueta.
Cuando('Sube el archivo', { tags: '@CP-USR-06' }, async ({ page, mundo }) => {
  await entrarComo(page, (await andina(mundo)).maria);
  const respuesta = await subirArchivo(page, mundo, exigir(estado(mundo).archivo, 'el archivo'));
  expect(respuesta.status()).toBe(202);
});

Cuando('Revisa el resultado', async ({ page, mundo }) => {
  if (estado(mundo).importacion === undefined) await resultadoImportacion(page, mundo);
});

Entonces('97 usuarios creados', async ({ page, mundo }) => {
  await expect(page.getByText('97 usuarios creados')).toBeVisible();
  expect(estado(mundo).importacion).toMatchObject({ creados: 97, con_error: 3 });
  expect(
    await bd().usuario.count({
      where: { empresa_id: (await andina(mundo)).empresa, origen: 'importacion' },
    }),
  ).toBe(97);
});

Entonces('Descarga Excel con las 3 filas y el motivo de cada error', async ({ page, request }) => {
  const enlace = page.getByRole('link', { name: 'Descargar Excel de errores' });
  await expect(enlace).toBeVisible();
  const href = exigir((await enlace.getAttribute('href')) ?? undefined, 'el enlace');
  const descarga = await request.get(href);
  expect(descarga.status()).toBe(200);
  const filas = await leerUsuarios(await descarga.body());
  expect(filas).toHaveLength(3);
  for (const fila of filas) {
    expect(fila.at(-1)).toBe('Número de documento: Ingresa un DNI de 8 dígitos.');
  }
});

Dado(
  /^Empresa Andina con la sede «Planta Lima» y los puestos Soldador \(operativo\) y Gerente \(gerencia\)$/,
  async ({ mundo }) => {
    const a = await andina(mundo);
    const e = estado(mundo);
    e.sedesAntes = await bd().sede.count({ where: { empresa_id: a.empresa } });
    e.puestosAntes = await bd().puesto.count({ where: { empresa_id: a.empresa } });
  },
);

Cuando('Sube un archivo CSV', async ({ page, mundo }) => {
  await entrarComo(page, (await andina(mundo)).maria);
  const ruta = await guardarArchivo(
    'usuarios.csv',
    'Tipo de documento,Número de documento\nDNI,41671946\n',
  );
  estado(mundo).csv = await subirArchivo(page, mundo, ruta);
});

Cuando(
  'Sube la plantilla .xlsx con 5 filas: una correcta, una con una sede que no existe, una con un puesto que no existe, una de Gerente sin correo y una de Soldador sin correo ni celular',
  async ({ page, mundo }) => {
    estado(mundo).usuario = dniAleatorio();
    const filas = [
      filaPlantilla(estado(mundo).usuario ?? ''),
      filaPlantilla(dniAleatorio(), { sede: 'Planta Trujillo' }),
      filaPlantilla(dniAleatorio(), { puesto: 'Electricista' }),
      filaPlantilla(dniAleatorio(), { puesto: 'Gerente' }),
      filaPlantilla(dniAleatorio(), { celular: '' }),
    ];
    const ruta = await guardarArchivo('usuarios.xlsx', await plantillaConFilas(filas));
    const respuesta = await subirArchivo(page, mundo, ruta);
    expect(respuesta.status()).toBe(202);
    await resultadoImportacion(page, mundo);
  },
);

Entonces('El CSV se rechaza', async ({ mundo }) => {
  const csv = exigir(estado(mundo).csv, 'la respuesta del CSV');
  expect(csv.status()).toBe(422);
  expect(await csv.json()).toMatchObject({
    error: {
      codigo: 'VALIDACION',
      fields: [
        {
          campo: 'archivo',
          mensaje: 'El archivo no usa la plantilla oficial. Descárgala y vuelve a intentarlo.',
        },
      ],
    },
  });
});

Entonces('Solo se crea el usuario de la fila correcta, con rol trabajador', async ({ mundo }) => {
  const a = await andina(mundo);
  expect(estado(mundo).importacion).toMatchObject({ creados: 1, con_error: 4 });
  const creados = await bd().usuario.findMany({
    where: { empresa_id: a.empresa, origen: 'importacion' },
    include: { roles: { include: { rol: true } } },
  });
  expect(creados.map((u) => u.nro_documento)).toEqual([estado(mundo).usuario]);
  expect(creados[0]?.roles.map((r) => r.rol.clave)).toEqual(['trabajador']);
});

Entonces('Las otras 4 filas van al Excel de errores con su motivo', async ({ page, request }) => {
  const href = await page
    .getByRole('link', { name: 'Descargar Excel de errores' })
    .getAttribute('href');
  const descarga = await request.get(exigir(href ?? undefined, 'el enlace'));
  const filas = await leerUsuarios(await descarga.body());
  expect(filas.map((f) => f.at(-1))).toEqual([
    'Sede: La sede no existe en la empresa.',
    'Puesto: El puesto no existe en la empresa.',
    'Correo: Ingresa un correo válido.',
    'Celular: Ingresa un celular de 9 dígitos que empiece con 9.',
  ]);
});

Entonces('No se crean sedes ni puestos nuevos', async ({ mundo }) => {
  const a = await andina(mundo);
  expect(await bd().sede.count({ where: { empresa_id: a.empresa } })).toBe(
    estado(mundo).sedesAntes,
  );
  expect(await bd().puesto.count({ where: { empresa_id: a.empresa } })).toBe(
    estado(mundo).puestosAntes,
  );
});

// ── Enlace de activación vencido (CP-USR-08, #306) ─────────────────────────

Dado(
  'un usuario creado a mano con correo, en estado invitado, con enlace emitido hace 8 días',
  async ({ mundo }) => {
    const a = await andina(mundo);
    const correo = correoUnico('rosa.mamani');
    const dni = dniAleatorio();
    const id = await crearUsuario(a.empresa, {
      nombres: 'Rosa',
      paterno: 'Mamani',
      sede: a.sedes.lima,
      puesto: a.puestos.soldador,
      email: correo,
      estado: 'invitado',
      nroDocumento: dni,
    });
    // RN-SEG-13: el enlace lleva el token; solo se guarda su SHA-256. Vence a los 7 días.
    const token = randomBytes(32).toString('base64url');
    const emitido = new Date(Date.now() - 8 * 86_400_000);
    await bd().tokenAcceso.create({
      data: {
        usuario_id: id,
        empresa_id: a.empresa,
        tipo: 'invitacion',
        token_hash: createHash('sha256').update(token).digest('hex'),
        creado_en: emitido,
        expira_en: new Date(emitido.getTime() + 7 * 86_400_000),
      },
    });
    Object.assign(estado(mundo), { usuario: id, correo, token, dni });
  },
);

Cuando('Abre el enlace e intenta definir su contraseña', async ({ page, mundo }) => {
  const e = estado(mundo);
  await page.goto(`/activar/${exigir(e.token, 'el token')}`);
  await expect(page.getByRole('heading', { name: 'Activa tu cuenta', level: 1 })).toBeVisible();
  await page.getByLabel(/^Contraseña/).fill(CLAVE_E2E);
  await page.getByLabel(/^Repite la contraseña/).fill(CLAVE_E2E);
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/v1/auth/activar')),
    page.getByRole('button', { name: 'Activar mi cuenta' }).click(),
  ]);
  e.respuestas.push(respuesta);
});

Entonces('Responde 410 ENLACE_VENCIDO', async ({ page, mundo }) => {
  const r = exigir(estado(mundo).respuestas[0], 'la respuesta');
  expect(r.status()).toBe(410);
  const cuerpo = (await r.json()) as { error: { codigo: string; mensaje: string } };
  expect(cuerpo.error).toEqual({
    codigo: 'ENLACE_VENCIDO',
    mensaje: 'Este enlace venció. Pide a tu administrador que te lo reenvíe.',
  });
  await expect(
    page.getByText('Este enlace venció. Pide a tu administrador que te lo reenvíe.'),
  ).toBeVisible();
});

Entonces('El usuario sigue invitado y no puede ingresar', async ({ request, mundo }) => {
  const e = estado(mundo);
  const u = await bd().usuario.findUniqueOrThrow({
    where: { id: exigir(e.usuario, 'el usuario') },
  });
  expect(u.estado).toBe('invitado');
  expect(u.password_hash).toBeNull();
  for (const identificador of [exigir(e.dni, 'el DNI'), exigir(e.correo, 'el correo')]) {
    const r = await request.post(`${URL_API}/v1/auth/login`, {
      data: { identificador, clave: CLAVE_E2E },
    });
    expect(r.status()).toBe(401);
  }
});

// ── Reenvío de invitación (CP-USR-09) ──────────────────────────────────────

Dado(
  'un usuario invitado con correo, cuya invitación se reenvió hace 10 minutos',
  async ({ mundo }) => {
    const a = await andina(mundo);
    const correo = correoUnico('lucia.huaman');
    const id = await crearUsuario(a.empresa, {
      nombres: 'Lucía',
      paterno: 'Huamán',
      sede: a.sedes.lima,
      puesto: a.puestos.jefe,
      email: correo,
      estado: 'invitado',
    });
    await bd().tokenAcceso.create({
      data: {
        usuario_id: id,
        empresa_id: a.empresa,
        tipo: 'invitacion',
        token_hash: `e2e-${id}`,
        expira_en: new Date(Date.now() + 7 * 86_400_000),
        emitido_por: a.maria,
        creado_en: new Date(Date.now() - 10 * 60_000),
      },
    });
    Object.assign(estado(mundo), { usuario: id, correo });
  },
);

async function pulsarReenviar(page: Page, mundo: Mundo): Promise<void> {
  const fila = page.getByRole('row', { name: /Lucía Huamán/ });
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/reenviar-invitacion')),
    fila.getByRole('button', { name: 'Reenviar invitación' }).click(),
  ]);
  const e = estado(mundo);
  e.respuestas.push(respuesta);
  e.estados.push((await correosPara(exigir(e.correo, 'el correo'))).length);
}

Cuando('Pulsa «Reenviar invitación»', async ({ page, mundo }) => {
  await entrarComo(page, (await andina(mundo)).maria);
  await pulsarReenviar(page, mundo);
});

Cuando('Vuelve a pulsarlo cuando ya pasó una hora del último reenvío', async ({ page, mundo }) => {
  await bd().tokenAcceso.updateMany({
    where: { usuario_id: estado(mundo).usuario, emitido_por: { not: null } },
    data: { creado_en: new Date(Date.now() - 61 * 60_000) },
  });
  await pulsarReenviar(page, mundo);
});

Entonces('La primera vez responde 429 y no sale ningún correo', ({ mundo }) => {
  const e = estado(mundo);
  const primera = exigir(e.respuestas[0], 'la primera respuesta');
  expect(primera.status()).toBe(429);
  expect(Number(primera.headers()['retry-after'])).toBeGreaterThan(49 * 60);
  expect(e.estados[0]).toBe(0);
});

Entonces('La segunda vez sale el correo con un enlace que vence en 7 días', async ({ mundo }) => {
  const e = estado(mundo);
  const segunda = exigir(e.respuestas[1], 'la segunda respuesta');
  expect(segunda.status()).toBe(200);
  const cuerpo = (await segunda.json()) as { expira_en: string; enviada_por_correo: boolean };
  expect(cuerpo.enviada_por_correo).toBe(true);
  expect((new Date(cuerpo.expira_en).getTime() - Date.now()) / 86_400_000).toBeGreaterThan(6.99);
  await expect.poll(async () => (await correosPara(exigir(e.correo, 'el correo'))).length).toBe(1);
  const [correo] = await correosPara(exigir(e.correo, 'el correo'));
  expect(correo?.asunto).toBe('Tu invitación a la Escuela de Prevención');
  expect(correo?.texto).toMatch(/\/activar\/[A-Za-z0-9_-]{43}/);
});

// ── Roles (CP-USR-10, CP-USR-13, CP-USR-14) ───────────────────────────────

Dado(/^María Fuentes \(admin_empresa\) con sesión iniciada$/, async ({ mundo }) => {
  await andina(mundo);
});

Cuando('Intenta cambiar su propio rol', async ({ request, mundo }) => {
  const a = await andina(mundo);
  const r = await (
    await api(request, a.maria)
  ).patch(`/usuarios/${a.maria}`, {
    roles: [{ clave: 'trabajador' }],
  });
  estado(mundo).estados.push(r.status());
  expect(((await r.json()) as { error: { mensaje: string } }).error.mensaje).toBe(
    'No puedes cambiar tu propio acceso.',
  );
});

Cuando('Intenta desactivarse a sí misma', async ({ request, mundo }) => {
  const a = await andina(mundo);
  const r = await (await api(request, a.maria)).post(`/usuarios/${a.maria}/desactivar`);
  estado(mundo).estados.push(r.status());
  expect(((await r.json()) as { error: { mensaje: string } }).error.mensaje).toBe(
    'No puedes cambiar tu propio acceso.',
  );
});

Entonces('Las dos veces responde 403 «No puedes cambiar tu propio acceso.»', ({ mundo }) => {
  expect(estado(mundo).estados).toEqual([403, 403]);
});

Entonces('Conserva su rol y su estado activo', async ({ request, mundo }) => {
  const a = await andina(mundo);
  const r = await (await api(request, a.maria)).get(`/usuarios/${a.maria}`);
  const maria = (await r.json()) as { estado: string; roles: { clave: string }[] };
  expect(maria.estado).toBe('activo');
  expect(maria.roles.map((x) => x.clave).sort()).toEqual(['admin_empresa', 'trabajador']);
});

Dado(
  'María y Pedro, admin de Empresa Andina, y un usuario con correo verificado',
  async ({ mundo }) => {
    const a = await andina(mundo);
    const e = estado(mundo);
    e.pedro = await crearUsuario(a.empresa, {
      nombres: 'Pedro',
      paterno: 'Salazar',
      sede: a.sedes.lima,
      email: correoUnico('pedro.salazar'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'admin_empresa' }, { clave: 'trabajador' }],
    });
    e.usuario = await crearUsuario(a.empresa, {
      nombres: 'Rosa',
      paterno: 'Delgado',
      sede: a.sedes.lima,
      puesto: a.puestos.jefe,
      email: correoUnico('rosa.delgado'),
      verificado: true,
    });
    const otra = await crearAndina();
    e.usuarioOtra = await crearUsuario(otra.empresa, { nombres: 'José', paterno: 'Mamani' });
  },
);

Cuando(
  'María le asigna supervisor con sede Planta Lima y luego admin de empresa',
  async ({ request, mundo }) => {
    const a = await andina(mundo);
    const id = exigir(estado(mundo).usuario, 'el usuario');
    const como = await api(request, a.maria);
    const r1 = await como.patch(`/usuarios/${id}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'supervisor', sede_id: a.sedes.lima }],
    });
    const r2 = await como.patch(`/usuarios/${id}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'admin_empresa' }],
    });
    estado(mundo).estados.push(r1.status(), r2.status());
  },
);

Cuando('María intenta asignarle admin_aseguradora y superadmin', async ({ request, mundo }) => {
  const a = await andina(mundo);
  const id = exigir(estado(mundo).usuario, 'el usuario');
  for (const clave of ['admin_aseguradora', 'superadmin']) {
    const r = await (await api(request, a.maria)).patch(`/usuarios/${id}`, { roles: [{ clave }] });
    estado(mundo).estados.push(r.status());
  }
});

Cuando('María intenta cambiar el rol de un usuario de otra empresa', async ({ request, mundo }) => {
  const a = await andina(mundo);
  const r = await (
    await api(request, a.maria)
  ).patch(`/usuarios/${exigir(estado(mundo).usuarioOtra, 'el usuario de otra empresa')}`, {
    roles: [{ clave: 'trabajador' }, { clave: 'admin_empresa' }],
  });
  estado(mundo).estados.push(r.status());
  Object.assign(estado(mundo), { cuerpoOtra: (await r.json()) as unknown });
});

Cuando(
  'María y Pedro se quitan el rol de admin el uno al otro al mismo tiempo',
  async ({ request, mundo }) => {
    const a = await andina(mundo);
    const pedro = exigir(estado(mundo).pedro, 'Pedro');
    const [r1, r2] = await Promise.all([
      (await api(request, a.maria)).patch(`/usuarios/${pedro}`, {
        roles: [{ clave: 'trabajador' }],
      }),
      (await api(request, pedro)).patch(`/usuarios/${a.maria}`, {
        roles: [{ clave: 'trabajador' }],
      }),
    ]);
    estado(mundo).estados.push(r1.status(), r2.status());
  },
);

Entonces('Los dos primeros cambios se guardan y quedan auditados', async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.estados.slice(0, 2)).toEqual([200, 200]);
  const registros = await bd().registroAuditoria.findMany({
    where: { entidad_id: e.usuario, accion: 'usuario.cambiar_rol' },
    orderBy: { creado_en: 'asc' },
  });
  expect(registros).toHaveLength(2);
  expect(registros.every((r) => r.usuario_id === e.andina?.maria)).toBe(true);
});

Entonces('Los roles de aseguradora y superadmin se rechazan', ({ mundo }) => {
  expect(estado(mundo).estados.slice(2, 4)).toEqual([403, 403]);
});

Entonces('El de la otra empresa responde 404 NO_ENCONTRADO', ({ mundo }) => {
  expect(estado(mundo).estados[4]).toBe(404);
  expect((mundo.cuerpoOtra as { error: { codigo: string } }).error.codigo).toBe('NO_ENCONTRADO');
});

Entonces('Empresa Andina conserva al menos un admin activo', async ({ mundo }) => {
  const a = await andina(mundo);
  const admins = await bd().usuario.count({
    where: {
      empresa_id: a.empresa,
      estado: 'activo',
      roles: { some: { rol: { clave: 'admin_empresa' } } },
    },
  });
  expect(admins).toBeGreaterThanOrEqual(1);
});

Dado('un trabajador activo sin correo', async ({ mundo }) => {
  const a = await andina(mundo);
  estado(mundo).usuario = await crearUsuario(a.empresa, {
    nombres: 'Juan',
    paterno: 'Ramos',
    sede: a.sedes.lima,
    puesto: a.puestos.soldador,
  });
});

async function asignarSupervisor(request: APIRequestContext, mundo: Mundo, conSede: boolean) {
  const a = await andina(mundo);
  const r = await (
    await api(request, a.maria)
  ).patch(`/usuarios/${exigir(estado(mundo).usuario, 'el usuario')}`, {
    roles: [
      { clave: 'trabajador' },
      conSede ? { clave: 'supervisor', sede_id: a.sedes.lima } : { clave: 'supervisor' },
    ],
  });
  estado(mundo).estados.push(r.status());
}

Cuando('Intenta asignarle el rol supervisor con una sede', async ({ request, mundo }) => {
  await asignarSupervisor(request, mundo, true);
});

Cuando('El trabajador queda con un correo verificado', async ({ mundo }) => {
  await bd().usuario.update({
    where: { id: exigir(estado(mundo).usuario, 'el usuario') },
    data: { email: correoUnico('juan.ramos'), correo_verificado_en: new Date() },
  });
});

Cuando('Asigna el rol supervisor sin elegir sede', async ({ request, mundo }) => {
  await asignarSupervisor(request, mundo, false);
});

Cuando('Asigna el rol supervisor con la sede Planta Lima', async ({ request, mundo }) => {
  await asignarSupervisor(request, mundo, true);
});

Entonces('Sin correo verificado no se asigna', ({ mundo }) => {
  expect(estado(mundo).estados[0]).toBe(422);
});

Entonces('Sin sede tampoco se asigna', ({ mundo }) => {
  expect(estado(mundo).estados[1]).toBe(422);
});

Entonces('Con los dos datos queda como supervisor de Planta Lima', async ({ mundo }) => {
  const a = await andina(mundo);
  expect(estado(mundo).estados[2]).toBe(200);
  const roles = await bd().usuarioRol.findMany({
    where: { usuario_id: estado(mundo).usuario },
    include: { rol: true },
  });
  expect(roles.map((r) => [r.rol.clave, r.sede_id]).sort()).toEqual([
    ['supervisor', a.sedes.lima],
    ['trabajador', null],
  ]);
});

// ── Consentimiento de WhatsApp declarado por el admin (CP-NOT-07, HU-S04 #75) ──
// notificaciones.feature. El admin lo declara en el alta y en la importación (decisión #12); el
// trabajador lo retira en «Perfil › Notificaciones» (RN-NOT-05, P-106).

interface Consentimiento {
  acepta_whatsapp: boolean;
  fecha_aceptacion_whatsapp: Date | null;
  whatsapp_registrado_por: string | null;
}

const consentimientoDe = (id: string): Promise<Consentimiento> =>
  bd().usuario.findUniqueOrThrow({
    where: { id },
    select: {
      acepta_whatsapp: true,
      fecha_aceptacion_whatsapp: true,
      whatsapp_registrado_por: true,
    },
  });

Dado('el alta de un trabajador con celular', async ({ page, mundo }) => {
  await abrirFormulario(page, mundo);
  const dni = dniAleatorio();
  mundo.dniAlta = dni;
  await llenar(page, { ...DATOS_VALIDOS, dni });
});

Cuando('Marca «El trabajador aceptó recibir WhatsApp» y guarda', async ({ page, mundo }) => {
  await page
    .getByRole('form', { name: 'Nuevo usuario' })
    .getByLabel('El trabajador aceptó recibir WhatsApp')
    .check();
  const respuesta = await guardar(page, mundo);
  expect(respuesta.status()).toBe(201);
  await expect(page.getByText('Usuario creado')).toBeVisible();
  const u = await bd().usuario.findFirstOrThrow({
    where: { empresa_id: (await andina(mundo)).empresa, nro_documento: String(mundo.dniAlta) },
  });
  mundo.altaId = u.id;
  mundo.alta = await consentimientoDe(u.id);
});

Cuando('Importa otro trabajador con «acepta WhatsApp» en Sí', async ({ page, mundo }) => {
  const dni = dniAleatorio();
  const fila = filaPlantilla(dni, { celular: '987002002' });
  fila[fila.length - 1] = 'Sí';
  estado(mundo).archivo = await guardarArchivo('usuarios.xlsx', await plantillaConFilas([fila]));
  await page.getByRole('button', { name: 'Volver a la lista' }).click();
  await subirArchivo(page, mundo, exigir(estado(mundo).archivo, 'el archivo'));
  await resultadoImportacion(page, mundo);
  expect(estado(mundo).importacion).toMatchObject({ creados: 1, con_error: 0 });
  const u = await bd().usuario.findFirstOrThrow({
    where: { empresa_id: (await andina(mundo)).empresa, nro_documento: dni },
  });
  mundo.importado = await consentimientoDe(u.id);
});

Cuando('El trabajador retira el consentimiento en su perfil', async ({ page, mundo }) => {
  // El trabajador del alta ya activó su cuenta: ingresa con su correo y su clave.
  const id = String(mundo.altaId);
  const email = correoUnico('carlos.ramos');
  await bd().usuario.update({
    where: { id },
    data: {
      email,
      correo_verificado_en: new Date(),
      password_hash: await hash(CLAVE_E2E),
      estado: 'activo',
    },
  });
  await page.context().clearCookies();
  const antes = await cantidadCodigos2fa(email);
  const login = await page.request.post('/v1/auth/login', {
    data: { identificador: email, clave: CLAVE_E2E },
  });
  expect(login.status()).toBe(200);
  const cuerpo = (await login.json()) as { requiere_2fa?: boolean; desafio_id?: string };
  if (cuerpo.requiere_2fa === true) {
    const verificado = await page.request.post('/v1/auth/2fa/verificar', {
      data: { desafio_id: cuerpo.desafio_id, codigo: await ultimoCodigo2fa(email, antes + 1) },
    });
    expect(verificado.status()).toBe(200);
  }
  await page.goto('/perfil');
  const interruptor = page.getByRole('switch', { name: 'Acepto recibir mensajes por WhatsApp' });
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/me/preferencias') && r.request().method() === 'PATCH',
    ),
    interruptor.click(),
  ]);
  expect(respuesta.status()).toBe(200);
  await expect(interruptor).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('Inactivo')).toBeVisible();
});

Entonces(
  'En los dos casos se guardan acepta_whatsapp, la fecha y quién lo registró',
  async ({ mundo }) => {
    const maria = (await andina(mundo)).maria;
    for (const c of [mundo.alta, mundo.importado] as Consentimiento[]) {
      expect(c.acepta_whatsapp).toBe(true);
      expect(c.fecha_aceptacion_whatsapp).not.toBeNull();
      expect(c.whatsapp_registrado_por).toBe(maria);
    }
  },
);

Entonces('Al retirarlo, acepta_whatsapp = false', async ({ mundo }) => {
  const id = String(mundo.altaId);
  expect(await consentimientoDe(id)).toEqual({
    acepta_whatsapp: false,
    fecha_aceptacion_whatsapp: null,
    whatsapp_registrado_por: id,
  });
  // El último cambio de consentimiento (en CP-NOT-05 antes lo aceptó en el perfil).
  const registro = await bd().registroAuditoria.findFirst({
    where: { entidad_id: id, accion: 'usuario.consentimiento_whatsapp' },
    orderBy: { creado_en: 'desc' },
  });
  expect(registro?.despues).toMatchObject({ acepta_whatsapp: false, origen: 'perfil' });
});
