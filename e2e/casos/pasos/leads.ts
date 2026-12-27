/**
 * HU-S03 · Leads (#92): CP-LEA-01 a CP-LEA-11 y CP-INT-09 de leads-e-integraciones.feature
 * (RN-LEA-01 a RN-LEA-05, RN-INT-16; P-137 #258, P-138 #259). Los pasos de CP-INT-01 a CP-INT-13
 * (HU-S04) siguen en leads-e-integraciones.ts.
 *
 * Cada escenario crea su propia aseguradora (`crearAndina`) y sus admin de aseguradora: la base de la
 * e2e es compartida y el alcance del admin de aseguradora es su aseguradora (RN-ORG-02). El
 * formulario recibe `aseguradora_id` y el límite de 5 envíos por hora cuenta por IP y aseguradora,
 * así que los escenarios no se cruzan. El captcha es el de prueba de la API (CAPTCHA_DRIVER=prueba).
 *
 * «A las 10:00» (CP-LEA-06): la e2e no fija el reloj de la API. Aquí se comprueba que los dos admin
 * tienen su envío por correo y por WhatsApp; que a las 10:00 salen sin espera (y de noche esperan a
 * las 07:00, RN-NOT-02) lo prueba apps/api/test/leads.integracion.test.ts con el reloj fijo.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import {
  adminDeAseguradora,
  aseguradoraEnNavegador,
  type CuentaAseguradora,
  tokenAseguradora,
} from '../datos-aseguradora.js';
import { api, type RespuestaApi, tokenDe, URL_API } from '../datos-acceso.js';
import {
  conectarWhatsappEnBase,
  emifastSemilla,
  superadminEnNavegador,
} from '../datos-integraciones.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const CAPTCHA_PRUEBA = 'prueba-captcha-ok';
const MENSAJE_PRIVACIDAD = 'Acepta la política de privacidad para continuar.';
const MENSAJE_LIMITE = 'Ya enviaste varias solicitudes. Inténtalo en una hora.';
const MENSAJE_RUC_DUPLICADO = 'Ya existe una empresa con ese RUC.';
const RUC_CLIENTE = '20512345671';
const FLUJO_COTIZACION = '→ Leads del portal FeSeguros';

interface Llamada {
  estado: number;
  cuerpo: Record<string, unknown>;
  retryAfter?: string | null;
}

interface Estado {
  aseguradora?: string;
  ana?: CuentaAseguradora;
  carlos?: CuentaAseguradora;
  tokenAna?: string;
  tokenCarlos?: string;
  lead?: string;
  leadAjeno?: string;
  llamadas?: Record<string, Llamada>;
  correos?: Record<string, string>;
  desde?: Date;
  admins?: string[];
  rucAndina?: string;
  rucNuevo?: string;
  dniRosa?: string;
  csv?: string;
  integracion?: string;
  leadsCotizacion?: string[];
}

const estado = (mundo: Mundo) => mundo as unknown as Estado;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

/** RUC de 11 dígitos con su dígito verificador (RN-ORG-01). */
function rucValido(): string {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const base = `20${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
  const suma = pesos.reduce((s, p, i) => s + p * Number(base.charAt(i)), 0);
  const resto = 11 - (suma % 11);
  return `${base}${resto === 10 ? 0 : resto === 11 ? 1 : resto}`;
}

const error = (l: Llamada) =>
  (l.cuerpo.error ?? {}) as {
    codigo?: string;
    mensaje?: string;
    fields?: { campo: string; mensaje: string }[];
  };

function guardar(mundo: Mundo, nombre: string, r: RespuestaApi | Llamada): Llamada {
  const e = estado(mundo);
  const l = { estado: r.estado, cuerpo: r.cuerpo, retryAfter: (r as Llamada).retryAfter };
  e.llamadas = { ...e.llamadas, [nombre]: l };
  return l;
}

const llamada = (mundo: Mundo, nombre: string): Llamada =>
  exigir(estado(mundo).llamadas?.[nombre], `la llamada «${nombre}»`);

/** Aseguradora nueva (con Empresa Andina) y Ana, su admin, con token. */
async function aseguradoraConAna(mundo: Mundo): Promise<string> {
  const e = estado(mundo);
  const andina = await crearAndina();
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
    where: { id: andina.empresa },
    select: { aseguradora_id: true },
  });
  e.aseguradora = aseguradora_id;
  e.ana = await adminDeAseguradora(aseguradora_id, 'Ana');
  e.tokenAna = await tokenAseguradora(e.ana);
  return aseguradora_id;
}

/** Cuerpo del formulario público, con el captcha de prueba y la privacidad aceptada. */
function formulario(aseguradora: string, o: Record<string, unknown> = {}) {
  return {
    empresa_nombre: 'Minera Nueva S.A.',
    contacto_nombre: 'Rosa Vega',
    cargo: 'Jefa de SST',
    email: correoUnico('rosa.vega'),
    celular: '987654321',
    rango_trabajadores: '51_200',
    acepta_privacidad: true,
    captcha: CAPTCHA_PRUEBA,
    aseguradora_id: aseguradora,
    ...o,
  };
}

/** POST /public/leads sin sesión, con su Retry-After. */
async function enviarLead(cuerpo: Record<string, unknown>): Promise<Llamada> {
  const r = await fetch(`${URL_API}/v1/public/leads`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  return {
    estado: r.status,
    cuerpo: (await r.json().catch(() => ({}))) as Record<string, unknown>,
    retryAfter: r.headers.get('retry-after'),
  };
}

const leadPorCorreo = (email: string) =>
  bd().lead.findFirst({ where: { email: email.toLowerCase() } });

/** Lead creado como dueño de las tablas (sin pasar por el formulario). */
async function crearLead(
  aseguradora: string,
  o: {
    estado?: 'nuevo' | 'en_seguimiento' | 'convertido' | 'descartado';
    asesor?: string | null;
    contacto?: string;
    email?: string;
    empresa?: string;
  } = {},
): Promise<string> {
  const estadoLead = o.estado ?? 'nuevo';
  let empresa_id: string | null = null;
  if (estadoLead === 'convertido') {
    empresa_id = (
      await bd().empresa.create({
        data: {
          aseguradora_id: aseguradora,
          razon_social: 'Convertida S.A.C.',
          ruc: rucValido(),
          rubro: 'servicios',
          origen: 'lead',
          estado: 'activa',
        },
      })
    ).id;
  }
  const lead = await bd().lead.create({
    data: {
      aseguradora_id: aseguradora,
      empresa_nombre: o.empresa ?? 'Pesquera Pacífico Sur S.A.C.',
      contacto_nombre: o.contacto ?? 'Lorena Castillo',
      email: o.email ?? correoUnico('lorena.castillo'),
      celular: '987650005',
      rango_trabajadores: 'r51_200',
      acepta_privacidad: true,
      estado: estadoLead,
      asesor_id: o.asesor ?? null,
      empresa_id,
      motivo_descarte: estadoLead === 'descartado' ? 'No califica.' : null,
    },
  });
  return lead.id;
}

/** Avisos de lead (correo o WhatsApp) del usuario desde `desde`, como «canal:plantilla». */
async function enviosDesde(usuario: string, desde: Date): Promise<string[]> {
  const filas = await bd().envioMensaje.findMany({
    where: {
      usuario_id: usuario,
      creado_en: { gte: desde },
      plantilla: { clave: { startsWith: 'lead_' } },
    },
    include: { plantilla: { select: { clave: true } } },
  });
  return filas.map((f) => `${f.canal}:${f.plantilla.clave}`).sort();
}

async function abrirLead(page: Page, id: string): Promise<void> {
  await page.goto(`/consola/leads/${id}`);
  await expect(page.getByRole('link', { name: '← Volver a Leads' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
}

// ── CP-LEA-01 · Lead sin aceptar privacidad (RN-LEA-01) ─────────────────────

Dado('el formulario del portal FeSeguros', async ({ page, mundo }) => {
  const e = estado(mundo);
  e.aseguradora = (
    await crearAndina().then((a) =>
      bd().empresa.findUniqueOrThrow({
        where: { id: a.empresa },
        select: { aseguradora_id: true },
      }),
    )
  ).aseguradora_id;
  await page.goto(`/formulario-leads?aseguradora=${e.aseguradora}&utm_source=google`);
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible();
});

Cuando('Completa todo sin marcar la casilla de privacidad y envía', async ({ page, mundo }) => {
  const e = estado(mundo);
  const email = correoUnico('rosa.vega');
  e.correos = { formulario: email };
  await page.getByRole('textbox', { name: 'Empresa', exact: true }).fill('Minera Nueva S.A.');
  await page.getByLabel('Nombre y apellido').fill('Rosa Vega');
  await page.getByLabel('Cargo').fill('Jefa de SST');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Celular').fill('987654321');
  await page.getByLabel('N.º de trabajadores').selectOption('51_200');
  await page.getByLabel('No soy un robot (captcha de prueba)').check();
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/v1/public/leads')),
    page.getByRole('button', { name: 'Enviar' }).click(),
  ]);
  guardar(mundo, 'formulario', {
    estado: respuesta.status(),
    cuerpo: (await respuesta.json()) as Record<string, unknown>,
  });
});

Entonces(exacto(`Muestra «${MENSAJE_PRIVACIDAD}»`), async ({ page, mundo }) => {
  const l = llamada(mundo, 'formulario');
  expect(l.estado).toBe(422);
  expect(error(l).mensaje).toBe(MENSAJE_PRIVACIDAD);
  await expect(
    page.getByRole('alert').filter({ hasText: MENSAJE_PRIVACIDAD }).first(),
  ).toBeVisible();
  const email = exigir(estado(mundo).correos?.formulario, 'el correo');
  expect(await leadPorCorreo(email)).toBeNull();
});

// ── CP-LEA-02 · Convertir lead (RN-LEA-04) ──────────────────────────────────

Dado('un lead en seguimiento', async ({ page, mundo }) => {
  const e = estado(mundo);
  const aseguradora = await aseguradoraConAna(mundo);
  e.rucNuevo = rucValido();
  e.lead = await crearLead(aseguradora, {
    estado: 'en_seguimiento',
    asesor: exigir(e.ana, 'Ana').id,
    empresa: 'Transportes del Sur S.A.C.',
    contacto: 'Julio Ramos',
  });
  await bd().lead.update({ where: { id: e.lead }, data: { ruc: e.rucNuevo } });
  await aseguradoraEnNavegador(page, exigir(e.ana, 'Ana'));
});

Cuando('Pulsa «Convertir»', async ({ page, mundo }) => {
  const e = estado(mundo);
  await abrirLead(page, exigir(e.lead, 'el lead'));
  await page.getByRole('button', { name: 'Convertir', exact: true }).click();
  await expect(page.getByLabel('RUC')).toHaveValue(exigir(e.rucNuevo, 'el RUC'));
  await page.getByLabel('Rubro').selectOption('servicios');
  e.dniRosa = String(randomInt(10_000_000, 99_999_999));
  await page.getByLabel('Número de documento').fill(e.dniRosa);
  await page.getByLabel('Apellido paterno').fill('Ramos');
  await convertir(page, mundo, 'convertir');
  await expect(page.getByText(/quedó creada/)).toBeVisible();
});

Entonces(exacto('Se crea la empresa (origen = lead) y su admin invitado'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(llamada(mundo, 'convertir').estado).toBe(201);
  const empresa = await bd().empresa.findUniqueOrThrow({
    where: { ruc: exigir(e.rucNuevo, 'el RUC') },
  });
  expect(empresa).toMatchObject({ origen: 'lead', razon_social: 'Transportes del Sur S.A.C.' });
  const admin = await bd().usuario.findFirstOrThrow({
    where: { empresa_id: empresa.id, nro_documento: exigir(e.dniRosa, 'el DNI') },
    include: { roles: { include: { rol: true } } },
  });
  expect(admin.estado).toBe('invitado');
  expect(admin.roles.map((r) => r.rol.clave)).toEqual(['admin_empresa']);
});

Entonces('Lead en estado convertido', async ({ page, mundo }) => {
  const lead = await bd().lead.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).lead, 'el lead') },
  });
  expect(lead.estado).toBe('convertido');
  await expect(page.getByText('El lead ya se convirtió en empresa.')).toBeVisible();
});

// ── CP-LEA-03 · Lead con RUC inválido (RN-LEA-01, RN-ORG-01) ────────────────

Dado(
  'el formulario del portal FeSeguros completo y con la privacidad aceptada',
  async ({ mundo }) => {
    const e = estado(mundo);
    e.aseguradora = (
      await crearAndina().then((a) =>
        bd().empresa.findUniqueOrThrow({
          where: { id: a.empresa },
          select: { aseguradora_id: true },
        }),
      )
    ).aseguradora_id;
  },
);

Cuando('Envía con RUC 20512345678', async ({ mundo }) => {
  const e = estado(mundo);
  const cuerpo = formulario(exigir(e.aseguradora, 'la aseguradora'), { ruc: '20512345678' });
  e.correos = { ...e.correos, conRuc: cuerpo.email };
  guardar(mundo, 'conRuc', await enviarLead(cuerpo));
});

Cuando('Envía sin RUC', async ({ mundo }) => {
  const e = estado(mundo);
  const cuerpo = formulario(exigir(e.aseguradora, 'la aseguradora'));
  e.correos = { ...e.correos, sinRuc: cuerpo.email };
  guardar(mundo, 'sinRuc', await enviarLead(cuerpo));
});

Entonces(exacto('Con el RUC inválido responde 422 «El RUC no es válido.»'), async ({ mundo }) => {
  const l = llamada(mundo, 'conRuc');
  expect(l.estado).toBe(422);
  expect(error(l).fields).toContainEqual(
    expect.objectContaining({ campo: 'ruc', mensaje: 'El RUC no es válido.' }),
  );
  expect(await leadPorCorreo(exigir(estado(mundo).correos?.conRuc, 'el correo'))).toBeNull();
});

Entonces('Sin RUC, el lead se crea en estado nuevo', async ({ mundo }) => {
  expect(llamada(mundo, 'sinRuc').estado).toBe(201);
  const lead = await leadPorCorreo(exigir(estado(mundo).correos?.sinRuc, 'el correo'));
  expect(lead).toMatchObject({ estado: 'nuevo', ruc: null });
});

// ── CP-LEA-04 · Lead de una empresa que ya es cliente (RN-LEA-02, RN-LEA-05) ─

Dado(exacto(`existe la empresa cliente con RUC ${RUC_CLIENTE}`), async ({ mundo }) => {
  const e = estado(mundo);
  // El RUC del caso es único en la base: si otro escenario ya lo creó, se usa su aseguradora.
  let empresa = await bd().empresa.findUnique({ where: { ruc: RUC_CLIENTE } });
  if (empresa === null) {
    const andina = await crearAndina();
    empresa = await bd()
      .empresa.update({ where: { id: andina.empresa }, data: { ruc: RUC_CLIENTE } })
      .catch(async () => bd().empresa.findUniqueOrThrow({ where: { ruc: RUC_CLIENTE } }));
  }
  e.aseguradora = empresa.aseguradora_id;
  e.ana = await adminDeAseguradora(empresa.aseguradora_id, 'Ana');
  e.carlos = await adminDeAseguradora(empresa.aseguradora_id, 'Carlos');
});

Cuando('Envía el formulario con ese RUC', async ({ mundo }) => {
  const e = estado(mundo);
  const aseguradora = exigir(e.aseguradora, 'la aseguradora');
  // Los admin activos de la aseguradora en este momento: todos deben recibir el aviso.
  e.admins = (
    await bd().usuario.findMany({
      where: {
        aseguradora_id: aseguradora,
        empresa_id: null,
        estado: 'activo',
        eliminado_en: null,
        roles: { some: { rol: { clave: 'admin_aseguradora' } } },
      },
      select: { id: true },
    })
  ).map((u) => u.id);
  e.desde = new Date(Date.now() - 1000);
  const cuerpo = formulario(aseguradora, { ruc: RUC_CLIENTE, empresa_nombre: 'Empresa Andina' });
  e.correos = { cliente: cuerpo.email };
  guardar(mundo, 'cliente', await enviarLead(cuerpo));
});

Entonces('El lead se crea y queda marcado como empresa cliente', async ({ mundo }) => {
  expect(llamada(mundo, 'cliente').estado).toBe(201);
  const lead = await leadPorCorreo(exigir(estado(mundo).correos?.cliente, 'el correo'));
  const empresa = await bd().empresa.findUniqueOrThrow({ where: { ruc: RUC_CLIENTE } });
  expect(lead?.empresa_existente_id).toBe(empresa.id);
  estado(mundo).lead = lead?.id;
});

Entonces(
  'Todos los admin de aseguradora reciben el aviso de que ya es cliente',
  async ({ mundo }) => {
    const e = estado(mundo);
    const admins = exigir(e.admins, 'los admin');
    expect(admins.length).toBeGreaterThanOrEqual(2);
    for (const admin of admins) {
      await expect
        .poll(() => enviosDesde(admin, exigir(e.desde, 'el inicio')))
        .toContain('correo:lead_nuevo_cliente');
      const campana = await bd().notificacion.findMany({
        where: { usuario_id: admin, enlace: `/consola/leads/${exigir(e.lead, 'el lead')}` },
      });
      expect(campana).toHaveLength(1);
    }
  },
);

// ── CP-LEA-05 · Transiciones del lead (RN-LEA-03, 08 lead.estado) ───────────

Dado('un lead en estado nuevo', async ({ mundo }) => {
  const e = estado(mundo);
  e.lead = await crearLead(await aseguradoraConAna(mundo));
});

const patch = async (mundo: Mundo, nombre: string, cuerpo: Record<string, unknown>) => {
  const e = estado(mundo);
  guardar(
    mundo,
    nombre,
    await api('PATCH', `/leads/${exigir(e.lead, 'el lead')}`, {
      token: exigir(e.tokenAna, 'el token de Ana'),
      cuerpo,
    }),
  );
  const fila = await bd().lead.findUniqueOrThrow({ where: { id: exigir(e.lead, 'el lead') } });
  guardar(mundo, `${nombre}:estado`, { estado: 0, cuerpo: { estado: fila.estado } });
};

Cuando('Intenta pasarlo directo a convertido', async ({ mundo }) => {
  await patch(mundo, 'convertido', { estado: 'convertido' });
});
Cuando('Lo pasa a en_seguimiento', async ({ mundo }) => {
  await patch(mundo, 'seguimiento', { estado: 'en_seguimiento' });
});
Cuando('Intenta descartarlo sin motivo', async ({ mundo }) => {
  await patch(mundo, 'sinMotivo', { estado: 'descartado' });
});
Cuando('Lo descarta con motivo', async ({ mundo }) => {
  await patch(mundo, 'conMotivo', {
    estado: 'descartado',
    motivo_descarte: 'No realiza actividades de riesgo.',
  });
});
Cuando('Intenta devolverlo a nuevo', async ({ mundo }) => {
  await patch(mundo, 'aNuevo', { estado: 'nuevo' });
});

Entonces('El salto a convertido responde 409 TRANSICION_INVALIDA', ({ mundo }) => {
  const l = llamada(mundo, 'convertido');
  expect(l.estado).toBe(409);
  expect(error(l).codigo).toBe('TRANSICION_INVALIDA');
  expect(llamada(mundo, 'convertido:estado').cuerpo.estado).toBe('nuevo');
});
Entonces('Pasa a en_seguimiento', ({ mundo }) => {
  expect(llamada(mundo, 'seguimiento').estado).toBe(200);
  expect(llamada(mundo, 'seguimiento:estado').cuerpo.estado).toBe('en_seguimiento');
});
Entonces('Sin motivo se rechaza y sigue en_seguimiento', ({ mundo }) => {
  const l = llamada(mundo, 'sinMotivo');
  expect(l.estado).toBe(422);
  expect(error(l).fields).toContainEqual(
    expect.objectContaining({
      campo: 'motivo_descarte',
      mensaje: 'Indica el motivo del descarte.',
    }),
  );
  expect(llamada(mundo, 'sinMotivo:estado').cuerpo.estado).toBe('en_seguimiento');
});
Entonces('Con motivo queda descartado', async ({ mundo }) => {
  expect(llamada(mundo, 'conMotivo').estado).toBe(200);
  const fila = await bd().lead.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).lead, 'el lead') },
  });
  expect(fila).toMatchObject({
    estado: 'descartado',
    motivo_descarte: 'No realiza actividades de riesgo.',
  });
});
Entonces('Volver a nuevo responde 409 TRANSICION_INVALIDA', ({ mundo }) => {
  const l = llamada(mundo, 'aNuevo');
  expect(l.estado).toBe(409);
  expect(error(l).codigo).toBe('TRANSICION_INVALIDA');
  expect(llamada(mundo, 'aNuevo:estado').cuerpo.estado).toBe('descartado');
});

// ── CP-LEA-06 · Aviso de lead nuevo y contacto por WhatsApp (RN-LEA-05) ─────

Dado(
  'FeSeguros con 2 admin de aseguradora, los dos con correo y WhatsApp aceptado, a las 10:00',
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const e = estado(mundo);
    const aseguradora = await aseguradoraConAna(mundo);
    e.carlos = await adminDeAseguradora(aseguradora, 'Carlos');
    for (const [i, a] of [exigir(e.ana, 'Ana'), e.carlos].entries()) {
      await bd().usuario.update({
        where: { id: a.id },
        data: { celular: `+5198700011${String(i)}`, acepta_whatsapp: true },
      });
    }
    // WhatsApp conectado y la plantilla del aviso aprobada en Meta (el fixture las restaura).
    await conectarWhatsappEnBase();
    await bd().plantillaMensaje.update({
      where: { clave_canal: { clave: 'lead_nuevo', canal: 'whatsapp' } },
      data: { activa: true, meta_template: 'novit_lead_nuevo' },
    });
  },
);

Cuando('Llega un lead nuevo con celular 987654321', async ({ mundo }) => {
  const e = estado(mundo);
  e.desde = new Date(Date.now() - 1000);
  const cuerpo = formulario(exigir(e.aseguradora, 'la aseguradora'), { celular: '987654321' });
  const l = guardar(mundo, 'nuevo', await enviarLead(cuerpo));
  expect(l.estado).toBe(201);
  e.lead = (await leadPorCorreo(cuerpo.email))?.id;
});

Cuando('Uno de ellos abre el lead y pulsa el botón WhatsApp', async ({ page, mundo }) => {
  const e = estado(mundo);
  await aseguradoraEnNavegador(page, exigir(e.ana, 'Ana'));
  await abrirLead(page, exigir(e.lead, 'el lead'));
  // El enlace abre wa.me en otra pestaña: se comprueba su destino sin salir a internet.
  const boton = page.getByRole('link', { name: /Contactar por WhatsApp/ });
  await expect(boton).toBeVisible();
  guardar(mundo, 'whatsapp', {
    estado: 0,
    cuerpo: { href: await boton.getAttribute('href'), target: await boton.getAttribute('target') },
  });
});

Entonces('Los 2 reciben el aviso por correo y por WhatsApp', async ({ mundo }) => {
  const e = estado(mundo);
  for (const a of [exigir(e.ana, 'Ana'), exigir(e.carlos, 'Carlos')]) {
    await expect
      .poll(() => enviosDesde(a.id, exigir(e.desde, 'el inicio')))
      .toEqual(['correo:lead_nuevo', 'whatsapp:lead_nuevo']);
  }
});

Entonces(exacto('Se abre wa.me/51987654321'), ({ mundo }) => {
  const l = llamada(mundo, 'whatsapp');
  expect(l.cuerpo.href).toBe('https://wa.me/51987654321');
  expect(l.cuerpo.target).toBe('_blank');
});

// ── CP-LEA-07 · Asignación del asesor (RN-LEA-05) ───────────────────────────

Dado('un lead nuevo y dos admin de aseguradora, Ana y Carlos', async ({ mundo }) => {
  const e = estado(mundo);
  const aseguradora = await aseguradoraConAna(mundo);
  e.carlos = await adminDeAseguradora(aseguradora, 'Carlos');
  e.tokenCarlos = await tokenAseguradora(e.carlos);
  e.lead = await crearLead(aseguradora);
});

Cuando('Ana lo pasa a en_seguimiento', async ({ mundo }) => {
  const e = estado(mundo);
  const r = await api('PATCH', `/leads/${exigir(e.lead, 'el lead')}`, {
    token: exigir(e.tokenAna, 'el token de Ana'),
    cuerpo: { estado: 'en_seguimiento' },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  const fila = await bd().lead.findUniqueOrThrow({ where: { id: exigir(e.lead, 'el lead') } });
  guardar(mundo, 'trasAna', { estado: 0, cuerpo: { asesor: fila.asesor_id } });
});

Cuando(exacto('Carlos lo reasigna a su nombre con PATCH /v1/leads/{id}'), async ({ mundo }) => {
  const e = estado(mundo);
  guardar(
    mundo,
    'reasignar',
    await api('PATCH', `/leads/${exigir(e.lead, 'el lead')}`, {
      token: exigir(e.tokenCarlos, 'el token de Carlos'),
      cuerpo: { asesor_id: exigir(e.carlos, 'Carlos').id },
    }),
  );
});

Entonces('lead.asesor_id queda con Ana', ({ mundo }) => {
  expect(llamada(mundo, 'trasAna').cuerpo.asesor).toBe(exigir(estado(mundo).ana, 'Ana').id);
});

Entonces('Después de reasignarlo queda con Carlos', async ({ mundo }) => {
  const e = estado(mundo);
  expect(llamada(mundo, 'reasignar').estado).toBe(200);
  const fila = await bd().lead.findUniqueOrThrow({ where: { id: exigir(e.lead, 'el lead') } });
  expect(fila.asesor_id).toBe(exigir(e.carlos, 'Carlos').id);
});

// ── CP-LEA-08 · Captcha y límite de envíos por IP (RN-LEA-01) ───────────────

Dado('el formulario de leads insertado en el sitio de FeSeguros', async ({ mundo }) => {
  const e = estado(mundo);
  e.aseguradora = (
    await crearAndina().then((a) =>
      bd().empresa.findUniqueOrThrow({
        where: { id: a.empresa },
        select: { aseguradora_id: true },
      }),
    )
  ).aseguradora_id;
});

Cuando('Envía un lead con el captcha inválido', async ({ mundo }) => {
  const e = estado(mundo);
  const cuerpo = formulario(exigir(e.aseguradora, 'la aseguradora'), { captcha: 'no-soy-humano' });
  e.correos = { captcha: cuerpo.email };
  guardar(mundo, 'captcha', await enviarLead(cuerpo));
});

Cuando(
  'Desde la misma IP envía 5 leads válidos en una hora y luego un sexto',
  async ({ mundo }) => {
    const e = estado(mundo);
    const aseguradora = exigir(e.aseguradora, 'la aseguradora');
    for (let i = 1; i <= 5; i += 1) {
      const cuerpo = formulario(aseguradora, {
        utm: { utm_source: 'facebook', utm_campaign: `sctr-${String(i)}` },
      });
      e.correos = { ...e.correos, [`valido${String(i)}`]: cuerpo.email };
      guardar(mundo, `valido${String(i)}`, await enviarLead(cuerpo));
    }
    const sexto = formulario(aseguradora);
    e.correos = { ...e.correos, sexto: sexto.email };
    guardar(mundo, 'sexto', await enviarLead(sexto));
  },
);

Entonces('El del captcha inválido responde 422 y no crea el lead', async ({ mundo }) => {
  const l = llamada(mundo, 'captcha');
  expect(l.estado).toBe(422);
  expect(error(l).fields?.map((f) => f.campo)).toContain('captcha');
  expect(await leadPorCorreo(exigir(estado(mundo).correos?.captcha, 'el correo'))).toBeNull();
});

Entonces('Los 5 se crean en estado nuevo con sus utm', async ({ mundo }) => {
  for (let i = 1; i <= 5; i += 1) {
    expect(llamada(mundo, `valido${String(i)}`).estado).toBe(201);
    const lead = await leadPorCorreo(
      exigir(estado(mundo).correos?.[`valido${String(i)}`], 'el correo'),
    );
    expect(lead?.estado).toBe('nuevo');
    expect(lead?.utm).toEqual({ utm_source: 'facebook', utm_campaign: `sctr-${String(i)}` });
  }
});

Entonces(
  exacto(`El sexto responde 429 LIMITE «${MENSAJE_LIMITE}» con Retry-After`),
  async ({ mundo }) => {
    const l = llamada(mundo, 'sexto');
    expect(l.estado).toBe(429);
    expect(error(l)).toMatchObject({ codigo: 'LIMITE', mensaje: MENSAJE_LIMITE });
    expect(Number(l.retryAfter)).toBeGreaterThan(0);
    expect(Number(l.retryAfter)).toBeLessThanOrEqual(3600);
    expect(await leadPorCorreo(exigir(estado(mundo).correos?.sexto, 'el correo'))).toBeNull();
  },
);

// ── CP-LEA-09 · Convertir completa los datos que faltan (RN-LEA-04, RN-ORG-08) ─

Dado(
  'un lead en seguimiento sin RUC, con el contacto «Rosa Vega» y el correo rosa@example.com',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const aseguradora = await aseguradoraConAna(mundo);
    // Empresa Andina de esta aseguradora, con un RUC válido (RN-ORG-01) para el 409.
    const andina = await bd().empresa.findFirstOrThrow({
      where: { aseguradora_id: aseguradora },
    });
    e.rucAndina = rucValido();
    await bd().empresa.update({ where: { id: andina.id }, data: { ruc: e.rucAndina } });
    // rosa@example.com: el correo del caso; único en la base para el admin que se invita.
    e.correos = { rosa: `rosa.${randomUUID().slice(0, 8)}@example.com` };
    e.lead = await crearLead(aseguradora, {
      estado: 'en_seguimiento',
      asesor: exigir(e.ana, 'Ana').id,
      empresa: 'Rosa Vega Servicios',
      contacto: 'Rosa Vega',
      email: e.correos.rosa,
    });
    await aseguradoraEnNavegador(page, exigir(e.ana, 'Ana'));
  },
);

async function convertir(page: Page, mundo: Mundo, nombre: string): Promise<void> {
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/convertir') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Convertir en empresa' }).click(),
  ]);
  guardar(mundo, nombre, {
    estado: respuesta.status(),
    cuerpo: (await respuesta.json()) as Record<string, unknown>,
  });
}

Cuando(
  'El asesor pulsa «Convertir» y guarda sin RUC ni documento del admin',
  async ({ page, mundo }) => {
    await abrirLead(page, exigir(estado(mundo).lead, 'el lead'));
    await page.getByRole('button', { name: 'Convertir', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Convertir en empresa' })).toBeVisible();
    // Precargado con los datos del lead.
    await expect(page.getByLabel('Razón social')).toHaveValue('Rosa Vega Servicios');
    await expect(page.getByLabel('Nombres')).toHaveValue('Rosa');
    await expect(page.getByLabel('Correo')).toHaveValue(
      exigir(estado(mundo).correos?.rosa, 'el correo'),
    );
    await convertir(page, mundo, 'sinDatos');
    await expect(page.getByText('Revisa los datos marcados.')).toBeVisible();
  },
);

Cuando('Completa con el RUC de Empresa Andina', async ({ page, mundo }) => {
  const e = estado(mundo);
  await page.getByLabel('RUC').fill(exigir(e.rucAndina, 'el RUC de Andina'));
  await page.getByLabel('Rubro').selectOption('servicios');
  e.dniRosa = String(randomInt(10_000_000, 99_999_999));
  await page.getByLabel('Número de documento').fill(e.dniRosa);
  await page.getByLabel('Apellido paterno').fill('Vega');
  await page.getByLabel('Apellido materno').fill('Paz');
  await convertir(page, mundo, 'andina');
  await expect(page.getByText(MENSAJE_RUC_DUPLICADO)).toBeVisible();
  const fila = await bd().lead.findUniqueOrThrow({ where: { id: exigir(e.lead, 'el lead') } });
  guardar(mundo, 'trasAndina', {
    estado: 0,
    cuerpo: { estado: fila.estado, empresa: fila.empresa_id },
  });
});

Cuando(
  'Completa con un RUC válido nuevo, el rubro y el DNI y los apellidos de Rosa',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    e.rucNuevo = rucValido();
    await page.getByLabel('RUC').fill(e.rucNuevo);
    await convertir(page, mundo, 'completo');
    await expect(page.getByText(/quedó creada/)).toBeVisible();
  },
);

Entonces('Sin datos responde 422 con los campos que faltan', ({ mundo }) => {
  const l = llamada(mundo, 'sinDatos');
  expect(l.estado).toBe(422);
  expect(error(l).fields?.map((f) => f.campo)).toEqual(
    expect.arrayContaining(['ruc', 'rubro', 'admin.nro_documento', 'admin.apellido_paterno']),
  );
});

Entonces(
  exacto(
    `Con el RUC de Andina responde 409 «${MENSAJE_RUC_DUPLICADO}» y el lead sigue en seguimiento`,
  ),
  ({ mundo }) => {
    const l = llamada(mundo, 'andina');
    expect(l.estado).toBe(409);
    expect(error(l).mensaje).toBe(MENSAJE_RUC_DUPLICADO);
    expect(llamada(mundo, 'trasAndina').cuerpo).toEqual({
      estado: 'en_seguimiento',
      empresa: null,
    });
  },
);

Entonces(
  exacto(
    'Con los datos completos se crea la empresa (origen = lead), Rosa queda invitada y el lead pasa a convertido con su empresa_id y la nota «Convertido en empresa»',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    expect(llamada(mundo, 'completo').estado).toBe(201);
    const empresa = await bd().empresa.findUniqueOrThrow({
      where: { ruc: exigir(e.rucNuevo, 'el RUC nuevo') },
    });
    expect(empresa).toMatchObject({ origen: 'lead', aseguradora_id: e.aseguradora });
    const rosa = await bd().usuario.findFirstOrThrow({
      where: { empresa_id: empresa.id, nro_documento: exigir(e.dniRosa, 'el DNI') },
    });
    expect(rosa).toMatchObject({ estado: 'invitado', apellido_paterno: 'Vega' });
    const lead = await bd().lead.findUniqueOrThrow({ where: { id: exigir(e.lead, 'el lead') } });
    expect(lead).toMatchObject({ estado: 'convertido', empresa_id: empresa.id });
    const notas = await bd().leadNota.findMany({ where: { lead_id: lead.id } });
    expect(notas.map((n) => n.texto)).toEqual(['Convertido en empresa']);
  },
);

// ── CP-LEA-10 · Notas, indicadores y CSV de la bandeja (P-137 #258) ─────────

Dado(
  '3 leads nuevos, 2 en seguimiento, 1 convertido y 1 descartado de FeSeguros',
  async ({ mundo }) => {
    const e = estado(mundo);
    const aseguradora = await aseguradoraConAna(mundo);
    const ana = exigir(e.ana, 'Ana').id;
    const estados = [
      'nuevo',
      'nuevo',
      'nuevo',
      'en_seguimiento',
      'en_seguimiento',
      'convertido',
      'descartado',
    ] as const;
    for (const [i, estadoLead] of estados.entries()) {
      const id = await crearLead(aseguradora, {
        estado: estadoLead,
        asesor: estadoLead === 'nuevo' ? null : ana,
        // Un nombre con fórmula: el CSV debe neutralizarla (T-30 #245).
        empresa: i === 0 ? '=HYPERLINK("http://malo")' : `Empresa ${String(i + 1)} S.A.C.`,
      });
      if (i === 3) e.lead = id;
    }
  },
);

Cuando('Un admin de FeSeguros abre Leads', async ({ page, mundo }) => {
  await aseguradoraEnNavegador(page, exigir(estado(mundo).ana, 'Ana'));
  await page.goto('/consola/leads');
  await expect(page.getByRole('heading', { level: 1, name: 'Leads' })).toBeVisible();
});

Cuando(
  'Agrega la nota «Llamar el lunes» a un lead y filtra «Sin atender»',
  async ({ page, mundo }) => {
    await abrirLead(page, exigir(estado(mundo).lead, 'el lead'));
    await page.getByLabel('Nueva nota').fill('Llamar el lunes');
    await page.getByRole('button', { name: 'Agregar nota' }).click();
    await expect(page.getByRole('list', { name: 'Notas del lead' })).toContainText(
      'Llamar el lunes',
    );
    await page.getByRole('link', { name: '← Volver a Leads' }).click();
    await page.getByLabel('Estado').selectOption({ label: 'Sin atender' });
    await expect(page.getByText(/^3 leads · página 1 de 1$/)).toBeVisible();
  },
);

Cuando('Exporta el CSV con ese filtro', async ({ page, mundo }) => {
  const [descarga] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar CSV' }).click(),
  ]);
  estado(mundo).csv = await readFile(await descarga.path(), 'utf8');
});

Entonces('Ve 7 recibidos, 3 sin atender, 2 en seguimiento y 1 convertido', async ({ page }) => {
  const kpi = (titulo: string) =>
    page.getByRole('listitem').filter({ has: page.getByText(titulo, { exact: true }) });
  await expect(kpi('Leads recibidos')).toContainText('7');
  await expect(kpi('Sin atender')).toContainText('3');
  await expect(kpi('En seguimiento')).toContainText('2');
  await expect(kpi('Convertidos')).toContainText('1');
});

Entonces('La nota queda con su autor y su fecha, sin opción de editarla', async ({ mundo }) => {
  const e = estado(mundo);
  const notas = await bd().leadNota.findMany({
    where: { lead_id: exigir(e.lead, 'el lead'), texto: 'Llamar el lunes' },
  });
  expect(notas).toHaveLength(1);
  expect(notas[0]?.usuario_id).toBe(exigir(e.ana, 'Ana').id);
  // Ni la pantalla ni la API ofrecen editarla o borrarla.
  const token = exigir(e.tokenAna, 'el token');
  const ruta = `/leads/${exigir(e.lead, 'el lead')}/notas/${notas[0]?.id ?? ''}`;
  expect((await api('PATCH', ruta, { token, cuerpo: { texto: 'x' } })).estado).toBe(404);
  expect((await api('DELETE', ruta, { token })).estado).toBe(404);
});

Entonces(
  'El CSV trae solo los 3 leads nuevos con las columnas acordadas y sin fórmulas',
  ({ mundo }) => {
    const csv = exigir(estado(mundo).csv, 'el CSV');
    const lineas = csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lineas[0]).toBe(
      '"Fecha de recepción";"Empresa";"RUC";"Contacto";"Cargo";"Correo";"Celular";"Rango de trabajadores";"Estado";"Asesor";"Ya es cliente";"Motivo de descarte";"Fecha de conversión"',
    );
    expect(lineas).toHaveLength(4);
    expect(lineas.slice(1).every((l) => l.includes('"Nuevo"'))).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://malo"")"`);
    expect(csv).not.toMatch(/(^|;)"[=+\-@]/m);
  },
);

// ── CP-LEA-11 · Cada aseguradora ve solo sus leads (RN-ORG-02) ──────────────

Dado('un lead de FeSeguros y otro de una segunda aseguradora', async ({ mundo }) => {
  const e = estado(mundo);
  const aseguradora = await aseguradoraConAna(mundo);
  e.lead = await crearLead(aseguradora, { empresa: 'Lead propio FeSeguros' });
  const segunda = await crearAndina();
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
    where: { id: segunda.empresa },
    select: { aseguradora_id: true },
  });
  e.leadAjeno = await crearLead(aseguradora_id, { empresa: 'Lead de otra aseguradora' });
  e.carlos = await adminDeAseguradora(aseguradora_id, 'Carlos');
});

Cuando(
  'Un admin de FeSeguros abre Leads y pide el lead de la otra aseguradora por su id',
  async ({ mundo }) => {
    const e = estado(mundo);
    const token = exigir(e.tokenAna, 'el token');
    guardar(mundo, 'lista', await api('GET', '/leads', { token }));
    guardar(
      mundo,
      'ajeno',
      await api('GET', `/leads/${exigir(e.leadAjeno, 'el lead ajeno')}`, { token }),
    );
  },
);

Cuando('Intenta reasignar su lead a un admin de la otra aseguradora', async ({ mundo }) => {
  const e = estado(mundo);
  guardar(
    mundo,
    'reasignar',
    await api('PATCH', `/leads/${exigir(e.lead, 'el lead')}`, {
      token: exigir(e.tokenAna, 'el token'),
      cuerpo: { asesor_id: exigir(e.carlos, 'el admin ajeno').id },
    }),
  );
});

Cuando(exacto('Un admin_empresa de Andina pide GET /v1/leads'), async ({ mundo }) => {
  const e = estado(mundo);
  const andina = await bd().empresa.findFirstOrThrow({
    where: { aseguradora_id: exigir(e.aseguradora, 'la aseguradora') },
  });
  const admin = await crearUsuario(andina.id, {
    nombres: 'Pedro',
    paterno: 'Salazar',
    email: correoUnico('pedro.salazar'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }],
  });
  guardar(mundo, 'adminEmpresa', await api('GET', '/leads', { token: await tokenDe(admin) }));
});

Entonces('Solo ve el lead de FeSeguros y el otro responde 404 NO_ENCONTRADO', ({ mundo }) => {
  const e = estado(mundo);
  const lista = llamada(mundo, 'lista');
  expect(lista.estado).toBe(200);
  const ids = (lista.cuerpo.datos as { id: string }[]).map((l) => l.id);
  expect(ids).toEqual([exigir(e.lead, 'el lead')]);
  const ajeno = llamada(mundo, 'ajeno');
  expect(ajeno.estado).toBe(404);
  expect(error(ajeno).codigo).toBe('NO_ENCONTRADO');
});

Entonces('La reasignación responde 422 y el asesor no cambia', async ({ mundo }) => {
  expect(llamada(mundo, 'reasignar').estado).toBe(422);
  const fila = await bd().lead.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).lead, 'el lead') },
  });
  expect(fila.asesor_id).toBeNull();
});

// «El admin_empresa recibe 403 SIN_PERMISO» es el paso de consola-clientes.ts: lee la misma
// llamada `llamadas.adminEmpresa` que guarda el paso anterior.

// ── CP-INT-09 · Cotización SCTR por lead, desactivada por defecto (RN-INT-16) ─

/** Auditorías de cotización del lead en la integración (la cotización sin conexión, P-138). */
async function cotizacionesDe(integracion: string, lead: string): Promise<number> {
  const filas = await bd().registroAuditoria.findMany({
    where: {
      entidad: 'integracion',
      entidad_id: integracion,
      accion: 'integracion.cotizacion_pendiente',
    },
    select: { despues: true },
  });
  return filas.filter((f) => (f.despues as { lead_id?: string } | null)?.lead_id === lead).length;
}

Dado('la integración Emifast recién configurada', async ({ page, mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const e = estado(mundo);
  const emifast = await emifastSemilla();
  e.integracion = emifast.id;
  // Recién configurada: sin valores guardados en sus flujos (el fixture los restaura al terminar).
  await bd().integracionFlujo.deleteMany({ where: { integracion_id: emifast.id } });
  const fila = await bd().integracion.findUniqueOrThrow({
    where: { id: emifast.id },
    select: { aseguradora_id: true },
  });
  e.aseguradora = exigir(fila.aseguradora_id ?? undefined, 'la aseguradora de Emifast');
  await superadminEnNavegador(page, e.aseguradora);
  await page.goto('/consola/integraciones');
  const lista = page.getByRole('navigation', { name: 'Integraciones' });
  await lista
    .getByRole('button', { name: /Emifast/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 2, name: /Emifast/ }).first()).toBeVisible();
});

Cuando('Revisa el interruptor «Leads → cotización SCTR»', async ({ page, mundo }) => {
  const interruptor = page.getByRole('switch', { name: FLUJO_COTIZACION });
  guardar(mundo, 'interruptor', {
    estado: 0,
    cuerpo: { activo: await interruptor.getAttribute('aria-checked') },
  });
});

/** Un lead con RUC válido que no es cliente, para la aseguradora de la Emifast. */
async function leadConRuc(mundo: Mundo): Promise<string> {
  const e = estado(mundo);
  const cuerpo = formulario(exigir(e.aseguradora, 'la aseguradora'), {
    ruc: rucValido(),
    empresa_nombre: 'Agro Norte S.A.C.',
  });
  const l = await enviarLead(cuerpo);
  expect(l.estado, JSON.stringify(l.cuerpo)).toBe(201);
  const lead = exigir((await leadPorCorreo(cuerpo.email))?.id, 'el lead');
  e.leadsCotizacion = [...(e.leadsCotizacion ?? []), lead];
  return lead;
}

Cuando('Llega un lead nuevo', async ({ mundo }) => {
  await leadConRuc(mundo);
});

Cuando('El superadmin activa el interruptor y llega otro lead', async ({ page, mundo }) => {
  const interruptor = page.getByRole('switch', { name: FLUJO_COTIZACION });
  await interruptor.click();
  await expect(interruptor).toHaveAttribute('aria-checked', 'true');
  await leadConRuc(mundo);
});

Entonces('El interruptor está desactivado', ({ mundo }) => {
  expect(llamada(mundo, 'interruptor').cuerpo.activo).toBe('false');
});

Entonces('Con el primer lead no se crea cotización', async ({ mundo }) => {
  const e = estado(mundo);
  const [primero] = exigir(e.leadsCotizacion, 'los leads');
  // La cotización del segundo ya llegó (o se espera abajo): el primero nunca tiene la suya.
  expect(
    await cotizacionesDe(exigir(e.integracion, 'la integración'), exigir(primero, 'el primero')),
  ).toBe(0);
});

Entonces('Con el segundo se crea una cotización en Emifast', async ({ mundo }) => {
  const e = estado(mundo);
  const [, segundo] = exigir(e.leadsCotizacion, 'los leads');
  await expect
    .poll(() =>
      cotizacionesDe(exigir(e.integracion, 'la integración'), exigir(segundo, 'el segundo')),
    )
    .toBe(1);
});
