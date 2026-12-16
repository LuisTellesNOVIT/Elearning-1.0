/**
 * Pasos de notificaciones.feature: CP-NOT-08 (#95 M4) y CP-NOT-04, 05 y 06 (#95 B7).
 *
 * CP-NOT-08 usa un trabajador activo que ingresa con DNI y PIN, sin correo y sin WhatsApp aceptado:
 * un pre-matriculado no ingresa ni puede tener un certificado (RN-ACT-01). NOVIT aprobó el texto del
 * «Dado» en P-131 (#248).
 *
 * El job diario de las 00:05 corre a mano (`tarea-certificados`, datos-certificados.ts) con el reloj
 * de las notificaciones en las 07:00 de ese día (`--envios`): el aviso que espera a las 07:00
 * (RN-NOT-02) sale en la corrida, a cualquier hora real (#338), así que «llegan las 07:00» queda
 * cubierto cuando la cola se vacía.
 */
import { createHmac, randomUUID } from 'node:crypto';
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
  credencialesDe,
  crearUsuario,
  dniAleatorio,
} from '../datos.js';
import { api, iniciarSesionEnNavegador, URL_API } from '../datos-acceso.js';
import {
  a005,
  a700,
  certificarEn,
  correrTarea,
  dia,
  matriculaAprobada,
  type ResumenTarea,
} from '../datos-certificados.js';
import { type ApiControlada, firmarAvisoCorreo, lima } from '../api-controlada.js';
import {
  Celular,
  crearAprobado,
  crearEmpresaConEnlace,
  crearPrematriculado,
  documentoLibre,
  type EmpresaActivacion,
  hastaCorreo,
} from '../datos-activacion.js';
import { conectarWhatsappEnBase, SECRETO_APP_META } from '../datos-integraciones.js';
import {
  correoConectado,
  envio,
  intentosPara,
  recordatorio,
  trabajadorConCorreo,
} from '../datos-notificaciones.js';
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
    'un trabajador activo sin correo y sin WhatsApp aceptado, con un certificado que pasa a por vencer',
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
  e.resumen = await correrTarea([e.empresa], a005(dia('2026-11-05')), a700(dia('2026-11-05')));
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
// crear el envío; el job corre con el reloj de las notificaciones en las 07:00 de ese día, así el
// aviso sale en la corrida aunque la prueba corra de noche en Lima (RN-NOT-02, #338).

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
    where: { clave_canal: { clave: 'certificado_por_vencer', canal: 'whatsapp' } },
    data: aprobada
      ? { activa: true, meta_template: 'novit_certificado_por_vencer' }
      : { activa: false, meta_template: null },
  });

/**
 * Genera un aviso de por vencer: un certificado que vence a 30 días del job (la alerta por defecto)
 * y el job de ese día de noviembre de 2026. Devuelve los envíos nuevos de la trabajadora. Con
 * `controlada`, el job corre en la API controlada del escenario (CP-NOT-09).
 */
async function generarAviso(e: ConWhatsapp, controlada?: ApiControlada): Promise<Aviso[]> {
  // El «Dado» del escenario: WhatsApp conectado y la plantilla como la dejó el paso. Se vuelve a
  // fijar justo antes del job (el escenario tiene el bloqueo de las integraciones).
  const plantilla = await bd().plantillaMensaje.findUniqueOrThrow({
    where: { clave_canal: { clave: 'certificado_por_vencer', canal: 'whatsapp' } },
    select: { activa: true, meta_template: true },
  });
  await conectarWhatsappEnBase();
  await bd().plantillaMensaje.update({
    where: { clave_canal: { clave: 'certificado_por_vencer', canal: 'whatsapp' } },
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
  // Con la API controlada (T-55 #374) el job corre en ella, con su reloj a las 07:00 de ese día.
  const resumen =
    controlada === undefined
      ? await correrTarea([e.andina.empresa], a005(dia(`2026-11-${d}`)), a700(dia(`2026-11-${d}`)))
      : await (async () => {
          await controlada.reloj(new Date(a700(dia(`2026-11-${d}`))));
          return controlada.certificados(new Date(a005(dia(`2026-11-${d}`))), [e.andina.empresa]);
        })();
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

/** Comprueba el WhatsApp de un aviso: su plantilla aprobada y que salió (JSON local). */
async function salioPorWhatsapp(avisos: readonly Aviso[]): Promise<void> {
  expect(avisos).toHaveLength(1);
  const [a] = avisos;
  expect(a).toMatchObject({ canal: 'whatsapp', plantilla: 'certificado_por_vencer' });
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
  expect(actividad[0]?.despues).toMatchObject({ plantilla: 'certificado_por_vencer' });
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

// ── Reloj y proveedor controlables: CP-NOT-01, 02, 03 y 09 (T-55 #374) ──────────
//
// Corren en la API controlada del escenario (casos/api-controlada.ts): su reloj de las
// notificaciones lo fija cada paso (hora de Lima) y su cola entrega cuando ese reloj llega a la hora
// de cada trabajo, así «de noche» y «al minuto, a los 5 y a los 30» no dependen de la hora real ni de
// esperas fijas. Toman el bloqueo de las integraciones: el correo tiene que estar activo.

/** Hora de Lima de un intento del proveedor («22:30»). */
const horaLima = (iso: string): string =>
  new Date(new Date(iso).getTime() - 5 * 3_600_000).toISOString().slice(11, 16);

/**
 * Entrega los reintentos de un envío (RN-NOT-03): lleva el reloj hasta un segundo antes de cada uno
 * (no sale) y luego a su hora (sale). Termina cuando ya no queda ninguno en la cola.
 */
async function recorrerReintentos(api: ApiControlada, envioId: string): Promise<void> {
  for (let n = 1; n <= 5; n++) {
    const reintento = (await api.pendientes()).find((t) => t.carga.envio_id === envioId);
    if (reintento === undefined) return;
    const vence = new Date(reintento.vence);
    await api.reloj(new Date(vence.getTime() - 1_000));
    expect((await envio(envioId)).intentos, `antes del reintento ${String(n)}`).toBe(n);
    await api.reloj(vence);
  }
  throw new Error('El envío siguió reintentando más de 4 veces.');
}

/** Segundos entre intentos consecutivos al proveedor. */
function esperasEntre(momentos: readonly string[]): number[] {
  return momentos.slice(1).map((m, i) => (Date.parse(m) - Date.parse(momentos[i] ?? m)) / 1000);
}

// CP-NOT-01 · Qué mensajes salen de noche (RN-NOT-02, excepción de #32)

interface Noche {
  api: ApiControlada;
  e: EmpresaActivacion;
  rosa: { id: string; email: string };
  /** Recordatorios de Rosa por hora («20:59», «21:00», …): su envio_mensaje. */
  recordatorios: Map<string, { id: string; momento: Date }>;
  /** Lo que pidió cada persona a las 22:30: plantilla y correo de destino. */
  pedidos: { plantilla: string; email: string }[];
}

function noche(mundo: Mundo): Noche {
  const e = mundo.noche as Noche | undefined;
  if (e === undefined) throw new Error('Falta el servicio de mensajes del escenario.');
  return e;
}

async function recordatorioA(n: Noche, fecha: string, hora: string): Promise<void> {
  const momento = lima(fecha, hora);
  await n.api.reloj(momento);
  const r = await n.api.enviar(recordatorio(n.rosa.id, n.e.empresa));
  expect(r).toMatchObject({ canal: 'correo' });
  n.recordatorios.set(hora, { id: r.envio_id ?? '', momento });
}

Dado(exacto('el servicio de mensajes activo'), async ({ mundo, integraciones, apiControlada }) => {
  expect(integraciones).toBe('bloqueadas');
  await correoConectado();
  const e = await crearEmpresaConEnlace();
  mundo.noche = {
    api: await apiControlada(),
    e,
    rosa: await trabajadorConCorreo(e.empresa, 'Rosa', 'Quispe'),
    recordatorios: new Map(),
    pedidos: [],
  } satisfies Noche;
});

Cuando(exacto('Se genera un recordatorio de curso a las 20:59'), async ({ mundo }) => {
  await recordatorioA(noche(mundo), '2026-12-14', '20:59');
});

Cuando(exacto('Se generan recordatorios a las 21:00, 22:30 y 06:59'), async ({ mundo }) => {
  const n = noche(mundo);
  await recordatorioA(n, '2026-12-14', '21:00');
  await recordatorioA(n, '2026-12-14', '22:30');
  await recordatorioA(n, '2026-12-15', '06:59');
});

Cuando(
  exacto(
    'A las 22:30, distintas personas piden su código 2FA, su código de activación, recuperar su PIN, recuperar su contraseña, verificar su correo y el reenvío de su enlace de activación',
  ),
  async ({ mundo }) => {
    const n = noche(mundo);
    const { api: controlada, e } = n;
    const base = controlada.url;
    await controlada.reloj(lima('2026-12-14', '22:30'));

    // 1. María, admin de Andina, ingresa: su código 2FA llega por correo.
    const maria = credencialesDe(e.maria);
    const login = await api('POST', '/auth/login', {
      base,
      cuerpo: { identificador: maria.email, clave: maria.clave },
    });
    expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
    expect(login.cuerpo.requiere_2fa).toBe(true);
    n.pedidos.push({ plantilla: 'codigo_2fa', email: maria.email });

    // 2. Juan se activa con el enlace de su empresa: el código de 6 dígitos a su correo.
    const juan = await crearPrematriculado(e);
    const cel = new Celular(base);
    const desafio = await hastaCorreo(cel, e, juan);
    const correoJuan = correoUnico('juan.quispe');
    const c = await cel.post(`/${desafio}/correo`, { correo: correoJuan });
    expect(c.estado, JSON.stringify(c.cuerpo)).toBe(200);
    n.pedidos.push({ plantilla: 'activacion_codigo', email: correoJuan });

    // 3. Pedro, ya activo con su PIN, pide «Olvidé mi PIN».
    const pedro = await crearPrematriculado(e, { nombres: 'Pedro', paterno: 'Mamani' });
    const correoPedro = correoUnico('pedro.mamani');
    await bd().usuario.update({
      where: { id: pedro.id },
      data: {
        estado: 'activo',
        email: correoPedro,
        correo_verificado_en: new Date(),
        pin_hash: await hash('274915'),
      },
    });
    await bd().activacion.create({
      data: {
        usuario_id: pedro.id,
        enlace_id: e.enlace,
        canal_origen: 'enlace_empresa',
        paso: 'completada',
        completada_en: new Date(),
      },
    });
    const pin = await api('POST', '/auth/pin/recuperar', {
      base,
      cuerpo: { tipo_documento: 'dni', nro_documento: pedro.documento },
    });
    expect(pin.estado, JSON.stringify(pin.cuerpo)).toBe(202);
    n.pedidos.push({ plantilla: 'pin_recuperacion', email: correoPedro });

    // 4. Luis pide recuperar su contraseña.
    const luis = await trabajadorConCorreo(e.empresa, 'Luis', 'Huaman');
    const clave = await api('POST', '/auth/recuperar', { base, cuerpo: { correo: luis.email } });
    expect(clave.estado, JSON.stringify(clave.cuerpo)).toBe(202);
    n.pedidos.push({ plantilla: 'recuperacion_password', email: luis.email });

    // 5. Ana, que no está en la planilla, verifica el correo de su solicitud de acceso.
    const correoAna = correoUnico('ana.vega');
    const solicitud = await new Celular(base).post(`/${e.codigo}/solicitudes/correo`, {
      tipo_documento: 'dni',
      nro_documento: documentoLibre('6', 8),
      correo: correoAna,
    });
    expect(solicitud.estado, JSON.stringify(solicitud.cuerpo)).toBe(200);
    n.pedidos.push({ plantilla: 'solicitud_codigo', email: correoAna });

    // 6. Carla, aprobada por solicitud, pide que le reenvíen su enlace para crear el PIN.
    const carla = await crearAprobado(e);
    const reenvio = await new Celular(base).post(`/${e.codigo}/reenviar-enlace`, {
      tipo_documento: 'dni',
      nro_documento: carla.documento,
    });
    expect(reenvio.estado, JSON.stringify(reenvio.cuerpo)).toBe(202);
    n.pedidos.push({ plantilla: 'solicitud_reenvio_enlace', email: carla.email });

    await controlada.esperar();
  },
);

Entonces(exacto('El recordatorio de las 20:59 sale'), async ({ mundo }) => {
  const n = noche(mundo);
  const r = n.recordatorios.get('20:59');
  expect(await envio(r?.id ?? '')).toMatchObject({ estado: 'enviado', intentos: 1 });
  const intentos = await intentosPara(n.api, n.rosa.email);
  expect(intentos.map((i) => i.momento)).toEqual([lima('2026-12-14', '20:59').toISOString()]);
});

Entonces(
  exacto('Los otros tres recordatorios no salen de noche y salen a las 07:00'),
  async ({ mundo }) => {
    const n = noche(mundo);
    const tres = ['21:00', '22:30', '06:59'].map((h) => n.recordatorios.get(h)?.id ?? '');
    const alas7 = lima('2026-12-15', '07:00').toISOString();
    const pendientes = await n.api.pendientes();
    for (const id of tres) {
      // De noche ninguno se intentó: siguen en cola, esperando a las 07:00 (RN-NOT-02).
      expect(await envio(id)).toMatchObject({ estado: 'en_cola', intentos: 0 });
      expect(pendientes.find((t) => t.carga.envio_id === id)?.vence).toBe(alas7);
    }
    expect(await intentosPara(n.api, n.rosa.email)).toHaveLength(1);

    // Un minuto antes no sale ninguno; a las 07:00 salen los tres.
    await n.api.reloj(lima('2026-12-15', '06:59:59'));
    for (const id of tres) expect((await envio(id)).estado).toBe('en_cola');
    await n.api.reloj(lima('2026-12-15', '07:00'));
    for (const id of tres) {
      expect(await envio(id)).toMatchObject({ estado: 'enviado', intentos: 1 });
    }
    const intentos = await intentosPara(n.api, n.rosa.email);
    expect(intentos.map((i) => horaLima(i.momento))).toEqual(['20:59', '07:00', '07:00', '07:00']);
  },
);

Entonces(
  exacto('Los seis códigos y enlaces que pidió la propia persona salen a las 22:30'),
  async ({ mundo }) => {
    const n = noche(mundo);
    expect(n.pedidos.map((p) => p.plantilla)).toEqual([
      'codigo_2fa',
      'activacion_codigo',
      'pin_recuperacion',
      'recuperacion_password',
      'solicitud_codigo',
      'solicitud_reenvio_enlace',
    ]);
    const alas2230 = lima('2026-12-14', '22:30').toISOString();
    for (const p of n.pedidos) {
      const envios = await bd().envioMensaje.findMany({
        where: { destino: p.email, plantilla: { clave: p.plantilla } },
        select: { canal: true, estado: true },
      });
      // Solo por correo (RN-ACT-06) y ya enviado, sin esperar a las 07:00.
      expect(envios, p.plantilla).toEqual([{ canal: 'correo', estado: 'enviado' }]);
      const intentos = await intentosPara(n.api, p.email);
      expect(
        intentos.map((i) => i.momento),
        p.plantilla,
      ).toEqual([alas2230]);
    }
  },
);

// CP-NOT-02 · Reintentos ante fallo del proveedor (RN-NOT-03)

const ERROR_TEMPORAL_CORREO = 'El proveedor de correo rechazó el envío (HTTP 503).';

interface Reintentos {
  api: ApiControlada;
  empresa: string;
  maria: string;
  rosa: { id: string; email: string };
  envio: string;
}

function reintentos(mundo: Mundo): Reintentos {
  const e = mundo.reintentos as Reintentos | undefined;
  if (e === undefined) throw new Error('Falta el correo en cola del escenario.');
  return e;
}

Dado(
  exacto('un correo en cola y el proveedor respondiendo con error temporal'),
  async ({ mundo, integraciones, apiControlada }) => {
    expect(integraciones).toBe('bloqueadas');
    await correoConectado();
    const andina = await crearAndina();
    const rosa = await trabajadorConCorreo(andina.empresa, 'Rosa', 'Quispe');
    const controlada = await apiControlada();
    await controlada.reloj(lima('2026-12-14', '10:00'));
    await controlada.pausar();
    await controlada.fallar('correo', { mensaje: ERROR_TEMPORAL_CORREO, temporal: true });
    const r = await controlada.enviar(recordatorio(rosa.id, andina.empresa));
    expect(await envio(r.envio_id ?? '')).toMatchObject({ estado: 'en_cola', intentos: 0 });
    mundo.reintentos = {
      api: controlada,
      empresa: andina.empresa,
      maria: andina.maria,
      rosa,
      envio: r.envio_id ?? '',
    } satisfies Reintentos;
  },
);

Cuando(exacto('El primer envío falla'), async ({ mundo }) => {
  const e = reintentos(mundo);
  await e.api.reanudar();
  expect(await envio(e.envio)).toMatchObject({
    estado: 'en_cola',
    intentos: 1,
    error: ERROR_TEMPORAL_CORREO,
  });
});

Cuando(exacto('Fallan también los reintentos'), async ({ mundo }) => {
  const e = reintentos(mundo);
  await recorrerReintentos(e.api, e.envio);
});

Entonces(exacto('Se reintenta 3 veces: al minuto, a los 5 y a los 30'), async ({ mundo }) => {
  const e = reintentos(mundo);
  const intentos = await intentosPara(e.api, e.rosa.email);
  expect(intentos).toHaveLength(4);
  expect(intentos.every((i) => i.error === ERROR_TEMPORAL_CORREO)).toBe(true);
  expect(esperasEntre(intentos.map((i) => i.momento))).toEqual([60, 300, 1800]);
});

Entonces(exacto('No hay un cuarto reintento'), async ({ mundo }) => {
  const e = reintentos(mundo);
  expect((await e.api.pendientes()).filter((t) => t.carga.envio_id === e.envio)).toEqual([]);
  // Ni al día siguiente.
  await e.api.reloj(lima('2026-12-15', '10:00'));
  expect(await intentosPara(e.api, e.rosa.email)).toHaveLength(4);
});

Entonces(
  exacto('El envío queda fallido, con el error guardado, y se ve en la bitácora'),
  async ({ page, mundo }) => {
    const e = reintentos(mundo);
    expect(await envio(e.envio)).toMatchObject({
      estado: 'fallido',
      intentos: 4,
      error: ERROR_TEMPORAL_CORREO,
    });
    // La bitácora de envíos de María (HU-A08) lo muestra fallido.
    await iniciarSesionEnNavegador(page, e.maria);
    await page.goto('/admin/automatizaciones');
    const bitacora = page.getByRole('region', { name: 'Bitácora de envíos' });
    const fila = bitacora.getByRole('row').filter({ hasText: 'Rosa Quispe' });
    await expect(fila).toHaveCount(1);
    await expect(fila).toContainText('Correo');
    await expect(fila).toContainText('Fallido');
  },
);

// CP-NOT-03 · Rebote permanente del correo (RN-NOT-03, P-104 #202, P-106 #204)

interface Rebote {
  api: ApiControlada;
  empresa: string;
  persona: { id: string; email: string };
  envio: string;
  proveedor: string;
  momento: Date;
}

function rebote(mundo: Mundo): Rebote {
  const e = mundo.rebote as Rebote | undefined;
  if (e === undefined) throw new Error('Falta el correo enviado del escenario.');
  return e;
}

Dado(
  exacto('un correo enviado a una dirección que no existe'),
  async ({ mundo, integraciones, apiControlada }) => {
    expect(integraciones).toBe('bloqueadas');
    await correoConectado();
    const andina = await crearAndina();
    const persona = await trabajadorConCorreo(
      andina.empresa,
      'Oscar',
      'Ramos',
      correoUnico('no.existe'),
    );
    const controlada = await apiControlada();
    const momento = lima('2026-12-14', '10:00');
    await controlada.reloj(momento);
    const r = await controlada.enviar(recordatorio(persona.id, andina.empresa, 'Oscar'));
    const fila = await envio(r.envio_id ?? '');
    expect(fila).toMatchObject({ estado: 'enviado', destino: persona.email });
    mundo.rebote = {
      api: controlada,
      empresa: andina.empresa,
      persona,
      envio: fila.id,
      proveedor: fila.proveedor_id ?? '',
      momento,
    } satisfies Rebote;
  },
);

Cuando(exacto('El proveedor informa un rebote permanente'), async ({ mundo }) => {
  const e = rebote(mundo);
  // El aviso de Resend (firmado con Svix) que llega al webhook de la API.
  const cuerpo = JSON.stringify({
    type: 'email.bounced',
    created_at: e.momento.toISOString(),
    data: { email_id: e.proveedor, to: [e.persona.email], bounce: { type: 'Permanent' } },
  });
  const id = `msg_${randomUUID()}`;
  const sello = String(Math.floor(e.momento.getTime() / 1000));
  const r = await fetch(`${e.api.url}/v1/webhooks/correo`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'svix-id': id,
      'svix-timestamp': sello,
      'svix-signature': firmarAvisoCorreo(id, sello, cuerpo),
    },
    body: cuerpo,
  });
  expect(r.status).toBe(204);
});

Entonces(exacto('El envío queda rebotado'), async ({ mundo }) => {
  expect(await envio(rebote(mundo).envio)).toMatchObject({
    estado: 'rebotado',
    error: 'Rebote permanente: la dirección no existe o no acepta correo.',
  });
});

Entonces(exacto('El correo del usuario queda marcado como no válido'), async ({ mundo }) => {
  const e = rebote(mundo);
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: e.persona.id } });
  expect(u.correo_invalido_en).toEqual(e.momento);
  // Mientras esté marcado no se le envían más correos (P-104 #202).
  const otro = await e.api.enviar(recordatorio(e.persona.id, e.empresa, 'Oscar'));
  expect(otro).toMatchObject({ envio_id: null, motivo: 'correo_invalido' });
  expect(await intentosPara(e.api, e.persona.email)).toHaveLength(1);
});

// CP-NOT-09 · Un WhatsApp que no puede salir va por correo (P-105 #203, RN-NOT-03)

const ERROR_META = 'Meta no está disponible (HTTP 503).';

function controladaDe(mundo: Mundo): ApiControlada {
  const a = mundo.controlada as ApiControlada | undefined;
  if (a === undefined) throw new Error('Falta la API controlada del escenario.');
  return a;
}

Dado(
  exacto(
    'Norma con correo y acepta_whatsapp = true, y la plantilla de WhatsApp del aviso de por vencer sin aprobar en Meta',
  ),
  async ({ mundo, integraciones, apiControlada }) => {
    expect(integraciones).toBe('bloqueadas');
    await correoConectado();
    await trabajadoraConCelular(mundo, true);
    await plantillaWhatsapp(false);
    mundo.controlada = await apiControlada();
  },
);

Cuando(exacto('Se genera su aviso de por vencer'), async ({ mundo }) => {
  await generarAviso(conWhatsapp(mundo), controladaDe(mundo));
});

Cuando(exacto('Se aprueba la plantilla y se genera otro aviso'), async ({ mundo }) => {
  const controlada = controladaDe(mundo);
  await plantillaWhatsapp(true);
  // El WhatsApp queda en cola: el paso siguiente decide cómo responde Meta.
  await controlada.pausar();
  await generarAviso(conWhatsapp(mundo), controlada);
});

Cuando(
  exacto('Meta rechaza ese WhatsApp con un error del proveedor tres veces'),
  async ({ mundo }) => {
    const e = conWhatsapp(mundo);
    const controlada = controladaDe(mundo);
    const [aviso] = e.avisos[1] ?? [];
    expect(aviso).toMatchObject({ canal: 'whatsapp', estado: 'en_cola' });
    // Meta responde con un error temporal (5xx) en el envío y en cada reintento.
    await controlada.fallar('whatsapp', { mensaje: ERROR_META, temporal: true });
    await controlada.reanudar();
    await recorrerReintentos(controlada, aviso?.id ?? '');
  },
);

Entonces(
  exacto(
    'El primer aviso sale por correo y la actividad de WhatsApp registra la plantilla sin aprobar',
  ),
  async ({ mundo }) => {
    const e = conWhatsapp(mundo);
    const [primero] = e.avisos[0] ?? [];
    salioPorCorreo(e.avisos[0] ?? []);
    expect((await envio(primero?.id ?? '')).estado).toBe('enviado');
    const actividad = await bd().registroAuditoria.findMany({
      where: { entidad_id: e.integracion, accion: 'integracion.plantilla_sin_aprobar' },
      orderBy: { creado_en: 'desc' },
      take: 1,
    });
    expect(actividad[0]?.despues).toMatchObject({
      plantilla: 'certificado_por_vencer',
      canal_usado: 'correo',
    });
  },
);

Entonces(exacto('El segundo se intenta por WhatsApp'), async ({ mundo }) => {
  const e = conWhatsapp(mundo);
  const [segundo] = e.avisos[1] ?? [];
  expect(segundo).toMatchObject({ canal: 'whatsapp', plantilla: 'certificado_por_vencer' });
  const { celular } = await bd().usuario.findUniqueOrThrow({ where: { id: e.usuario } });
  const intentos = await intentosPara(controladaDe(mundo), `51${celular ?? ''}`);
  expect(intentos.length).toBeGreaterThan(0);
  expect(intentos.every((i) => i.plantilla === 'novit_certificado_por_vencer')).toBe(true);
});

Entonces(
  exacto('Tras 3 reintentos queda fallido y no se reenvía por correo'),
  async ({ mundo }) => {
    const e = conWhatsapp(mundo);
    const controlada = controladaDe(mundo);
    const [segundo] = e.avisos[1] ?? [];
    expect(await envio(segundo?.id ?? '')).toMatchObject({
      canal: 'whatsapp',
      estado: 'fallido',
      intentos: 4,
      error: ERROR_META,
    });
    const { celular, email } = await bd().usuario.findUniqueOrThrow({ where: { id: e.usuario } });
    const intentos = await intentosPara(controlada, `51${celular ?? ''}`);
    // El envío y sus 3 reintentos, al minuto, a los 5 y a los 30 (RN-NOT-03).
    expect(esperasEntre(intentos.map((i) => i.momento))).toEqual([60, 300, 1800]);
    expect((await controlada.pendientes()).find((t) => t.carga.envio_id === segundo?.id)).toBe(
      undefined,
    );
    // No se reenvía por correo: el único correo de Norma es el del primer aviso.
    expect(await intentosPara(controlada, email ?? '')).toHaveLength(1);
    expect(
      await bd().envioMensaje.count({ where: { usuario_id: e.usuario, canal: 'correo' } }),
    ).toBe(1);
  },
);
