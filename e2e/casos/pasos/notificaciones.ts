/**
 * Pasos de notificaciones.feature: CP-NOT-08 (#95 M4) y CP-NOT-04, 05 y 06 (#95 B7).
 *
 * CP-NOT-08 se prueba sin la contradicción de su «Dado»: un trabajador pre_matriculado no puede
 * tener certificados (no ingresa ni rinde) ni «ingresar» a ver la campana. Se prueba con un
 * trabajador activo que ingresa con DNI y PIN, sin correo y sin WhatsApp aceptado; la corrección del
 * texto del caso se consultó a NOVIT en P-131 (#248).
 *
 * El job diario de las 00:05 corre a mano (`tarea-certificados`, datos-certificados.ts) con un
 * momento pasado: el aviso que espera a las 07:00 (RN-NOT-02) ya puede salir, así que «llegan las
 * 07:00» queda cubierto cuando la cola se vacía.
 */
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash } from '@node-rs/argon2';
import { expect, type Page } from '@playwright/test';
import {
  type Andina,
  bd,
  CLAVE_E2E,
  correoUnico,
  crearAndina,
  crearUsuario,
  dniAleatorio,
} from '../datos.js';
import { iniciarSesionEnNavegador, URL_API } from '../datos-acceso.js';
import {
  a005,
  certificarEn,
  correrTarea,
  dia,
  matriculaAprobada,
  type ResumenTarea,
} from '../datos-certificados.js';
import { conectarWhatsappEnBase, SECRETO_APP_META } from '../datos-integraciones.js';
import { crearCursoReporte } from '../datos-reportes.js';
import { CARPETA_WHATSAPP } from '../rutas.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface SoloApp {
  empresa: string;
  usuario: string;
  dni: string;
  certificado: string;
  titulo: string;
  resumen?: ResumenTarea;
}

function soloApp(mundo: Mundo): SoloApp {
  const e = mundo.soloApp as SoloApp | undefined;
  if (e === undefined) throw new Error('Falta el trabajador del escenario.');
  return e;
}

// ── CP-NOT-08 · Sin correo ni WhatsApp, solo la notificación en la app (RN-NOT-01) ──

Dado(
  exacto(
    'un trabajador pre_matriculado sin correo y sin WhatsApp aceptado, con un certificado que pasa a por vencer',
  ),
  async ({ mundo }) => {
    const a = await crearAndina();
    const dni = dniAleatorio();
    // Activo, sin correo y con celular, pero sin aceptar WhatsApp: ingresa con DNI y PIN.
    const u = await bd().usuario.create({
      data: {
        empresa_id: a.empresa,
        sede_id: a.sedes.lima,
        tipo_documento: 'dni',
        nro_documento: dni,
        nombres: 'Pedro',
        apellido_paterno: 'Mamani',
        email: null,
        celular: '987654321',
        acepta_whatsapp: false,
        password_hash: await hash(CLAVE_E2E),
        debe_cambiar_password: false,
        estado: 'activo',
        origen: 'manual',
      },
    });
    const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    await bd().usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
    const curso = await crearCursoReporte(a.empresa, 'Uso correcto de EPP');
    const m = await matriculaAprobada({ empresa: a.empresa, usuario: u.id, curso: curso.id });
    // El job corre el 05/11/2026: el certificado vence el 05/12/2026, a 30 días (la alerta por
    // defecto de la empresa).
    const c = await certificarEn(m, { estado: 'vigente', emitido: dia('2025-12-05') });
    mundo.soloApp = {
      empresa: a.empresa,
      usuario: u.id,
      dni,
      certificado: c.id,
      titulo: curso.titulo,
    } satisfies SoloApp;
  },
);

Cuando(exacto('Corre el job diario y llegan las 07:00'), async ({ mundo }) => {
  const e = soloApp(mundo);
  e.resumen = await correrTarea([e.empresa], a005(dia('2026-11-05')));
});

Entonces(exacto('No se crea ningún envío de correo ni de WhatsApp'), async ({ mundo }) => {
  const e = soloApp(mundo);
  expect(e.resumen).toMatchObject({ por_vencer: 1 });
  const cert = await bd().certificado.findUniqueOrThrow({ where: { id: e.certificado } });
  expect(cert.estado).toBe('por_vencer');
  // Ningún envio_mensaje, ni de correo ni de WhatsApp, para el trabajador.
  expect(await bd().envioMensaje.count({ where: { usuario_id: e.usuario } })).toBe(0);
  // El aviso quedó solo en la campana.
  expect(
    await bd().notificacion.count({ where: { usuario_id: e.usuario, tipo: 'vencimiento' } }),
  ).toBe(1);
});

Entonces(exacto('El trabajador ve el aviso en la campana al ingresar'), async ({ page, mundo }) => {
  const e = soloApp(mundo);
  // Ingresa con su DNI y su PIN: sin correo no hay 2FA por correo.
  await page.goto('/ingresar');
  await page.getByLabel('Correo o DNI').fill(e.dni);
  await page.getByLabel('Contraseña o PIN').fill(CLAVE_E2E);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).not.toHaveURL(/\/ingresar/, { timeout: 20_000 });
  const boton = page.getByRole('button', { name: 'Notificaciones, 1 sin leer' });
  await expect(boton).toBeVisible({ timeout: 20_000 });
  await boton.click();
  const panel = page.getByRole('region', { name: 'Notificaciones' });
  await expect(panel.getByRole('listitem')).toHaveCount(1);
  await expect(panel.getByRole('listitem').first()).toContainText(
    // RN-CER-05 (P-103): el texto del aviso de por vencer.
    `Tu certificado de ${e.titulo} vence el 05/12/2026. Ya puedes hacer la recertificación.`,
  );
});

// ── Avisos por WhatsApp: CP-NOT-04, CP-NOT-05 y CP-NOT-06 (#95 B7) ─────────────
//
// El generador de avisos es el job diario de certificados: cada «se genera» crea un certificado
// que pasa a por vencer y corre el job de ese día, que manda el aviso «certificado_por_vencer» por
// el canal de RN-NOT-01. Las filas de integración son únicas: estos escenarios usan el fixture
// `integraciones`, que toma su bloqueo y al terminar las deja como estaban. El canal se decide al
// crear el envío; de noche en Lima (RN-NOT-02) el envío espera a las 07:00 en la cola del job y la
// salida no se puede comprobar.

interface Aviso {
  id: string;
  canal: 'correo' | 'whatsapp';
  estado: string;
  plantilla: string;
  proveedor_id: string | null;
}

interface ConWhatsapp {
  andina: Andina;
  usuario: string;
  integracion: string;
  /** Día del próximo job (cada aviso usa el siguiente). */
  dia: number;
  avisos: Aviso[][];
  consentimiento?: { acepta_whatsapp: boolean; fecha_aceptacion_whatsapp: Date | null };
}

function conWhatsapp(mundo: Mundo): ConWhatsapp {
  const e = mundo.conWhatsapp as ConWhatsapp | undefined;
  if (e === undefined) throw new Error('Falta el trabajador con WhatsApp del escenario.');
  return e;
}

/** RN-NOT-02: de 21:00 a 07:00 de Lima los avisos esperan a las 07:00 en la cola. */
function esDeNocheEnLima(): boolean {
  const hora = Number(
    new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  return hora >= 21 || hora < 7;
}

/** Trabajadora con correo y celular, en una Empresa Andina nueva, y WhatsApp conectado. */
async function trabajadoraConCelular(mundo: Mundo, acepta: boolean): Promise<ConWhatsapp> {
  const integracion = await conectarWhatsappEnBase();
  const andina = await crearAndina();
  const usuario = await crearUsuario(andina.empresa, {
    nombres: 'Norma',
    paterno: 'Quispe',
    email: correoUnico('norma.quispe'),
    verificado: true,
    clave: CLAVE_E2E,
  });
  await bd().usuario.update({
    where: { id: usuario },
    data: {
      celular: `9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      acepta_whatsapp: acepta,
      fecha_aceptacion_whatsapp: acepta ? new Date() : null,
      whatsapp_registrado_por: acepta ? andina.maria : null,
    },
  });
  const e: ConWhatsapp = { andina, usuario, integracion, dia: 5, avisos: [] };
  mundo.conWhatsapp = e;
  return e;
}

/** La plantilla de WhatsApp del aviso de por vencer, aprobada o no en Meta (RN-NOT-04). */
const plantillaWhatsapp = (aprobada: boolean) =>
  bd().plantillaMensaje.update({
    where: { clave: 'certificado_por_vencer_whatsapp' },
    data: aprobada
      ? { activa: true, meta_template: 'novit_certificado_por_vencer' }
      : { activa: false, meta_template: null },
  });

/**
 * Genera un aviso de por vencer: un certificado que vence a 30 días del job (la alerta por defecto)
 * y el job de ese día de noviembre de 2026. Devuelve los envíos nuevos de la trabajadora.
 */
async function generarAviso(e: ConWhatsapp): Promise<Aviso[]> {
  // El «Dado» del escenario: WhatsApp conectado y la plantilla como la dejó el paso. Se vuelve a
  // fijar justo antes del job (el escenario tiene el bloqueo de las integraciones).
  const plantilla = await bd().plantillaMensaje.findUniqueOrThrow({
    where: { clave: 'certificado_por_vencer_whatsapp' },
    select: { activa: true, meta_template: true },
  });
  await conectarWhatsappEnBase();
  await bd().plantillaMensaje.update({
    where: { clave: 'certificado_por_vencer_whatsapp' },
    data: plantilla,
  });
  const d = String(e.dia).padStart(2, '0');
  e.dia += 1;
  const curso = await crearCursoReporte(e.andina.empresa, 'Uso correcto de EPP');
  const m = await matriculaAprobada({
    empresa: e.andina.empresa,
    usuario: e.usuario,
    curso: curso.id,
  });
  await certificarEn(m, { estado: 'vigente', emitido: dia(`2025-12-${d}`) });
  const antes = new Set(e.avisos.flat().map((a) => a.id));
  const resumen = await correrTarea([e.andina.empresa], a005(dia(`2026-11-${d}`)));
  expect(resumen.por_vencer).toBe(1);
  const envios = await bd().envioMensaje.findMany({
    where: { usuario_id: e.usuario },
    orderBy: { creado_en: 'asc' },
    include: { plantilla: { select: { clave: true } } },
  });
  const nuevos = envios
    .filter((x) => !antes.has(x.id))
    .map((x) => ({
      id: x.id,
      canal: x.canal,
      estado: x.estado,
      plantilla: x.plantilla.clave,
      proveedor_id: x.proveedor_id,
    }));
  e.avisos.push(nuevos);
  return nuevos;
}

/** Comprueba el WhatsApp de un aviso: su plantilla aprobada y, de día, que salió (JSON local). */
async function salioPorWhatsapp(avisos: readonly Aviso[]): Promise<void> {
  expect(avisos).toHaveLength(1);
  const [a] = avisos;
  expect(a).toMatchObject({ canal: 'whatsapp', plantilla: 'certificado_por_vencer_whatsapp' });
  if (esDeNocheEnLima()) {
    expect(['en_cola', 'enviado']).toContain(a?.estado);
    return;
  }
  expect(a?.estado).toBe('enviado');
  const mensaje = JSON.parse(
    await readFile(join(CARPETA_WHATSAPP, `${a?.proveedor_id ?? ''}.json`), 'utf8'),
  ) as { plantilla: string };
  expect(mensaje.plantilla).toBe('novit_certificado_por_vencer');
}

function salioPorCorreo(avisos: readonly Aviso[]): void {
  expect(avisos).toHaveLength(1);
  expect(avisos[0]).toMatchObject({ canal: 'correo', plantilla: 'certificado_por_vencer' });
}

// CP-NOT-04 · WhatsApp solo con plantilla aprobada (RN-NOT-04)

Dado(
  exacto('un trabajador con acepta_whatsapp = true y sin conversación en las últimas 24 horas'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    // Sin conversación abierta: Meta solo acepta mensajes con plantilla aprobada.
    await trabajadoraConCelular(mundo, true);
  },
);

Cuando(exacto('Se genera un WhatsApp con una plantilla sin aprobar en Meta'), async ({ mundo }) => {
  await plantillaWhatsapp(false);
  await generarAviso(conWhatsapp(mundo));
});

Cuando(exacto('Se genera un WhatsApp con una plantilla aprobada'), async ({ mundo }) => {
  await plantillaWhatsapp(true);
  await generarAviso(conWhatsapp(mundo));
});

Entonces(exacto('El primero no se envía'), async ({ mundo }) => {
  const e = conWhatsapp(mundo);
  // No sale por WhatsApp: va por correo (RN-NOT-01) y queda en la actividad (P-105).
  salioPorCorreo(e.avisos[0] ?? []);
  const actividad = await bd().registroAuditoria.findMany({
    where: { entidad_id: e.integracion, accion: 'integracion.plantilla_sin_aprobar' },
    orderBy: { creado_en: 'desc' },
    take: 1,
  });
  expect(actividad[0]?.despues).toMatchObject({ plantilla: 'certificado_por_vencer_whatsapp' });
});

Entonces(exacto('El segundo se envía con la plantilla aprobada'), async ({ mundo }) => {
  await salioPorWhatsapp(conWhatsapp(mundo).avisos[1] ?? []);
});

// CP-NOT-05 · Dar y retirar el consentimiento desde el perfil (RN-NOT-05)

/** Pulsa el interruptor de WhatsApp de «Perfil › Notificaciones» y espera el PATCH. */
async function interruptorWhatsapp(page: Page, queda: boolean): Promise<void> {
  const interruptor = page.getByRole('switch', { name: 'Acepto recibir mensajes por WhatsApp' });
  await expect(interruptor).toHaveAttribute('aria-checked', String(!queda));
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/me/preferencias') && r.request().method() === 'PATCH',
    ),
    interruptor.click(),
  ]);
  expect(respuesta.status()).toBe(200);
  await expect(interruptor).toHaveAttribute('aria-checked', String(queda));
}

Dado(
  exacto('un trabajador con celular, correo y acepta_whatsapp = false'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    await plantillaWhatsapp(true);
    const e = await trabajadoraConCelular(mundo, false);
    // «Al retirarlo, acepta_whatsapp = false» (usuarios.ts, CP-NOT-07) lee a este trabajador.
    mundo.altaId = e.usuario;
  },
);

Cuando(exacto('Acepta WhatsApp en su perfil'), async ({ page, mundo }) => {
  const e = conWhatsapp(mundo);
  await iniciarSesionEnNavegador(page, e.usuario);
  await page.goto('/perfil');
  await interruptorWhatsapp(page, true);
  e.consentimiento = await bd().usuario.findUniqueOrThrow({
    where: { id: e.usuario },
    select: { acepta_whatsapp: true, fecha_aceptacion_whatsapp: true },
  });
});

Cuando(exacto('Se genera una notificación'), async ({ mundo }) => {
  await generarAviso(conWhatsapp(mundo));
});

Cuando(exacto('Retira el consentimiento en su perfil'), async ({ page }) => {
  await page.reload();
  await interruptorWhatsapp(page, false);
});

Cuando(exacto('Se genera otra notificación'), async ({ mundo }) => {
  await generarAviso(conWhatsapp(mundo));
});

Entonces(
  exacto('Al aceptar, acepta_whatsapp = true y fecha_aceptacion_whatsapp guarda la fecha'),
  ({ mundo }) => {
    const c = conWhatsapp(mundo).consentimiento;
    expect(c?.acepta_whatsapp).toBe(true);
    expect(c?.fecha_aceptacion_whatsapp).toBeInstanceOf(Date);
  },
);

Entonces(exacto('La primera sale por WhatsApp'), async ({ mundo }) => {
  await salioPorWhatsapp(conWhatsapp(mundo).avisos[0] ?? []);
});

Entonces(exacto('La segunda sale por correo'), ({ mundo }) => {
  salioPorCorreo(conWhatsapp(mundo).avisos[1] ?? []);
});

// CP-NOT-06 · Respuesta «BAJA» por WhatsApp (RN-INT-06, RN-NOT-05)

Dado(exacto('un trabajador con acepta_whatsapp = true'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  await plantillaWhatsapp(true);
  await trabajadoraConCelular(mundo, true);
});

Cuando(exacto('Responde «BAJA» a un mensaje'), async ({ mundo }) => {
  const e = conWhatsapp(mundo);
  const { celular } = await bd().usuario.findUniqueOrThrow({ where: { id: e.usuario } });
  // Lo que Meta entrega cuando la persona responde: el número con el 51 de Perú y el texto.
  mundo.respuestaBaja = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              messages: [{ from: `51${celular ?? ''}`, type: 'text', text: { body: ' Baja ' } }],
            },
          },
        ],
      },
    ],
  });
});

Cuando(exacto('El webhook de Meta entrega la respuesta'), async ({ mundo }) => {
  const cuerpo = String(mundo.respuestaBaja);
  const firma = `sha256=${createHmac('sha256', SECRETO_APP_META).update(cuerpo).digest('hex')}`;
  const r = await fetch(`${URL_API}/v1/webhooks/whatsapp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': firma },
    body: cuerpo,
  });
  expect(r.status).toBe(200);
});

Entonces(exacto('acepta_whatsapp = false'), async ({ mundo }) => {
  const e = conWhatsapp(mundo);
  expect(
    await bd().usuario.findUniqueOrThrow({
      where: { id: e.usuario },
      select: { acepta_whatsapp: true, fecha_aceptacion_whatsapp: true },
    }),
  ).toEqual({ acepta_whatsapp: false, fecha_aceptacion_whatsapp: null });
});

Entonces(exacto('La notificación no sale por WhatsApp'), ({ mundo }) => {
  salioPorCorreo(conWhatsapp(mundo).avisos[0] ?? []);
});
