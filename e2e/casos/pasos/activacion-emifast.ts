/**
 * Casos de la activación que empiezan en Emifast (hallazgo A2 de la revisión de la etapa 3, #96;
 * T-45 #308): CP-ACT-18 (renovación continua) y CP-ACT-19 (hueco entre pólizas y dos vigentes) de
 * activacion-por-dni.feature (RN-ACT-02, decisión #35), y CP-EMI-14 (QR o invitación, decisión #37,
 * P-152 #310) de leads-e-integraciones.feature.
 *
 * Emifast crea la empresa, envía las pólizas y las planillas por su API (datos-emifast.ts), con el
 * bloqueo de las integraciones. El trabajador abre el enlace por la API pública de la activación.
 *
 * Reloj del escenario: la API de la e2e corre con el reloj real, así que el día del .feature que el
 * escenario vive «hoy» se hace coincidir con el día real de Lima. Las pólizas se envían con sus
 * fechas trasladadas a ese día y, cuando el .feature pasa a otro día («el 05/01/2027»), se corren
 * hacia atrás las vigencias de todas las pólizas de la empresa los mismos días. El job de las 02:00
 * (`dist/tarea-activacion.js`, HU-A14 #78) recalcula el sello en ese momento.
 */
import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect } from '@playwright/test';
import { api, correosDe, type RespuestaApi } from '../datos-acceso.js';
import { Celular, documentoLibre, hastaPin, PIN, type Trabajador } from '../datos-activacion.js';
import { entornoTareas } from '../datos-certificados.js';
import {
  cuerpoEmpresa,
  type Emifast,
  emifast,
  enviarPlanilla,
  polizaAleatoria,
  prepararEmifast,
  rucAleatorio,
  trabajador,
  usuarioPorDni,
} from '../datos-emifast.js';
import { bd, correoUnico } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const TAREA = resolve(import.meta.dirname, '../../../apps/api/dist/tarea-activacion.js');
const POLIZA_NO_VIGENTE = 'La póliza de tu empresa no está vigente. Consulta con tu empresa.';

interface Renovacion {
  e: Emifast;
  ruc: string;
  empresa: string;
  /** Día del .feature (AAAA-MM-DD) que el escenario vive hoy. */
  hoy: string;
  /** Pólizas por su fecha de inicio en el .feature. */
  polizas: Record<string, string>;
  codigo: string;
  qr: string;
  url: string;
  juan: Trabajador;
  activos: string[];
  respuestas: Record<string, RespuestaApi>;
  activacion: RespuestaApi;
}

function estado(m: Mundo): Renovacion {
  const s = m.renovacion as Renovacion | undefined;
  if (s === undefined) throw new Error('El escenario no preparó la renovación.');
  return s;
}

/** AAAA-MM-DD de hoy en Lima. */
function hoyLima(): string {
  return new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
}

const fecha = (dia: string): number => new Date(`${dia}T00:00:00Z`).getTime();

/** Fecha real (AAAA-MM-DD) del día `dia` del .feature, con el reloj del escenario en `s.hoy`. */
function real(s: Pick<Renovacion, 'hoy'>, dia: string): string {
  return new Date(fecha(hoyLima()) + fecha(dia) - fecha(s.hoy)).toISOString().slice(0, 10);
}

/** El escenario pasa al día `dia`: las vigencias de la empresa se corren hacia atrás. */
async function irAlDia(s: Renovacion, dia: string): Promise<void> {
  const corrimiento = fecha(dia) - fecha(s.hoy);
  const polizas = await bd().polizaSctr.findMany({ where: { empresa_id: s.empresa } });
  for (const p of polizas) {
    await bd().polizaSctr.update({
      where: { id: p.id },
      data: {
        vigencia_desde: new Date(p.vigencia_desde.getTime() - corrimiento),
        vigencia_hasta: new Date(p.vigencia_hasta.getTime() - corrimiento),
      },
    });
  }
  s.hoy = dia;
}

/** Emifast envía (PUT) la póliza que va de `desde` a `hasta` (días del .feature). */
async function enviarPoliza(s: Renovacion, desde: string, hasta: string): Promise<string> {
  const numero = polizaAleatoria();
  const r = await emifast(
    s.e,
    'PUT',
    `/empresas/${s.ruc}`,
    cuerpoEmpresa(numero, null, { desde: real(s, desde), hasta: real(s, hasta) }),
  );
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  s.polizas[desde] = numero;
  return numero;
}

/** Juan Alberto Quispe Mamani, sin activar, y otros trabajadores de la planilla. */
const filaJuan = (dni: string) =>
  trabajador({
    nro_documento: dni,
    nombres: 'Juan Alberto',
    apellido_paterno: 'Quispe',
    apellido_materno: 'Mamani',
  });

/** Corre el job de las 02:00 de la activación (HU-A14 #78) en este momento, solo para la empresa. */
async function correrJob(s: Renovacion): Promise<void> {
  await promisify(execFile)(
    process.execPath,
    [TAREA, '--tarea=diaria', `--empresa=${s.empresa}`, `--ahora=${new Date().toISOString()}`],
    {
      cwd: resolve(import.meta.dirname, '../../../apps/api'),
      env: entornoTareas(),
      timeout: 90_000,
    },
  );
}

const selloDe = async (s: Renovacion, inicio: string) =>
  bd().selloCumplimiento.findFirst({
    where: { empresa_id: s.empresa, poliza: { numero: s.polizas[inicio] ?? '' } },
  });

/**
 * Empresa Andina creada por Emifast con su primera póliza (del 01/01/2026 al 31/12/2026) y una
 * planilla de 5: 4 ya activos y Juan sin activar (80 %). Con el job de hoy el sello queda otorgado.
 */
async function andinaConSello(m: Mundo): Promise<Renovacion> {
  const s: Renovacion = {
    e: await prepararEmifast(),
    ruc: rucAleatorio(),
    empresa: '',
    hoy: '2026-12-31',
    polizas: {},
    codigo: '',
    qr: '',
    url: '',
    juan: { id: '', documento: documentoLibre('4', 8), tipo: 'dni' },
    activos: [],
    respuestas: {},
    activacion: { estado: 0, cuerpo: {}, cookies: {} },
  };
  m.renovacion = s;
  const numero = polizaAleatoria();
  const r = await emifast(
    s.e,
    'PUT',
    `/empresas/${s.ruc}`,
    cuerpoEmpresa(numero, undefined, {
      desde: real(s, '2026-01-01'),
      hasta: real(s, '2026-12-31'),
    }),
  );
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  s.empresa = String(r.cuerpo.empresa_id);
  s.polizas['2026-01-01'] = numero;
  const otros = Array.from({ length: 4 }, () =>
    trabajador({ nro_documento: documentoLibre('5', 8) }),
  );
  await enviarPlanilla(s.e, { ruc: s.ruc, poliza: numero }, [filaJuan(s.juan.documento), ...otros]);
  s.juan.id = (await usuarioPorDni(s.empresa, s.juan.documento)).id;
  for (const o of otros) {
    const u = await usuarioPorDni(s.empresa, String(o.nro_documento));
    await bd().usuario.update({ where: { id: u.id }, data: { estado: 'activo' } });
    s.activos.push(String(o.nro_documento));
  }
  const enlace = await bd().enlaceActivacion.findUniqueOrThrow({
    where: { empresa_id: s.empresa },
  });
  s.codigo = enlace.codigo;
  s.qr = enlace.qr_png_key;
  s.url = enlace.url;
  await correrJob(s);
  expect((await selloDe(s, '2026-01-01'))?.estado).toBe('otorgado');
  return s;
}

/** La planilla de la póliza que empieza en `inicio`: los 5 de siempre y `nuevos` trabajadores más. */
async function planillaDe(s: Renovacion, inicio: string, nuevos: number): Promise<void> {
  const filas = [
    filaJuan(s.juan.documento),
    ...s.activos.map((dni) => trabajador({ nro_documento: dni })),
    ...Array.from({ length: nuevos }, () => trabajador({ nro_documento: documentoLibre('6', 8) })),
  ];
  await enviarPlanilla(s.e, { ruc: s.ruc, poliza: s.polizas[inicio] ?? '' }, filas);
}

/** Juan se activa por el QR: DNI, segundo apellido, correo, código y PIN. */
async function activarJuan(s: Renovacion): Promise<RespuestaApi> {
  const cel = new Celular();
  const desafio = await hastaPin(cel, { codigo: s.codigo }, s.juan);
  return cel.post(`/${desafio}/pin`, { pin: PIN, acepta_privacidad: true });
}

// ── CP-ACT-18 · Renovación continua de la póliza ──────────────────────────────────────────────

Dado(
  exacto('Empresa Andina con el código ANDINA, sello otorgado y póliza hasta el 31/12/2026'),
  async ({ mundo, integraciones, $testInfo }) => {
    expect(integraciones).toBe('bloqueadas');
    $testInfo.setTimeout($testInfo.timeout + 120_000);
    await andinaConSello(mundo);
  },
);

Cuando(exacto('Emifast envía la póliza nueva desde el 01/01/2027'), async ({ mundo }) => {
  const s = estado(mundo);
  await enviarPoliza(s, '2027-01-01', '2027-12-31');
  // La planilla nueva trae a uno más: sin el sello heredado bajaría a 4 de 6 (67 %).
  await planillaDe(s, '2027-01-01', 1);
});

Cuando(
  exacto('El 02/01/2027 un trabajador de la planilla abre el QR impreso'),
  async ({ mundo }) => {
    const s = estado(mundo);
    await irAlDia(s, '2027-01-02');
    s.respuestas.qr = await new Celular().get(`/${s.codigo}?o=qr_constancia`);
  },
);

Entonces(exacto('El código y el QR son los mismos'), async ({ mundo }) => {
  const s = estado(mundo);
  const qr = s.respuestas.qr;
  expect(qr?.estado).toBe(200);
  expect(qr?.cuerpo).toMatchObject({ codigo: s.codigo, poliza_numero: s.polizas['2027-01-01'] });
  const enlace = await bd().enlaceActivacion.findUniqueOrThrow({
    where: { empresa_id: s.empresa },
    include: { poliza: { select: { numero: true } } },
  });
  expect(enlace).toMatchObject({ codigo: s.codigo, qr_png_key: s.qr, url: s.url, activo: true });
  // El enlace pasa a la póliza nueva (decisión #35).
  expect(enlace.poliza.numero).toBe(s.polizas['2027-01-01']);
});

Entonces(
  exacto('Las activaciones y el sello se conservan con la póliza nueva'),
  async ({ mundo }) => {
    const s = estado(mundo);
    for (const dni of s.activos) {
      expect((await usuarioPorDni(s.empresa, dni)).estado).toBe('activo');
    }
    await correrJob(s);
    const sello = await selloDe(s, '2027-01-01');
    // Hereda el sello de la póliza anterior aunque la planilla nueva esté en 67 % (RN-ACT-02, RN-ACT-14).
    expect(sello?.estado).toBe('otorgado');
    const anterior = await selloDe(s, '2026-01-01');
    expect(sello?.otorgado_en?.getTime()).toBe(anterior?.otorgado_en?.getTime());
  },
);

Entonces(exacto('El trabajador puede activarse'), async ({ mundo }) => {
  const s = estado(mundo);
  const r = await activarJuan(s);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  expect((await usuarioPorDni(s.empresa, s.juan.documento)).estado).toBe('activo');
});

// ── CP-ACT-19 · Hueco entre pólizas y dos vigentes ────────────────────────────────────────────

Dado(
  exacto('Empresa Andina con póliza hasta el 31/12/2026 y la siguiente desde el 10/01/2027'),
  async ({ mundo, integraciones, $testInfo }) => {
    expect(integraciones).toBe('bloqueadas');
    $testInfo.setTimeout($testInfo.timeout + 120_000);
    const s = await andinaConSello(mundo);
    await enviarPoliza(s, '2027-01-10', '2028-01-09');
    // La planilla siguiente trae 3 más: 4 de 8 (50 %), sin el sello de la anterior.
    await planillaDe(s, '2027-01-10', 3);
  },
);

Cuando(exacto('Un trabajador sin activar abre el QR el 05/01/2027'), async ({ mundo }) => {
  const s = estado(mundo);
  await irAlDia(s, '2027-01-05');
  const cel = new Celular();
  s.respuestas.enlace0501 = await cel.get(`/${s.codigo}?o=qr_constancia`);
  s.respuestas.buscar0501 = await cel.post(`/${s.codigo}/buscar`, {
    tipo_documento: 'dni',
    nro_documento: s.juan.documento,
  });
});

Cuando(exacto('Lo abre el 10/01/2027'), async ({ mundo }) => {
  const s = estado(mundo);
  await irAlDia(s, '2027-01-10');
  s.respuestas.enlace1001 = await new Celular().get(`/${s.codigo}?o=qr_constancia`);
  s.activacion = await activarJuan(s);
  await correrJob(s);
});

Cuando(
  exacto('Emifast envía otra póliza vigente desde el 01/02/2027 y se abre el QR ese día'),
  async ({ mundo }) => {
    const s = estado(mundo);
    await irAlDia(s, '2027-02-01');
    await enviarPoliza(s, '2027-02-01', '2028-01-31');
    s.respuestas.enlace0102 = await new Celular().get(`/${s.codigo}?o=qr_constancia`);
  },
);

Entonces(
  exacto(
    'El 05/01 responde 410 «La póliza de tu empresa no está vigente. Consulta con tu empresa.»',
  ),
  ({ mundo }) => {
    const s = estado(mundo);
    for (const r of [s.respuestas.enlace0501, s.respuestas.buscar0501]) {
      expect(r?.estado).toBe(410);
      expect(r?.cuerpo.error).toMatchObject({
        codigo: 'ENLACE_VENCIDO',
        mensaje: POLIZA_NO_VIGENTE,
      });
    }
  },
);

Entonces(
  exacto('El 10/01 puede activarse con el mismo código y el sello se recalcula'),
  async ({ mundo }) => {
    const s = estado(mundo);
    expect(s.respuestas.enlace1001?.estado).toBe(200);
    expect(s.respuestas.enlace1001?.cuerpo).toMatchObject({
      codigo: s.codigo,
      poliza_numero: s.polizas['2027-01-10'],
    });
    expect(s.activacion.estado, JSON.stringify(s.activacion.cuerpo)).toBe(200);
    expect((await usuarioPorDni(s.empresa, s.juan.documento)).estado).toBe('activo');
    // Tras un hueco no se hereda: la póliza nueva empieza su propio sello con su planilla, 5 de 8.
    const sello = await selloDe(s, '2027-01-10');
    expect(sello?.estado).toBe('en_progreso');
    expect(Number(sello?.pct_activacion)).toBe(63);
    expect(sello?.otorgado_en).toBeNull();
  },
);

Entonces(exacto('El 01/02 cuenta la póliza que empezó más tarde'), ({ mundo }) => {
  const s = estado(mundo);
  expect(s.respuestas.enlace0102?.estado).toBe(200);
  expect(s.respuestas.enlace0102?.cuerpo).toMatchObject({
    codigo: s.codigo,
    poliza_numero: s.polizas['2027-02-01'],
  });
});

// ── CP-EMI-14 · Trabajador de Emifast con correo o solo con celular (decisión #37) ──────────────

interface ConCorreo {
  e: Emifast;
  ruc: string;
  poliza: string;
  empresa: string;
  codigo: string;
  /** DNI → correo de la planilla. */
  correos: Record<string, string>;
  primero: Trabajador;
  segundo: Trabajador;
  celular: Trabajador;
  estadosTrasLote: Record<string, string>;
  respuestas: Record<string, RespuestaApi>;
}

function conCorreo(m: Mundo): ConCorreo {
  const s = m.emi14 as ConCorreo | undefined;
  if (s === undefined) throw new Error('El escenario no preparó la planilla.');
  return s;
}

/** Token del enlace {WEB_ORIGEN}/activar/{token} de la invitación que llegó a `email`. */
async function tokenInvitacion(email: string): Promise<string> {
  let token = '';
  await expect
    .poll(async () => {
      const lista = await correosDe(email);
      token = lista.at(-1)?.texto.match(/\/activar\/([\w-]+)/)?.[1] ?? '';
      return token !== '';
    })
    .toBe(true);
  return token;
}

const aceptarInvitacion = async (email: string) =>
  api('POST', '/auth/activar', {
    cuerpo: { token: await tokenInvitacion(email), password: 'Planta2026' },
  });

const nuevo = (prefijo: string): Trabajador => ({
  id: '',
  documento: documentoLibre(prefijo, 8),
  tipo: 'dni',
});

Dado(
  exacto('una planilla con dos trabajadores con correo y uno solo con celular'),
  async ({ mundo, integraciones, $testInfo }) => {
    expect(integraciones).toBe('bloqueadas');
    $testInfo.setTimeout($testInfo.timeout + 60_000);
    const s: ConCorreo = {
      e: await prepararEmifast(),
      ruc: rucAleatorio(),
      poliza: polizaAleatoria(),
      empresa: '',
      codigo: '',
      correos: {},
      primero: nuevo('4'),
      segundo: nuevo('5'),
      celular: nuevo('6'),
      estadosTrasLote: {},
      respuestas: {},
    };
    mundo.emi14 = s;
    // Póliza vigente hoy, sea cual sea el día en que corre la e2e.
    const vigencia = { hoy: '2026-12-31' };
    const r = await emifast(
      s.e,
      'PUT',
      `/empresas/${s.ruc}`,
      cuerpoEmpresa(s.poliza, undefined, {
        desde: real(vigencia, '2026-12-01'),
        hasta: real(vigencia, '2027-11-30'),
      }),
    );
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    s.empresa = String(r.cuerpo.empresa_id);
    for (const t of [s.primero, s.segundo]) s.correos[t.documento] = correoUnico('cuadrilla');
    // «Se procesa el lote» (emifast.ts) envía estas filas con el estado de Emifast del escenario.
    mundo.emifast = {
      e: s.e,
      empresa: { ruc: s.ruc, poliza: s.poliza, empresa: s.empresa, admin: null },
      respuestas: [],
      filas: [
        { ...filaJuan(s.primero.documento), email: s.correos[s.primero.documento] },
        { ...filaJuan(s.segundo.documento), email: s.correos[s.segundo.documento] },
        { ...filaJuan(s.celular.documento), celular: '+51987654321' },
      ],
    };
  },
);

/** Estados que dejó el lote (el paso «Se procesa el lote» es el de emifast.ts, CP-EMI-17). */
async function trasElLote(s: ConCorreo): Promise<void> {
  if (s.codigo !== '') return;
  for (const t of [s.primero, s.segundo, s.celular]) {
    const u = await usuarioPorDni(s.empresa, t.documento);
    t.id = u.id;
    s.estadosTrasLote[t.documento] = u.estado;
  }
  s.codigo = (
    await bd().enlaceActivacion.findUniqueOrThrow({ where: { empresa_id: s.empresa } })
  ).codigo;
}

Cuando(
  exacto('El primero con correo se activa por el QR y luego abre su invitación'),
  async ({ mundo }) => {
    const s = conCorreo(mundo);
    await trasElLote(s);
    const email = s.correos[s.primero.documento] ?? '';
    await tokenInvitacion(email);
    const cel = new Celular();
    const desafio = await hastaPin(cel, { codigo: s.codigo }, s.primero, correoUnico('juan.qr'));
    s.respuestas.qrPrimero = await cel.post(`/${desafio}/pin`, {
      pin: PIN,
      acepta_privacidad: true,
    });
    s.respuestas.invitacionPrimero = await aceptarInvitacion(email);
  },
);

Cuando(exacto('El segundo con correo se activa por la invitación'), async ({ mundo }) => {
  const s = conCorreo(mundo);
  await trasElLote(s);
  s.respuestas.invitacionSegundo = await aceptarInvitacion(s.correos[s.segundo.documento] ?? '');
  s.respuestas.qrSegundo = await new Celular().post(`/${s.codigo}/buscar`, {
    tipo_documento: 'dni',
    nro_documento: s.segundo.documento,
  });
});

Cuando(exacto('El que solo tiene celular abre el QR'), async ({ mundo }) => {
  const s = conCorreo(mundo);
  await trasElLote(s);
  s.respuestas.qrCelular = await new Celular().get(`/${s.codigo}?o=qr_constancia`);
});

Entonces(
  exacto('Los que tienen correo quedan invitado y reciben la invitación por correo'),
  async ({ mundo }) => {
    const s = conCorreo(mundo);
    for (const t of [s.primero, s.segundo]) {
      expect(s.estadosTrasLote[t.documento]).toBe('invitado');
      const envios = await bd().envioMensaje.findMany({
        where: { usuario_id: t.id, plantilla: { clave: 'invitacion' } },
        select: { canal: true },
      });
      expect(envios).toEqual([{ canal: 'correo' }]);
    }
  },
);

Entonces(
  exacto('El de solo celular queda pre_matriculado y no se le envía nada'),
  async ({ mundo }) => {
    const s = conCorreo(mundo);
    expect(s.estadosTrasLote[s.celular.documento]).toBe('pre_matriculado');
    expect(await bd().envioMensaje.count({ where: { usuario_id: s.celular.id } })).toBe(0);
  },
);

Entonces(
  exacto('Vale el primer camino que cada uno completa y el otro queda invalidado'),
  async ({ mundo }) => {
    const s = conCorreo(mundo);
    // El primero: el QR vale; su invitación ya no (410) y no se define contraseña.
    expect(s.respuestas.qrPrimero?.estado).toBe(200);
    expect(s.respuestas.invitacionPrimero?.estado).toBe(410);
    expect(s.respuestas.invitacionPrimero?.cuerpo.error).toMatchObject({
      codigo: 'ENLACE_VENCIDO',
      mensaje: 'Este enlace venció. Pide a tu administrador que te lo reenvíe.',
    });
    const primero = await bd().usuario.findUniqueOrThrow({ where: { id: s.primero.id } });
    expect(primero).toMatchObject({ estado: 'activo', password_hash: null });
    expect(primero.pin_hash).not.toBeNull();
    // El segundo: la invitación vale; el QR lo reconoce como ya activo.
    expect(s.respuestas.invitacionSegundo?.estado).toBe(200);
    expect(s.respuestas.qrSegundo?.cuerpo).toEqual({ resultado: 'ya_activo' });
    const segundo = await bd().usuario.findUniqueOrThrow({ where: { id: s.segundo.id } });
    expect(segundo).toMatchObject({ estado: 'activo', pin_hash: null });
    expect(segundo.password_hash).not.toBeNull();
  },
);

Entonces(exacto('El de solo celular puede activarse con el QR'), async ({ mundo }) => {
  const s = conCorreo(mundo);
  expect(s.respuestas.qrCelular?.estado).toBe(200);
  const cel = new Celular();
  const desafio = await hastaPin(cel, { codigo: s.codigo }, s.celular);
  const r = await cel.post(`/${desafio}/pin`, { pin: PIN, acepta_privacidad: true });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  expect((await usuarioPorDni(s.empresa, s.celular.documento)).estado).toBe('activo');
});
