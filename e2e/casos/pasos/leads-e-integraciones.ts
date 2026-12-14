/**
 * Pasos de leads-e-integraciones.feature para HU-S04 (#75): CP-INT-01 a CP-INT-04, CP-INT-06 a
 * CP-INT-08 y CP-INT-11 a CP-INT-13.
 *
 * Las filas de integración son únicas: cada escenario usa el fixture `integraciones`, que toma su
 * bloqueo y al terminar las deja como estaban. Pendientes: CP-INT-05 y CP-INT-10 (en la etapa 2
 * ninguna acción de la API genera todavía un aviso; lo cubren las pruebas de integración de la API)
 * y CP-INT-09 (los leads son de la etapa 4).
 *
 * «Último 2FA hace 30 minutos» (CP-INT-01): la auditoría fija su fecha al insertar, así que el
 * superadmin entra con una sesión que no hizo 2FA en los últimos 10 minutos. «A los 3 minutos y
 * 10 segundos» (CP-INT-13) se simula moviendo el vencimiento del código, como CP-SEG-06.
 */
import { createHmac } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { expect, type Page } from '@playwright/test';
import {
  api,
  bd,
  codigoTotp,
  correosDe,
  crearCuenta,
  crearEmpresa,
  type Cuenta,
  digitos,
  mensajeError,
  type RespuestaApi,
  tokenSuperadmin,
  ultimoCodigo,
  URL_API,
} from '../datos-acceso.js';
import {
  CLAVE_CORREO_RECHAZADA,
  CLAVE_CORREO_VALIDA,
  conectarWhatsappEnBase,
  emifastSemilla,
  guardarSecretosDe,
  integracion,
  publicarDns,
  SECRETO_APP_META,
  secretosDe,
  type Superadmin,
  superadminEnNavegador,
} from '../datos-integraciones.js';
import { Cuando, Dado, Entonces } from './bdd.js';

/** Paso con el texto exacto del .feature (el texto trae «», →, / y signos). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

type Contexto = Map<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- el escenario sabe qué guardó.
function leer<T>(contexto: Contexto, clave: string): T {
  if (!contexto.has(clave)) throw new Error(`El escenario no definió «${clave}».`);
  return contexto.get(clave) as T;
}

const NO_DISPONIBLE = 'Disponible cuando se conecte la API de Emifast.';

async function abrirIntegracion(page: Page, nombre: RegExp): Promise<void> {
  await page.goto('/consola/integraciones');
  const lista = page.getByRole('navigation', { name: 'Integraciones' });
  // Con varias aseguradoras hay una Emifast por cada una: la primera es la de la semilla.
  await lista.getByRole('button', { name: nombre }).first().click();
  await expect(page.getByRole('heading', { level: 2, name: nombre }).first()).toBeVisible();
  // La elección queda en el hash de la dirección: si la pantalla se vuelve a montar, la conserva.
  await expect(page).toHaveURL(/#[0-9a-f-]{36}$/);
}

/** Ingreso por la API con el código 2FA que llega por correo. Devuelve el token. */
async function ingresar(email: string, clave: string): Promise<string> {
  const antes = (await correosDe(email)).length;
  const login = await api('POST', '/auth/login', { cuerpo: { identificador: email, clave } });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
  const verificado = await api('POST', '/auth/2fa/verificar', {
    cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: await ultimoCodigo(email, antes + 1) },
  });
  expect(verificado.estado, JSON.stringify(verificado.cuerpo)).toBe(200);
  return String(verificado.cuerpo.access_token);
}

const auditoria = (entidadId: string, accion: string, desde: Date) =>
  bd().registroAuditoria.findMany({
    where: { entidad: 'integracion', entidad_id: entidadId, accion, creado_en: { gte: desde } },
    orderBy: { creado_en: 'asc' },
  });

/** ¿Emifast acepta este client_secret en el instante `t`? Vale el actual y el anterior 24 h (RN-INT-02). */
async function secretoValido(integracionId: string, presentado: string, t: number) {
  const s = await secretosDe(integracionId);
  if (s.valores.client_secret === presentado) return true;
  return (s.anteriores.client_secret ?? []).some(
    (a) => a.valor === presentado && Date.parse(a.vence_en) > t,
  );
}

// ── CP-INT-01 · Ver secreto exige 2FA reciente (RN-SEG-11) ──────────────────

Dado('último 2FA hace 30 minutos', async ({ page, contexto, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  contexto.set('whatsapp', await conectarWhatsappEnBase());
  contexto.set('superadmin', await superadminEnNavegador(page));
  contexto.set('desde', new Date());
});

Cuando(exacto('En Integraciones → WhatsApp pulsa «Mostrar»'), async ({ page }) => {
  await abrirIntegracion(page, /WhatsApp Business/);
  await page.getByRole('button', { name: 'Mostrar Token de acceso' }).click();
});

Entonces('Pide código 2FA antes de mostrar', async ({ page, contexto }) => {
  const sa = leer<Superadmin>(contexto, 'superadmin');
  const campo = page.getByRole('textbox', { name: 'Código de verificación', exact: true });
  await expect(campo).toBeVisible();
  await expect(page.getByText('EAAe2eToken2026abc')).toHaveCount(0);
  await campo.fill(codigoTotp(sa.totp));
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('EAAe2eToken2026abc')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ocultar Token de acceso' })).toBeVisible();
});

Entonces('Queda auditado', async ({ contexto }) => {
  const sa = leer<Superadmin>(contexto, 'superadmin');
  const registros = await auditoria(
    leer<string>(contexto, 'whatsapp'),
    'integracion.revelar_secreto',
    leer<Date>(contexto, 'desde'),
  );
  expect(registros).toHaveLength(1);
  expect(registros[0]).toMatchObject({ usuario_id: sa.id, despues: { campo: 'token_acceso' } });
  expect(JSON.stringify(registros)).not.toContain('EAAe2eToken2026abc');
});

// ── CP-INT-02 · Probar conexión (RN-INT-03) ─────────────────────────────────

Dado('integración de correo activa', async ({ page, contexto, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const c = await integracion('correo');
  await bd().integracion.update({
    where: { id: c.id },
    data: { activa: true, estado: 'conectada' },
  });
  await publicarDns({});
  contexto.set('superadmin', await superadminEnNavegador(page));
  contexto.set('desde', new Date());
});

Cuando('Pulsa «Probar conexión»', async ({ page }) => {
  await abrirIntegracion(page, /Correo electrónico/);
  await page.getByRole('button', { name: 'Probar conexión' }).click();
  await expect(page.getByText(/^Correo de prueba enviado a /)).toBeVisible();
});

Entonces('Envía correo de prueba y guarda resultado y hora', async ({ page, contexto }) => {
  const sa = leer<Superadmin>(contexto, 'superadmin');
  await expect
    .poll(async () => (await correosDe(sa.email)).map((c) => c.asunto))
    .toContain('Correo de prueba · NOVIT Learning');
  const c = await integracion('correo');
  expect(c.ultima_prueba_ok).toBe(true);
  expect(c.ultima_prueba_en?.getTime()).toBeGreaterThanOrEqual(
    leer<Date>(contexto, 'desde').getTime() - 1_000,
  );
  await expect(page.getByText(/^Última prueba: .* · correcta$/)).toBeVisible();
});

// ── CP-INT-03 · Solo el superadmin configura integraciones (RN-INT-01) ──────

Dado(
  'un admin de empresa, un admin de aseguradora y un superadmin con sesión iniciada',
  async ({ contexto, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const ae = await crearCuenta('admin_empresa');
    const empresa = await bd().empresa.findUniqueOrThrow({ where: { id: ae.empresa_id ?? '' } });
    const emailAa = `ana.torres.${digitos(8)}@feseguros.test`;
    const aa = await bd().usuario.create({
      data: {
        empresa_id: null,
        aseguradora_id: empresa.aseguradora_id,
        tipo_documento: 'dni',
        nro_documento: `6${digitos(7)}`,
        nombres: 'Ana',
        apellido_paterno: 'Torres',
        email: emailAa,
        password_hash: await hash('Planta2026'),
        debe_cambiar_password: false,
        estado: 'activo',
        origen: 'manual',
      },
    });
    const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'admin_aseguradora' } });
    await bd().usuarioRol.create({ data: { usuario_id: aa.id, rol_id: rol.id } });
    contexto.set('tokens', {
      ae: await ingresar(ae.email, ae.password),
      aa: await ingresar(emailAa, 'Planta2026'),
      sa: await tokenSuperadmin(),
    });
    contexto.set('correo_antes', (await integracion('correo')).config);
    contexto.set('desde', new Date());
  },
);

type Tokens = { ae: string; aa: string; sa: string };
const CAMBIO_REMITENTE = { config: { remitente_administrador: 'avisos@novitlearning.pe' } };

Cuando(
  exacto('El admin de empresa y el de aseguradora llaman a PATCH /v1/integraciones/correo'),
  async ({ contexto }) => {
    const t = leer<Tokens>(contexto, 'tokens');
    contexto.set('rechazos', [
      await api('PATCH', '/integraciones/correo', { token: t.ae, cuerpo: CAMBIO_REMITENTE }),
      await api('PATCH', '/integraciones/correo', { token: t.aa, cuerpo: CAMBIO_REMITENTE }),
    ]);
  },
);

Cuando('El superadmin cambia el remitente del correo', async ({ contexto }) => {
  const t = leer<Tokens>(contexto, 'tokens');
  contexto.set(
    'cambio',
    await api('PATCH', '/integraciones/correo', { token: t.sa, cuerpo: CAMBIO_REMITENTE }),
  );
});

Entonces('Los dos primeros reciben 403 y nada cambia', async ({ contexto }) => {
  const [ae, aa] = leer<RespuestaApi[]>(contexto, 'rechazos');
  for (const r of [ae, aa]) {
    expect(r?.estado).toBe(403);
    expect((r?.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
  }
  // Ningún registro de los dos admins.
  const c = await integracion('correo');
  const registros = await auditoria(c.id, 'integracion.editar', leer<Date>(contexto, 'desde'));
  expect(registros).toHaveLength(1);
});

Entonces(
  'El cambio del superadmin se guarda y queda auditado, con antes y después',
  async ({ contexto }) => {
    expect(leer<RespuestaApi>(contexto, 'cambio').estado).toBe(200);
    const c = await integracion('correo');
    expect(c.config).toMatchObject({ remitente_administrador: 'avisos@novitlearning.pe' });
    const antes = leer<Record<string, unknown>>(contexto, 'correo_antes');
    const [registro] = await auditoria(c.id, 'integracion.editar', leer<Date>(contexto, 'desde'));
    expect(registro).toMatchObject({
      antes: { tipo: 'correo', remitente_administrador: antes.remitente_administrador },
      despues: { tipo: 'correo', remitente_administrador: 'avisos@novitlearning.pe' },
    });
    expect(registro?.ip).not.toBeNull();
  },
);

// ── CP-INT-04 y CP-INT-12 · Rotar el secreto de Emifast (RN-INT-02) ─────────

Dado('la integración Emifast con un secreto en uso', async ({ page, contexto, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const e = await emifastSemilla();
  const anterior = `secreto-anterior-${digitos(12)}`;
  await guardarSecretosDe(e.id, { client_secret: anterior });
  contexto.set('emifast', e.id);
  contexto.set('anterior', anterior);
  contexto.set('superadmin', await superadminEnNavegador(page));
});

Cuando('Revisa en la base cómo está guardado el secreto', async ({ contexto }) => {
  const e = await bd().integracion.findUniqueOrThrow({
    where: { id: leer<string>(contexto, 'emifast') },
  });
  contexto.set('guardado', Buffer.from(e.secretos_cifrados));
});

async function rotarEmifast(page: Page, contexto: Contexto): Promise<void> {
  await abrirIntegracion(page, /Emifast/);
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/integraciones/emifast/rotar')),
    page.getByRole('button', { name: 'Rotar Client secret' }).click(),
  ]);
  expect(respuesta.status()).toBe(200);
  contexto.set('rotado_en', Date.now());
  await expect(
    page.getByText('Se generó una clave nueva. La anterior deja de funcionar en 24 horas.'),
  ).toBeVisible();
  const s = await secretosDe(leer<string>(contexto, 'emifast'));
  contexto.set('nuevo', s.valores.client_secret);
}

Cuando('Pulsa «Rotar»', async ({ page, contexto }) => {
  await rotarEmifast(page, contexto);
});

Cuando('Usa el secreto anterior a las 23 horas y luego a las 25 horas', async ({ contexto }) => {
  const id = leer<string>(contexto, 'emifast');
  const anterior = leer<string>(contexto, 'anterior');
  const t = leer<number>(contexto, 'rotado_en');
  contexto.set('anterior_23', await secretoValido(id, anterior, t + 23 * 3_600_000));
  contexto.set('anterior_25', await secretoValido(id, anterior, t + 25 * 3_600_000));
});

Cuando('Usa el secreto nuevo', async ({ contexto }) => {
  const id = leer<string>(contexto, 'emifast');
  contexto.set(
    'nuevo_valido',
    await secretoValido(id, leer<string>(contexto, 'nuevo'), Date.now()),
  );
});

Entonces('El secreto está cifrado y nunca en claro', async ({ page, contexto }) => {
  const guardado = leer<Buffer>(contexto, 'guardado');
  const anterior = leer<string>(contexto, 'anterior');
  for (const forma of ['utf8', 'latin1', 'base64', 'hex'] as const) {
    expect(guardado.toString(forma)).not.toContain(anterior);
  }
  // La consola lo muestra enmascarado.
  await expect(page.getByText(leer<string>(contexto, 'nuevo'))).toHaveCount(0);
  await expect(page.getByText(anterior)).toHaveCount(0);
});

Entonces('«Rotar» genera un secreto nuevo', ({ contexto }) => {
  const nuevo = leer<string>(contexto, 'nuevo');
  expect(nuevo).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(nuevo).not.toBe(leer<string>(contexto, 'anterior'));
});

Entonces('El anterior funciona a las 23 horas y deja de funcionar a las 25', ({ contexto }) => {
  expect(leer<boolean>(contexto, 'anterior_23')).toBe(true);
  expect(leer<boolean>(contexto, 'anterior_25')).toBe(false);
});

Entonces('El nuevo funciona desde el inicio', ({ contexto }) => {
  expect(leer<boolean>(contexto, 'nuevo_valido')).toBe(true);
});

Dado(
  exacto('el superadmin en Integraciones → Emifast'),
  async ({ page, contexto, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const e = await emifastSemilla();
    // Sin URL ni client_id guardados: el escenario los configura desde cero.
    await bd().integracion.update({
      where: { id: e.id },
      data: { config: { url_base: null, hora_retorno: '23:59' } },
    });
    const anterior = `secreto-anterior-${digitos(12)}`;
    await guardarSecretosDe(e.id, { client_secret: anterior });
    contexto.set('emifast', e.id);
    contexto.set('anterior', anterior);
    contexto.set('client_id', `novit-learning-${digitos(6)}`);
    contexto.set('desde', new Date());
    contexto.set('superadmin', await superadminEnNavegador(page));
    await abrirIntegracion(page, /Emifast/);
  },
);

Cuando('Guarda la URL y el client_id', async ({ page, contexto }) => {
  const clientId = leer<string>(contexto, 'client_id');
  await expect(page.getByRole('heading', { level: 2, name: /Emifast/ })).toBeVisible();
  const url = page.getByRole('textbox', { name: 'URL de la API', exact: true });
  const cliente = page.getByRole('textbox', { name: 'Client ID', exact: true });
  // El campo es controlado: se vuelve a escribir hasta que la pantalla conserve el valor.
  await expect(async () => {
    await url.fill('https://api.emifast.pe/v1');
    await cliente.fill(clientId);
    await expect(url).toHaveValue('https://api.emifast.pe/v1', { timeout: 1_000 });
    await expect(cliente).toHaveValue(clientId, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(
    page.getByText(/^(Configuración de Emifast · .* guardada\.|No hay cambios por guardar\.)$/),
  ).toBeVisible();
  await expect(page.getByText(/^Configuración de Emifast · .* guardada\.$/)).toBeVisible();
});

Cuando('Pulsa «Rotar» en el secreto', async ({ page, contexto }) => {
  await rotarEmifast(page, contexto);
});

Cuando(exacto('Llama a POST /v1/integraciones/emifast/sincronizar'), async ({ contexto }) => {
  contexto.set(
    'sincronizar',
    await api('POST', '/integraciones/emifast/sincronizar', { token: await tokenSuperadmin() }),
  );
});

Entonces('La configuración se guarda y queda auditada', async ({ contexto }) => {
  const id = leer<string>(contexto, 'emifast');
  const e = await bd().integracion.findUniqueOrThrow({ where: { id } });
  expect(e.config).toMatchObject({
    url_base: 'https://api.emifast.pe/v1',
    client_id: leer<string>(contexto, 'client_id'),
  });
  const [registro] = await auditoria(id, 'integracion.editar', leer<Date>(contexto, 'desde'));
  expect(registro).toMatchObject({
    despues: {
      url_base: 'https://api.emifast.pe/v1',
      client_id: leer<string>(contexto, 'client_id'),
    },
  });
});

Entonces('El secreto nuevo queda cifrado y el anterior vence en 24 horas', async ({ contexto }) => {
  const id = leer<string>(contexto, 'emifast');
  const e = await bd().integracion.findUniqueOrThrow({ where: { id } });
  const nuevo = leer<string>(contexto, 'nuevo');
  expect(Buffer.from(e.secretos_cifrados).toString('latin1')).not.toContain(nuevo);
  const s = await secretosDe(id);
  const [anterior] = s.anteriores.client_secret ?? [];
  expect(anterior?.valor).toBe(leer<string>(contexto, 'anterior'));
  const vence = Date.parse(anterior?.vence_en ?? '') - leer<number>(contexto, 'rotado_en');
  expect(Math.abs(vence - 24 * 3_600_000)).toBeLessThan(60_000);
});

Entonces(
  '«Probar conexión» y «Sincronizar ahora» se ven deshabilitados con «Disponible cuando se conecte la API de Emifast»',
  async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Probar conexión' })).toBeDisabled();
    await expect(page.getByRole('button', { name: '⟳ Sincronizar ahora' })).toBeDisabled();
    await expect(page.getByText(NO_DISPONIBLE)).toBeVisible();
  },
);

Entonces('La llamada responde 409 CONFLICTO', ({ contexto }) => {
  const r = leer<RespuestaApi>(contexto, 'sincronizar');
  expect(r.estado).toBe(409);
  expect(r.cuerpo.error).toEqual({ codigo: 'CONFLICTO', mensaje: NO_DISPONIBLE });
});

// ── CP-INT-06 · Activar el correo sin SPF, DKIM y DMARC (RN-INT-05) ─────────

Dado(
  'la integración de correo desactivada y un dominio con SPF y DKIM correctos, sin DMARC',
  async ({ page, contexto, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const c = await integracion('correo');
    await bd().integracion.update({
      where: { id: c.id },
      data: { activa: false, estado: 'desactivada' },
    });
    await publicarDns({ 'novitlearning.pe': { spf: true, dkim: true, dmarc: false } });
    contexto.set('superadmin', await superadminEnNavegador(page));
    await abrirIntegracion(page, /Correo electrónico/);
  },
);

async function pulsarInterruptorCorreo(page: Page): Promise<number> {
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/integraciones/correo') && r.request().method() === 'PATCH',
    ),
    page.getByRole('switch', { name: 'Activar o desactivar Correo electrónico' }).click(),
  ]);
  return respuesta.status();
}

Cuando('Activa la integración', async ({ page, contexto }) => {
  contexto.set('primera', await pulsarInterruptorCorreo(page));
  contexto.set('estado_primera', await integracion('correo'));
  await expect(page.getByText(/^El dominio novitlearning\.pe no pasa DMARC\./)).toBeVisible();
});

Cuando(
  'Se publica DMARC y la activa de nuevo, con la prueba de conexión correcta',
  async ({ page, contexto }) => {
    await publicarDns({});
    contexto.set('segunda', await pulsarInterruptorCorreo(page));
  },
);

Entonces('La primera vez responde 422 y sigue desactivada', ({ contexto }) => {
  expect(leer<number>(contexto, 'primera')).toBe(422);
  const c = leer<{ activa: boolean; estado: string }>(contexto, 'estado_primera');
  expect(c.activa).toBe(false);
  expect(c.estado).not.toBe('conectada');
});

Entonces('La segunda vez queda conectada', async ({ page, contexto }) => {
  expect(leer<number>(contexto, 'segunda')).toBe(200);
  const c = await integracion('correo');
  expect(c).toMatchObject({ activa: true, estado: 'conectada', ultima_prueba_ok: true });
  await expect(
    page.getByRole('switch', { name: 'Activar o desactivar Correo electrónico' }),
  ).toHaveAttribute('aria-checked', 'true');
});

// ── CP-INT-07 · Estados de entrega de WhatsApp (RN-INT-06) ──────────────────

Dado(
  'un WhatsApp enviado desde el número verificado en Meta',
  async ({ contexto, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    await conectarWhatsappEnBase();
    const empresa = await crearEmpresa();
    const celular = `9${digitos(8)}`;
    const t = await crearCuenta('trabajador', { empresa_id: empresa, nombres: 'Norma' });
    await bd().usuario.update({
      where: { id: t.id },
      data: {
        celular: `+51${celular}`,
        acepta_whatsapp: true,
        fecha_aceptacion_whatsapp: new Date(),
      },
    });
    const plantilla = await bd().plantillaMensaje.findUniqueOrThrow({
      where: { clave_canal: { clave: 'certificado_por_vencer', canal: 'whatsapp' } },
    });
    const proveedorId = `wamid.e2e.${digitos(12)}`;
    const envio = await bd().envioMensaje.create({
      data: {
        empresa_id: empresa,
        usuario_id: t.id,
        plantilla_id: plantilla.id,
        canal: 'whatsapp',
        destino: `+51${celular}`,
        estado: 'enviado',
        intentos: 1,
        proveedor_id: proveedorId,
      },
    });
    contexto.set('envio', envio.id);
    contexto.set('proveedor_id', proveedorId);
    contexto.set(
      'bitacora',
      `certificado_por_vencer → +51 ${celular.slice(0, 3)} *** ${celular.slice(6)}`,
    );
    contexto.set('token', await tokenSuperadmin());
    contexto.set('estados', []);
    contexto.set('bitacoras', []);
  },
);

async function avisoDeMeta(contexto: Contexto, estado: string): Promise<void> {
  const cuerpo = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          { value: { statuses: [{ id: leer<string>(contexto, 'proveedor_id'), status: estado }] } },
        ],
      },
    ],
  });
  const r = await fetch(`${URL_API}/v1/webhooks/whatsapp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': `sha256=${createHmac('sha256', SECRETO_APP_META).update(cuerpo).digest('hex')}`,
    },
    body: cuerpo,
  });
  expect(r.status).toBe(200);
  const envio = await bd().envioMensaje.findUniqueOrThrow({
    where: { id: leer<string>(contexto, 'envio') },
  });
  leer<string[]>(contexto, 'estados').push(envio.estado);
  const lista = await api('GET', '/integraciones', { token: leer<string>(contexto, 'token') });
  const wa = (lista.cuerpo as unknown as { tipo: string; actividad: { mensaje: string }[] }[]).find(
    (i) => i.tipo === 'whatsapp',
  );
  leer<string[][]>(contexto, 'bitacoras').push((wa?.actividad ?? []).map((a) => a.mensaje));
}

Cuando('El webhook informa entregado', async ({ contexto }) => {
  await avisoDeMeta(contexto, 'delivered');
});

Cuando('El webhook informa leído', async ({ contexto }) => {
  await avisoDeMeta(contexto, 'read');
});

Cuando('Se intenta activar la integración con un número sin verificar', async ({ contexto }) => {
  const token = leer<string>(contexto, 'token');
  expect(
    (await api('PATCH', '/integraciones/whatsapp', { token, cuerpo: { activa: false } })).estado,
  ).toBe(200);
  expect(
    (
      await api('PATCH', '/integraciones/whatsapp', {
        token,
        cuerpo: { config: { numero_id: '0123456789' } },
      })
    ).estado,
  ).toBe(200);
  contexto.set(
    'activar',
    await api('PATCH', '/integraciones/whatsapp', { token, cuerpo: { activa: true } }),
  );
});

Entonces('envio_mensaje.estado pasa a entregado y luego a leido', ({ contexto }) => {
  expect(leer<string[]>(contexto, 'estados')).toEqual(['entregado', 'leido']);
});

Entonces('La bitácora de envíos muestra cada estado', ({ contexto }) => {
  const destino = leer<string>(contexto, 'bitacora');
  const [trasEntregado, trasLeido] = leer<string[][]>(contexto, 'bitacoras');
  expect(trasEntregado).toContain(`Entregado: ${destino}`);
  expect(trasLeido).toContain(`Leído: ${destino}`);
});

Entonces('Con el número sin verificar, la integración no queda conectada', async ({ contexto }) => {
  const r = leer<RespuestaApi>(contexto, 'activar');
  expect(r.estado).toBe(422);
  expect(mensajeError(r)).toBe('El número no está verificado en Meta.');
  const w = await integracion('whatsapp');
  expect(w.activa).toBe(false);
  expect(w.estado).not.toBe('conectada');
});

// ── CP-INT-08 · Parámetros del token de seguridad (RN-INT-07) ───────────────

Dado(
  'la integración token_2fa con 5 min, 6 dígitos, 3 intentos y 30 días',
  async ({ contexto, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const t = await integracion('token_2fa');
    await bd().integracion.update({
      where: { id: t.id },
      data: { config: { vigencia_min: 5, digitos: 6, intentos: 3, recordar_dispositivo_dias: 30 } },
    });
    contexto.set('token', await tokenSuperadmin());
    contexto.set('fuera', []);
  },
);

async function guardarToken(contexto: Contexto, config: Record<string, number>) {
  const r = await api('PATCH', '/integraciones/token_2fa', {
    token: leer<string>(contexto, 'token'),
    cuerpo: { config },
  });
  return { r, config: (await integracion('token_2fa')).config };
}

Cuando('Guarda una vigencia de 2 y luego de 11 minutos', async ({ contexto }) => {
  for (const v of [2, 11])
    leer<unknown[]>(contexto, 'fuera').push(await guardarToken(contexto, { vigencia_min: v }));
});

Cuando('Guarda códigos de 5 y luego de 9 dígitos', async ({ contexto }) => {
  for (const d of [5, 9])
    leer<unknown[]>(contexto, 'fuera').push(await guardarToken(contexto, { digitos: d }));
});

Cuando('Guarda 3 y 10 minutos, y 6 y 8 dígitos', async ({ contexto }) => {
  contexto.set('limites', [
    await guardarToken(contexto, { vigencia_min: 3, digitos: 6 }),
    await guardarToken(contexto, { vigencia_min: 10, digitos: 8 }),
  ]);
});

Entonces('Fuera de rango responde 422 y no cambia nada', ({ contexto }) => {
  const fuera = leer<{ r: RespuestaApi; config: unknown }[]>(contexto, 'fuera');
  expect(fuera.map((f) => f.r.estado)).toEqual([422, 422, 422, 422]);
  expect(fuera.map((f) => mensajeError(f.r))).toEqual(
    [
      'Revisa los datos marcados.',
      'Revisa los datos marcados.',
      'Revisa los datos marcados.',
      'Revisa los datos marcados.',
    ].map((m, i) => (fuera[i] ? mensajeError(fuera[i].r) : m)),
  );
  for (const f of fuera) {
    expect(f.config).toMatchObject({
      vigencia_min: 5,
      digitos: 6,
      intentos: 3,
      recordar_dispositivo_dias: 30,
    });
  }
  const campos = fuera.map(
    (f) => (f.r.cuerpo.error as { fields?: { mensaje: string }[] }).fields?.[0]?.mensaje,
  );
  expect(campos).toEqual([
    'La vigencia del código va de 3 a 10 minutos.',
    'La vigencia del código va de 3 a 10 minutos.',
    'El código tiene de 6 a 8 dígitos.',
    'El código tiene de 6 a 8 dígitos.',
  ]);
});

Entonces('Los valores límite se guardan', { tags: '@CP-INT-08' }, ({ contexto }) => {
  const [minimos, maximos] = leer<{ r: RespuestaApi; config: unknown }[]>(contexto, 'limites');
  expect(minimos?.r.estado).toBe(200);
  expect(minimos?.config).toMatchObject({ vigencia_min: 3, digitos: 6 });
  expect(maximos?.r.estado).toBe(200);
  expect(maximos?.config).toMatchObject({
    vigencia_min: 10,
    digitos: 8,
    intentos: 3,
    recordar_dispositivo_dias: 30,
  });
});

// ── CP-INT-11 · Rotar la clave del correo (RN-INT-02, decisión #105) ────────

Dado('la integración de correo conectada', async ({ page, contexto, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const c = await integracion('correo');
  await bd().integracion.update({
    where: { id: c.id },
    data: { activa: true, estado: 'conectada' },
  });
  await guardarSecretosDe(c.id, { api_key: 're_e2e_clave_anterior_2026' });
  contexto.set('correo', c.id);
  contexto.set('desde', new Date());
  contexto.set('superadmin', await superadminEnNavegador(page));
  await abrirIntegracion(page, /Correo electrónico/);
});

async function rotarCorreo(page: Page, clave: string): Promise<number> {
  const dialogo = page.getByRole('form', { name: 'Rotar Clave de la API del proveedor' });
  if (!(await dialogo.isVisible())) {
    await page.getByRole('button', { name: 'Rotar Clave de la API del proveedor' }).click();
  }
  await dialogo.getByLabel('Nueva clave de la api del proveedor').fill(clave);
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/integraciones/correo/rotar')),
    dialogo.getByRole('button', { name: 'Probar y reemplazar' }).click(),
  ]);
  return respuesta.status();
}

Cuando('Pulsa «Rotar» y pega una clave que el proveedor rechaza', async ({ page, contexto }) => {
  contexto.set('primera', await rotarCorreo(page, CLAVE_CORREO_RECHAZADA));
  await expect(
    page.getByText('El proveedor rechazó la clave nueva. Sigue en uso la anterior.'),
  ).toBeVisible();
  contexto.set(
    'tras_primera',
    (await secretosDe(leer<string>(contexto, 'correo'))).valores.api_key,
  );
});

Cuando('Pulsa «Rotar» y pega una clave válida', async ({ page, contexto }) => {
  contexto.set('segunda', await rotarCorreo(page, CLAVE_CORREO_VALIDA));
  await expect(
    page.getByText('La clave nueva pasó la prueba y reemplazó a la anterior.'),
  ).toBeVisible();
});

Entonces('La primera falla la prueba y la clave anterior sigue en uso', ({ contexto }) => {
  expect(leer<number>(contexto, 'primera')).toBe(422);
  expect(leer<string>(contexto, 'tras_primera')).toBe('re_e2e_clave_anterior_2026');
});

Entonces(
  'La segunda pasa la prueba y reemplaza a la anterior en el momento',
  async ({ contexto }) => {
    expect(leer<number>(contexto, 'segunda')).toBe(200);
    const s = await secretosDe(leer<string>(contexto, 'correo'));
    expect(s.valores.api_key).toBe(CLAVE_CORREO_VALIDA);
    expect(s.anteriores.api_key ?? []).toEqual([]);
  },
);

Entonces('Los cambios quedan auditados, sin mostrar las claves', async ({ page, contexto }) => {
  const registros = await auditoria(
    leer<string>(contexto, 'correo'),
    'integracion.rotar_secreto',
    leer<Date>(contexto, 'desde'),
  );
  expect(registros.map((r) => (r.despues as { ok: boolean }).ok)).toEqual([false, true]);
  const texto = JSON.stringify(registros);
  for (const clave of [CLAVE_CORREO_RECHAZADA, CLAVE_CORREO_VALIDA, 're_e2e_clave_anterior_2026']) {
    expect(texto).not.toContain(clave);
    await expect(page.getByText(clave)).toHaveCount(0);
  }
});

// ── CP-INT-13 · Los parámetros del token cambian el 2FA (RN-INT-07) ─────────

Dado(
  'el token de seguridad con 5 minutos y 6 dígitos, y la admin de Empresa Andina sin dispositivo recordado',
  async ({ contexto, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const t = await integracion('token_2fa');
    await bd().integracion.update({
      where: { id: t.id },
      data: { config: { vigencia_min: 5, digitos: 6, intentos: 3, recordar_dispositivo_dias: 30 } },
    });
    const empresa = await crearEmpresa();
    const admin = await crearCuenta('admin_empresa', {
      empresa_id: empresa,
      nombres: 'María',
      apellido: 'Fuentes',
    });
    // Otra admin que pidió su código antes del cambio y aún no lo usa.
    const otra = await crearCuenta('admin_empresa', {
      empresa_id: empresa,
      nombres: 'Rosa',
      apellido: 'Quispe',
    });
    const antes = (await correosDe(otra.email)).length;
    const pendiente = await api('POST', '/auth/login', {
      cuerpo: { identificador: otra.email, clave: otra.password },
    });
    expect(pendiente.estado).toBe(200);
    contexto.set('admin', admin);
    contexto.set('pendiente', {
      desafio: String(pendiente.cuerpo.desafio_id),
      codigo: await ultimoCodigo(otra.email, antes + 1),
      emitido: Date.now(),
    });
    contexto.set('token', await tokenSuperadmin());
  },
);

Cuando('El superadmin guarda 3 minutos y 8 dígitos', async ({ contexto }) => {
  const r = await api('PATCH', '/integraciones/token_2fa', {
    token: leer<string>(contexto, 'token'),
    cuerpo: { config: { vigencia_min: 3, digitos: 8 } },
  });
  expect(r.estado).toBe(200);
});

Cuando('La admin ingresa y recibe su código', async ({ contexto }) => {
  const admin = leer<Cuenta>(contexto, 'admin');
  const antes = (await correosDe(admin.email)).length;
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: admin.email, clave: admin.password },
  });
  expect(login.estado).toBe(200);
  expect(login.cuerpo).toMatchObject({ requiere_2fa: true, digitos: 8, vigencia_min: 3 });
  contexto.set('desafio', String(login.cuerpo.desafio_id));
  contexto.set('codigo', await ultimoCodigo(admin.email, antes + 1));
});

Cuando('Ingresa el código a los 3 minutos y 10 segundos', async ({ contexto }) => {
  const desafio = await bd().codigoVerificacion.findUniqueOrThrow({
    where: { id: leer<string>(contexto, 'desafio') },
  });
  const vigencia = desafio.expira_en.getTime() - desafio.creado_en.getTime();
  contexto.set('vigencia', vigencia);
  // 3 min 10 s después de emitido: vencido hace 10 segundos.
  await bd().codigoVerificacion.update({
    where: { id: desafio.id },
    data: { expira_en: new Date(Date.now() - 10_000) },
  });
  contexto.set(
    'verificar',
    await api('POST', '/auth/2fa/verificar', {
      cuerpo: { desafio_id: desafio.id, codigo: leer<string>(contexto, 'codigo') },
    }),
  );
});

Entonces('El código tiene 8 dígitos', ({ contexto }) => {
  expect(leer<string>(contexto, 'codigo')).toMatch(/^\d{8}$/);
  expect(Math.abs(leer<number>(contexto, 'vigencia') - 3 * 60_000)).toBeLessThan(5_000);
});

Entonces('Responde «El código venció. Te enviamos uno nuevo.»', ({ contexto }) => {
  const r = leer<RespuestaApi>(contexto, 'verificar');
  expect(r.estado).toBe(401);
  expect(mensajeError(r)).toBe('El código venció. Te enviamos uno nuevo.');
});

Entonces(
  'El código anterior al cambio, si estaba pendiente, sigue con sus 5 minutos y 6 dígitos',
  async ({ contexto }) => {
    const p = leer<{ desafio: string; codigo: string; emitido: number }>(contexto, 'pendiente');
    expect(p.codigo).toMatch(/^\d{6}$/);
    const desafio = await bd().codigoVerificacion.findUniqueOrThrow({ where: { id: p.desafio } });
    expect(Math.abs(desafio.expira_en.getTime() - p.emitido - 5 * 60_000)).toBeLessThan(15_000);
    const r = await api('POST', '/auth/2fa/verificar', {
      cuerpo: { desafio_id: p.desafio, codigo: p.codigo },
    });
    expect(r.estado).toBe(200);
  },
);
