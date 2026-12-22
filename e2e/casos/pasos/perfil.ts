/**
 * Pasos de usuarios.feature para «Mi perfil» (HU-T12 #89): CP-USR-16, CP-USR-18, CP-USR-19,
 * CP-USR-20 y CP-USR-21 (P-135 #256, P-142 #271, P-155 #319).
 *
 * CP-USR-19, paso 3 (P-165 #348, opción a; T-51 #362): RN-USR-03 hace único el correo solo entre
 * las cuentas con contraseña de la empresa. Como Norma ingresa con DNI + PIN, el 409 CONFLICTO se
 * prueba entre dos cuentas con contraseña de la empresa de Norma, no con su correo.
 *
 * El aviso al correo anterior no es un código: de 21:00 a 07:00 espera a las 07:00 (RN-NOT-02). La
 * e2e corre con el reloj real, así que el paso comprueba el envío creado y, de día, el correo.
 */
import { hash } from '@node-rs/argon2';
import { expect, type Page, type Response } from '@playwright/test';
import { adminDeAseguradora, aseguradoraEnNavegador } from '../datos-aseguradora.js';
import {
  api,
  cantidadCodigos2fa,
  correosDe,
  iniciarSesionEnNavegador,
  type RespuestaApi,
  ultimoCodigo,
  ultimoCodigo2fa,
} from '../datos-acceso.js';
import { crearEmpresaConEnlace, documentoLibre, PIN, PIN_NUEVO } from '../datos-activacion.js';
import { superadminEnNavegador } from '../datos-integraciones.js';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Estado {
  andina?: Andina;
  persona?: { id: string; dni: string; email: string | null };
  token?: string;
  intentos?: RespuestaApi[];
  antes?: Record<string, unknown>;
  // CP-USR-19
  anterior?: string;
  nuevo?: string;
  pedido?: { estado: number; desde: number };
  confirmacion?: { errado: number; correcto: number; emailTrasErrado: string | null };
  cuarto?: RespuestaApi;
  otraPersona?: { id: string; email: string; ocupado: string; respuesta: RespuestaApi };
  // CP-USR-20
  otroToken?: string;
  vioCambiarContrasena?: number;
  vioCambiarPin?: number;
  pinErrado?: { estado: number; campos: { campo: string }[]; intentos: number };
  pinTrivial?: { estado: number; mensaje: string };
  pinValido?: number;
  // CP-USR-21
  supervisor?: { id: string; email: string };
  aa?: { id: string; email: string };
  secciones?: { misDatos: boolean; contrasena: boolean; notificaciones: boolean };
  claveNueva?: string;
}

const estado = (mundo: Mundo) => mundo as unknown as Estado;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

const region = (page: Page, nombre: string) => page.getByRole('region', { name: nombre });

/** Espera la respuesta de la API a `ruta` con `metodo` mientras se hace `accion`. */
async function conRespuesta(
  page: Page,
  metodo: string,
  ruta: string,
  accion: () => Promise<void>,
): Promise<Response> {
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith(`/v1${ruta}`) && r.request().method() === metodo),
    accion(),
  ]);
  return respuesta;
}

/** Token de una cuenta sin 2FA (trabajador con contraseña o con PIN). */
async function tokenDe(identificador: string, clave: string): Promise<string> {
  const r = await api('POST', '/auth/login', { cuerpo: { identificador, clave } });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return String(r.cuerpo.access_token);
}

/** Inicia sesión en el navegador con DNI y PIN (sin 2FA: rol trabajador). */
async function conPinEnNavegador(page: Page, dni: string, pin: string): Promise<void> {
  const r = await page.request.post('/v1/auth/login', { data: { identificador: dni, clave: pin } });
  expect(r.status()).toBe(200);
}

/** Trabajador activo con PIN, autoactivado con su fila de activación completa (RN-ACT-07). */
async function conPin(o: {
  nombres: string;
  paterno: string;
  materno: string;
  email: string | null;
}): Promise<{ id: string; dni: string; email: string | null }> {
  const e = await crearEmpresaConEnlace();
  const dni = documentoLibre('4', 8);
  const u = await bd().usuario.create({
    data: {
      empresa_id: e.empresa,
      sede_id: e.sede,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres: o.nombres,
      apellido_paterno: o.paterno,
      apellido_materno: o.materno,
      email: o.email,
      correo_verificado_en: o.email === null ? null : new Date(),
      pin_hash: await hash(PIN),
      debe_cambiar_password: false,
      estado: 'activo',
      origen: 'emifast',
    },
  });
  const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
  await bd().usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
  await bd().activacion.create({
    data: {
      usuario_id: u.id,
      enlace_id: e.enlace,
      canal_origen: 'qr_constancia',
      paso: 'completada',
      correo: o.email,
      completada_en: new Date(),
    },
  });
  return { id: u.id, dni, email: o.email };
}

// ── CP-USR-16 · Selector de idioma oculto (decisión #47) ─────────────────────

Dado(exacto('un trabajador en su perfil'), async ({ page, mundo }) => {
  const a = await crearAndina();
  const id = await crearUsuario(a.empresa, {
    nombres: 'Rosa',
    paterno: 'Quispe',
    sede: a.sedes.lima,
    puesto: a.puestos.soldador,
    email: correoUnico('rosa.quispe'),
    verificado: true,
    clave: CLAVE_E2E,
  });
  await bd().usuario.update({ where: { id }, data: { celular: '+51987001001' } });
  await iniciarSesionEnNavegador(page, id);
  await page.goto('/perfil');
  await expect(page.getByRole('heading', { level: 1, name: 'Mi perfil' })).toBeVisible();
  estado(mundo).andina = a;
});

Cuando(exacto('Abre sus preferencias'), async ({ page }) => {
  await expect(region(page, 'Notificaciones')).toBeVisible();
  await region(page, 'Notificaciones').scrollIntoViewIfNeeded();
});

Entonces(exacto('No aparece el selector de idioma'), async ({ page }) => {
  await expect(page.getByLabel(/idioma/i)).toHaveCount(0);
  await expect(page.getByText(/idioma/i)).toHaveCount(0);
  await expect(page.getByRole('combobox')).toHaveCount(0);
});

Entonces(exacto('Sí aparece el consentimiento de WhatsApp'), async ({ page }) => {
  await expect(
    region(page, 'Notificaciones').getByRole('switch', {
      name: 'Acepto recibir mensajes por WhatsApp',
    }),
  ).toBeVisible();
});

// ── CP-USR-18 · Lo que la persona edita en su perfil (RN-USR-04, RN-NOT-05) ──

Dado(
  exacto(
    'Norma, trabajadora activa de Planta Lima con contraseña, celular +51987654321 y WhatsApp aceptado',
  ),
  async ({ page, mundo }) => {
    const a = await crearAndina();
    const email = correoUnico('norma.ruiz');
    const id = await crearUsuario(a.empresa, {
      nombres: 'Norma',
      paterno: 'Ruiz',
      sede: a.sedes.lima,
      puesto: a.puestos.soldador,
      email,
      verificado: true,
      clave: CLAVE_E2E,
    });
    await bd().usuario.update({
      where: { id },
      data: {
        area_id: a.areas.operaciones,
        celular: '+51987654321',
        acepta_whatsapp: true,
        fecha_aceptacion_whatsapp: new Date(),
        whatsapp_registrado_por: id,
      },
    });
    const u = await bd().usuario.findUniqueOrThrow({ where: { id } });
    estado(mundo).andina = a;
    estado(mundo).persona = { id, dni: u.nro_documento, email };
    estado(mundo).token = await tokenDe(email, CLAVE_E2E);
    await iniciarSesionEnNavegador(page, id);
  },
);

Cuando(exacto('Abre Perfil › Mis datos'), async ({ page }) => {
  await page.goto('/perfil');
  await expect(region(page, 'Mis datos')).toBeVisible();
});

Cuando(
  exacto('Intenta cambiar sus apellidos, su documento y su sede con PATCH /v1/me'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const persona = exigir(e.persona, 'Norma');
    const a = exigir(e.andina, 'la empresa');
    e.antes = await bd().usuario.findUniqueOrThrow({ where: { id: persona.id } });
    const token = exigir(e.token, 'el token de Norma');
    e.intentos = [];
    for (const cuerpo of [
      { apellido_paterno: 'Quispe' },
      { nro_documento: '45392423' },
      { sede_id: a.sedes.lima },
    ]) {
      e.intentos.push(await api('PATCH', '/me', { token, cuerpo }));
    }
  },
);

Cuando(exacto('Cambia su celular a 912345678'), async ({ page }) => {
  // T-89 (#465): el correo y el celular se editan en «Contacto».
  const datos = region(page, 'Contacto');
  // T-111: el campo se abre con «Cambiar celular» (o «Agregar celular» si no tenía).
  await datos.getByRole('button', { name: /^(Cambiar|Agregar) celular$/ }).click();
  await datos.getByLabel('Celular').fill('912345678');
  const r = await conRespuesta(page, 'PATCH', '/me', () =>
    datos.getByRole('button', { name: 'Guardar celular' }).click(),
  );
  expect(r.status()).toBe(200);
  await expect(datos.getByText(/Guardamos tu celular/)).toBeVisible();
});

Entonces(
  exacto('Ve nombres, apellidos, documento, empresa, sede, área y puesto sin editar'),
  async ({ page, mundo }) => {
    const persona = exigir(estado(mundo).persona, 'Norma');
    const datos = region(page, 'Mis datos');
    const valores: [string, string][] = [
      ['Nombres', 'Norma'],
      ['Apellidos', 'Ruiz'],
      ['Documento', `DNI ${persona.dni}`],
      ['Empresa', 'Empresa Andina S.A.C.'],
      ['Sede', 'Planta Lima'],
      ['Área', 'Operaciones'],
      ['Puesto', 'Soldador'],
    ];
    for (const [etiqueta, valor] of valores) {
      const dd = datos
        .locator('dt', { hasText: new RegExp(`^${etiqueta}$`) })
        .locator('xpath=following-sibling::dd[1]');
      await expect(dd).toHaveText(valor);
      // Sin controles para editarlos: solo el correo y el celular se editan.
      await expect(datos.getByRole('textbox', { name: etiqueta, exact: true })).toHaveCount(0);
    }
  },
);

Entonces(
  exacto('El cambio de apellidos, documento y sede responde 422 y no cambia nada'),
  async ({ mundo }) => {
    const e = estado(mundo);
    for (const r of exigir(e.intentos, 'los intentos')) {
      expect(r.estado).toBe(422);
      expect((r.cuerpo.error as { codigo: string }).codigo).toBe('VALIDACION');
    }
    const persona = exigir(e.persona, 'Norma');
    const u = await bd().usuario.findUniqueOrThrow({ where: { id: persona.id } });
    const antes = exigir(e.antes, 'el usuario antes');
    expect(u.apellido_paterno).toBe(antes.apellido_paterno);
    expect(u.nro_documento).toBe(antes.nro_documento);
    expect(u.sede_id).toBe(antes.sede_id);
  },
);

Entonces(
  exacto(
    'El celular queda +51912345678, acepta_whatsapp pasa a false y Perfil › Notificaciones pide aceptarlo de nuevo',
  ),
  async ({ page, mundo }) => {
    const persona = exigir(estado(mundo).persona, 'Norma');
    const u = await bd().usuario.findUniqueOrThrow({ where: { id: persona.id } });
    expect(u).toMatchObject({
      celular: '+51912345678',
      acepta_whatsapp: false,
      fecha_aceptacion_whatsapp: null,
      whatsapp_registrado_por: persona.id,
    });
    const notificaciones = region(page, 'Notificaciones');
    // T-89 (#465): en Notificaciones el celular es una línea de texto, ya no un campo.
    await expect(notificaciones.locator('[data-celular-notificaciones]')).toContainText(
      '+51912345678',
    );
    await expect(
      notificaciones.getByRole('switch', { name: 'Acepto recibir mensajes por WhatsApp' }),
    ).toHaveAttribute('aria-checked', 'false');
  },
);

Entonces(exacto('El cambio queda en la auditoría'), async ({ mundo }) => {
  const persona = exigir(estado(mundo).persona, 'Norma');
  const r = await bd().registroAuditoria.findFirst({
    where: { entidad_id: persona.id, accion: 'usuario.editar_perfil' },
    orderBy: { creado_en: 'desc' },
  });
  expect(r?.usuario_id).toBe(persona.id);
  expect(r?.antes).toMatchObject({ celular: '+51987654321', acepta_whatsapp: true });
  expect(r?.despues).toMatchObject({ celular: '+51912345678', acepta_whatsapp: false });
});

// ── CP-USR-19 · Cambiar el correo con un código (P-142 #271, P-155 #319) ─────

Dado(
  exacto(
    'Norma con el correo norma@andina.test y un correo no válido marcado (correo_invalido_en)',
  ),
  async ({ page, mundo }) => {
    const anterior = correoUnico('norma');
    const norma = await conPin({
      nombres: 'Norma',
      paterno: 'Ruiz',
      materno: 'Salas',
      email: anterior,
    });
    await bd().usuario.update({
      where: { id: norma.id },
      data: { correo_invalido_en: new Date() },
    });
    const e = estado(mundo);
    e.persona = norma;
    e.anterior = anterior;
    e.nuevo = correoUnico('norma.ruiz');
    e.token = await tokenDe(norma.dni, PIN);
    await conPinEnNavegador(page, norma.dni, PIN);
    await page.goto('/perfil');
    await expect(region(page, 'Mis datos')).toBeVisible();
  },
);

Cuando(exacto('Pide cambiarlo a norma.ruiz@andina.test'), async ({ page, mundo }) => {
  const e = estado(mundo);
  // T-89 (#465): el correo y el celular se editan en «Contacto».
  const datos = region(page, 'Contacto');
  await datos.getByRole('button', { name: 'Cambiar correo' }).click();
  await datos.getByLabel('Correo nuevo').fill(exigir(e.nuevo, 'el correo nuevo'));
  const desde = Date.now();
  const r = await conRespuesta(page, 'PATCH', '/me', () =>
    datos.getByRole('button', { name: 'Enviar código' }).click(),
  );
  e.pedido = { estado: r.status(), desde };
  await expect(datos.getByText(/Te enviamos un código de 6 dígitos/)).toBeVisible();
});

Cuando(exacto('Escribe un código errado y luego el código correcto'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const persona = exigir(e.persona, 'Norma');
  const codigo = await ultimoCodigo(exigir(e.nuevo, 'el correo nuevo'));
  // T-89 (#465): el correo y el celular se editan en «Contacto».
  const datos = region(page, 'Contacto');
  const campo = datos.getByLabel('Código');
  await campo.fill(codigo === '111111' ? '222222' : '111111');
  const errado = await conRespuesta(page, 'POST', '/me/correo/confirmar', () =>
    datos.getByRole('button', { name: 'Confirmar correo' }).click(),
  );
  await expect(
    datos.getByText('Código incorrecto. Revisa tu correo (también Spam).'),
  ).toBeVisible();
  const trasErrado = await bd().usuario.findUniqueOrThrow({ where: { id: persona.id } });
  await campo.fill(codigo);
  const correcto = await conRespuesta(page, 'POST', '/me/correo/confirmar', () =>
    datos.getByRole('button', { name: 'Confirmar correo' }).click(),
  );
  await expect(datos.getByText(/Tu correo cambió/)).toBeVisible();
  e.confirmacion = {
    errado: errado.status(),
    correcto: correcto.status(),
    emailTrasErrado: trasErrado.email,
  };
});

Cuando(
  exacto(
    'Otra persona de Andina con contraseña intenta usar el correo que ya tiene otra cuenta con contraseña de Andina',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const norma = await bd().usuario.findUniqueOrThrow({
      where: { id: exigir(e.persona, 'Norma').id },
      select: { empresa_id: true, sede_id: true },
    });
    const empresa = exigir(norma.empresa_id ?? undefined, 'la empresa de Norma');
    // RN-USR-03: el correo es único entre las cuentas con contraseña de la misma empresa.
    const ocupado = correoUnico('luis.paredes');
    await crearUsuario(empresa, {
      nombres: 'Luis',
      paterno: 'Paredes',
      sede: norma.sede_id,
      email: ocupado,
      verificado: true,
      contrasena: true,
    });
    const email = correoUnico('carla.mendoza');
    const id = await crearUsuario(empresa, {
      nombres: 'Carla',
      paterno: 'Mendoza',
      sede: norma.sede_id,
      email,
      verificado: true,
      clave: CLAVE_E2E,
    });
    const token = await tokenDe(email, CLAVE_E2E);
    const respuesta = await api('PATCH', '/me', { token, cuerpo: { email: ocupado } });
    e.otraPersona = { id, email, ocupado, respuesta };
  },
);

Cuando(
  exacto('Norma pide cambiar el correo tres veces más en la misma hora'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const token = exigir(e.token, 'el token de Norma');
    // El primero de la hora fue el del paso anterior: el 2.º y el 3.º salen y el 4.º responde 429.
    for (const nombre of ['norma.dos', 'norma.tres']) {
      const r = await api('PATCH', '/me', { token, cuerpo: { email: correoUnico(nombre) } });
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(202);
    }
    const cuarto = correoUnico('norma.cuatro');
    e.cuarto = await api('PATCH', '/me', { token, cuerpo: { email: cuarto } });
    e.cuarto.cuerpo.destino = cuarto;
  },
);

Cuando(exacto('Norma usa «Olvidé mi PIN»'), async ({ mundo }) => {
  const persona = exigir(estado(mundo).persona, 'Norma');
  const r = await api('POST', '/auth/pin/recuperar', {
    cuerpo: { tipo_documento: 'dni', nro_documento: persona.dni },
  });
  expect(r.estado).toBe(202);
});

Entonces(
  exacto('El código llega solo al correo nuevo y vence a los 10 minutos'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const persona = exigir(e.persona, 'Norma');
    const pedido = exigir(e.pedido, 'el pedido');
    expect(pedido.estado).toBe(202);
    const codigos = (await correosDe(exigir(e.anterior, 'el correo anterior'))).filter(
      (m) => m.asunto === 'Confirma tu nuevo correo',
    );
    expect(codigos).toHaveLength(0);
    const primero = await bd().cambioCorreo.findFirstOrThrow({
      where: { usuario_id: persona.id, correo_nuevo: e.nuevo },
    });
    const vigencia = primero.otp_expira_en.getTime() - primero.creado_en.getTime();
    expect(vigencia).toBe(10 * 60_000);
  },
);

Entonces(
  exacto(
    'Con el código errado no cambia nada y con el correcto queda norma.ruiz@andina.test y se limpia correo_invalido_en',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const c = exigir(e.confirmacion, 'la confirmación');
    expect(c.errado).toBe(422);
    expect(c.emailTrasErrado).toBe(e.anterior);
    expect(c.correcto).toBe(204);
    const u = await bd().usuario.findUniqueOrThrow({
      where: { id: exigir(e.persona, 'Norma').id },
    });
    expect(u.email).toBe(e.nuevo);
    expect(u.correo_invalido_en).toBeNull();
  },
);

Entonces(exacto('El correo anterior recibe el aviso del cambio'), async ({ mundo }) => {
  const e = estado(mundo);
  const anterior = exigir(e.anterior, 'el correo anterior');
  // RN-NOT-02: de noche el aviso espera a las 07:00; el envío ya está creado.
  const envio = await bd().envioMensaje.findFirst({
    where: { destino: anterior, plantilla: { clave: 'correo_cambio_aviso' } },
  });
  expect(envio).not.toBeNull();
  const horaLima = Number(
    new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  if (horaLima >= 7 && horaLima < 21) {
    await expect
      .poll(async () =>
        (await correosDe(anterior)).some((m) => m.asunto === 'Cambiaste el correo de tu cuenta'),
      )
      .toBe(true);
  }
});

Entonces(exacto('La otra persona recibe 409 CONFLICTO'), async ({ mundo }) => {
  const o = exigir(estado(mundo).otraPersona, 'la otra persona');
  expect(o.respuesta.estado, JSON.stringify(o.respuesta.cuerpo)).toBe(409);
  expect(o.respuesta.cuerpo.error).toMatchObject({
    codigo: 'CONFLICTO',
    mensaje: 'Ya existe un usuario con ese correo en la empresa.',
  });
  // No cambia su correo, no guarda el pedido ni envía el código al correo ocupado.
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: o.id } });
  expect(u.email).toBe(o.email);
  expect(await bd().cambioCorreo.count({ where: { usuario_id: o.id } })).toBe(0);
  expect(
    (await correosDe(o.ocupado)).filter((m) => m.asunto === 'Confirma tu nuevo correo'),
  ).toHaveLength(0);
});

Entonces(
  exacto(
    'El cuarto pedido de la hora responde 429 LIMITE con Retry-After y no envía ningún código',
  ),
  async ({ mundo }) => {
    const r = exigir(estado(mundo).cuarto, 'el cuarto pedido');
    expect(r.estado).toBe(429);
    expect(r.cuerpo.error).toMatchObject({
      codigo: 'LIMITE',
      mensaje: 'Ya pediste 3 códigos. Espera una hora.',
    });
    expect(await correosDe(String(r.cuerpo.destino))).toHaveLength(0);
  },
);

Entonces(
  exacto(
    'El código de «Olvidé mi PIN» llega a norma.ruiz@andina.test, porque la confirmación marcó correo_verificado_en',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const u = await bd().usuario.findUniqueOrThrow({
      where: { id: exigir(e.persona, 'Norma').id },
    });
    expect(u.correo_verificado_en).not.toBeNull();
    const { asunto } = await bd().plantillaMensaje.findFirstOrThrow({
      where: { clave: 'pin_recuperacion', canal: 'correo' },
      select: { asunto: true },
    });
    const nuevo = exigir(e.nuevo, 'el correo nuevo');
    await expect
      .poll(async () => (await correosDe(nuevo)).some((m) => m.asunto === asunto))
      .toBe(true);
    const anterior = exigir(e.anterior, 'el correo anterior');
    expect((await correosDe(anterior)).some((m) => m.asunto === asunto)).toBe(false);
  },
);

// ── CP-USR-20 · Cambiar el PIN desde el perfil (RN-ACT-07, RN-SEG-03) ────────

Dado(
  exacto(
    'Juan Alberto Quispe Mamani, autoactivado con DNI 45781236 y PIN, con sesión en dos celulares',
  ),
  async ({ page, mundo }) => {
    const juan = await conPin({
      nombres: 'Juan Alberto',
      paterno: 'Quispe',
      materno: 'Mamani',
      email: correoUnico('juan.quispe'),
    });
    const e = estado(mundo);
    e.persona = juan;
    // El otro celular: una sesión propia, fuera de este navegador.
    e.otroToken = await tokenDe(juan.dni, PIN);
    await conPinEnNavegador(page, juan.dni, PIN);
  },
);

Cuando(exacto('Abre Perfil y busca «Cambiar contraseña»'), async ({ page, mundo }) => {
  await page.goto('/perfil');
  const seguridad = region(page, 'Seguridad');
  await expect(seguridad).toBeVisible();
  const e = estado(mundo);
  e.vioCambiarContrasena = await page.getByRole('button', { name: 'Cambiar contraseña' }).count();
  e.vioCambiarPin = await seguridad.getByRole('button', { name: 'Cambiar PIN' }).count();
});

async function guardarPin(page: Page, actual: string, nuevo: string): Promise<Response> {
  const seguridad = region(page, 'Seguridad');
  const abrir = seguridad.getByRole('button', { name: 'Cambiar PIN' });
  if ((await abrir.count()) > 0) await abrir.click();
  await seguridad.getByLabel('PIN actual').fill(actual);
  await seguridad.getByLabel('PIN nuevo').fill(nuevo);
  return conRespuesta(page, 'POST', '/me/pin', () =>
    seguridad.getByRole('button', { name: 'Guardar PIN' }).click(),
  );
}

Cuando(exacto('Cambia el PIN con un PIN actual errado'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const r = await guardarPin(page, '999999', PIN_NUEVO);
  const cuerpo = (await r.json()) as { error: { fields?: { campo: string }[] } };
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: exigir(e.persona, 'Juan').id } });
  e.pinErrado = {
    estado: r.status(),
    campos: cuerpo.error.fields ?? [],
    intentos: u.intentos_fallidos,
  };
  await expect(region(page, 'Seguridad').getByText('El PIN actual no es correcto.')).toBeVisible();
});

Cuando(exacto('Lo cambia a 123456'), async ({ page, mundo }) => {
  const r = await guardarPin(page, PIN, '123456');
  const mensaje = 'Ese PIN es muy fácil de adivinar. Elige otro.';
  await expect(region(page, 'Seguridad').getByText(mensaje)).toBeVisible();
  estado(mundo).pinTrivial = { estado: r.status(), mensaje };
});

Cuando(exacto('Lo cambia a un PIN válido con el PIN actual correcto'), async ({ page, mundo }) => {
  const r = await guardarPin(page, PIN, PIN_NUEVO);
  estado(mundo).pinValido = r.status();
  await expect(region(page, 'Seguridad').getByText(/Cambiamos tu PIN/)).toBeVisible();
});

Entonces(exacto('No ve «Cambiar contraseña», solo «Cambiar PIN»'), ({ mundo }) => {
  const e = estado(mundo);
  expect(e.vioCambiarContrasena).toBe(0);
  expect(e.vioCambiarPin).toBe(1);
});

Entonces(
  exacto('El PIN actual errado responde 422 en pin_actual y no suma intentos de RN-SEG-03'),
  ({ mundo }) => {
    const p = exigir(estado(mundo).pinErrado, 'el PIN errado');
    expect(p.estado).toBe(422);
    expect(p.campos.map((c) => c.campo)).toEqual(['pin_actual']);
    expect(p.intentos).toBe(0);
  },
);

Entonces(exacto('123456 responde «Ese PIN es muy fácil de adivinar. Elige otro.»'), ({ mundo }) => {
  expect(exigir(estado(mundo).pinTrivial, 'el PIN trivial').estado).toBe(422);
});

Entonces(
  exacto('Con el PIN válido se guarda y se cierra la sesión del otro celular'),
  async ({ mundo }) => {
    const e = estado(mundo);
    expect(e.pinValido).toBe(204);
    const juan = exigir(e.persona, 'Juan');
    // La sesión del otro celular ya no sirve.
    const otro = await api('GET', '/me', { token: exigir(e.otroToken, 'el otro celular') });
    expect(otro.estado).toBe(401);
    // Ingresa con el PIN nuevo.
    const login = await api('POST', '/auth/login', {
      cuerpo: { identificador: juan.dni, clave: PIN_NUEVO },
    });
    expect(login.estado).toBe(200);
  },
);

// ── CP-USR-21 · Mi perfil en los portales del admin y de la consola ─────────

Dado(
  exacto('un supervisor de Planta Lima y un admin de FeSeguros con celular'),
  async ({ mundo }) => {
    const a = await crearAndina();
    const email = correoUnico('jorge.salas');
    const id = await crearUsuario(a.empresa, {
      nombres: 'Jorge',
      paterno: 'Salas',
      sede: a.sedes.lima,
      puesto: a.puestos.jefe,
      email,
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: a.sedes.lima }],
    });
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
      where: { id: a.empresa },
      select: { aseguradora_id: true },
    });
    const aa = await adminDeAseguradora(aseguradora_id);
    await bd().usuario.update({ where: { id: aa.id }, data: { celular: '+51987002002' } });
    const e = estado(mundo);
    e.andina = a;
    e.supervisor = { id, email };
    e.aa = aa;
  },
);

Cuando(
  exacto('El supervisor abre Mi perfil en el portal del admin y cambia su contraseña'),
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const sup = exigir(e.supervisor, 'el supervisor');
    await iniciarSesionEnNavegador(page, sup.id);
    await page.goto('/admin/perfil');
    await expect(page.getByRole('heading', { level: 1, name: 'Mi perfil' })).toBeVisible();
    const seguridad = region(page, 'Seguridad');
    // isVisible() no espera: las secciones aparecen al responder GET /me, después del título.
    const visible = (nombre: string) =>
      region(page, nombre)
        .waitFor({ state: 'visible', timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
    e.secciones = {
      misDatos: await visible('Mis datos'),
      contrasena:
        (await seguridad.getByRole('button', { name: 'Cambiar contraseña' }).count()) === 1,
      notificaciones: await visible('Notificaciones'),
    };
    e.claveNueva = 'Supervisa2027';
    await seguridad.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await seguridad.getByLabel('Contraseña actual').fill(CLAVE_E2E);
    await seguridad.getByLabel('Contraseña nueva').fill(e.claveNueva);
    const r = await conRespuesta(page, 'POST', '/me/password', () =>
      seguridad.getByRole('button', { name: 'Guardar contraseña' }).click(),
    );
    expect(r.status()).toBe(204);
    await expect(seguridad.getByText(/Cambiamos tu contraseña/)).toBeVisible();
  },
);

Cuando(
  exacto('El admin de FeSeguros abre Mi perfil en la consola y acepta recibir WhatsApp'),
  async ({ page, mundo }) => {
    const aa = exigir(estado(mundo).aa, 'el admin de FeSeguros');
    await page.context().clearCookies();
    await aseguradoraEnNavegador(page, aa);
    await page.goto('/consola/perfil');
    const notificaciones = region(page, 'Notificaciones');
    await expect(notificaciones).toBeVisible();
    const interruptor = notificaciones.getByRole('switch', {
      name: 'Acepto recibir mensajes por WhatsApp',
    });
    await expect(interruptor).toHaveAttribute('aria-checked', 'false');
    const r = await conRespuesta(page, 'PATCH', '/me/preferencias', () => interruptor.click());
    expect(r.status()).toBe(200);
    await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  },
);

Entonces(
  exacto('El supervisor ve Mis datos, Contraseña y Notificaciones, y su contraseña cambia'),
  async ({ mundo }) => {
    const e = estado(mundo);
    expect(e.secciones).toEqual({ misDatos: true, contrasena: true, notificaciones: true });
    const sup = exigir(e.supervisor, 'el supervisor');
    const antes = await cantidadCodigos2fa(sup.email);
    const nueva = await api('POST', '/auth/login', {
      cuerpo: { identificador: sup.email, clave: exigir(e.claveNueva, 'la clave nueva') },
    });
    expect(nueva.estado).toBe(200);
    if (nueva.cuerpo.requiere_2fa === true) await ultimoCodigo2fa(sup.email, antes + 1);
    const vieja = await api('POST', '/auth/login', {
      cuerpo: { identificador: sup.email, clave: CLAVE_E2E },
    });
    expect(vieja.estado).toBe(401);
  },
);

Entonces(
  exacto('El admin de FeSeguros queda con acepta_whatsapp = true, la fecha y quién lo registró'),
  async ({ mundo }) => {
    const aa = exigir(estado(mundo).aa, 'el admin de FeSeguros');
    const u = await bd().usuario.findUniqueOrThrow({ where: { id: aa.id } });
    expect(u.acepta_whatsapp).toBe(true);
    expect(u.fecha_aceptacion_whatsapp).toBeInstanceOf(Date);
    expect(u.whatsapp_registrado_por).toBe(aa.id);
  },
);

Entonces(exacto('El superadmin no ve Notificaciones en su perfil'), async ({ page }) => {
  await page.context().clearCookies();
  await superadminEnNavegador(page);
  await page.goto('/consola/perfil');
  await expect(region(page, 'Mis datos')).toBeVisible();
  await expect(region(page, 'Seguridad')).toBeVisible();
  await expect(region(page, 'Notificaciones')).toHaveCount(0);
});
