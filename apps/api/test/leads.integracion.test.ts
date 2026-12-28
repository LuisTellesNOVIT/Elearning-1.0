import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import {
  MENSAJE_ASESOR_INVALIDO,
  MENSAJE_CAPTCHA_LEAD,
  MENSAJE_LEAD_RECIBIDO,
  MENSAJE_LIMITE_LEADS,
  MENSAJE_MOTIVO_DESCARTE,
  MENSAJE_PRIVACIDAD_LEAD,
  MENSAJE_RUC_DUPLICADO,
  MENSAJE_RUC_INVALIDO,
} from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import {
  type MetadatosTrabajo,
  type OpcionesEncolado,
  type Procesador,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import { SERVICIO_WHATSAPP } from '../src/infraestructura/whatsapp/servicio-whatsapp.js';
import { WhatsappLocal } from '../src/infraestructura/whatsapp/whatsapp-local.js';
import { TOKEN_CAPTCHA_PRUEBA } from '../src/leads/captcha.js';
import { ACCION_LEAD_RECIBIDO } from '../src/leads/limite-leads.js';
import {
  COTIZACION_EMIFAST,
  type CotizacionEmifast,
  type DatosCotizacion,
  FLUJO_LEADS_COTIZACION,
  TEMA_COTIZACION_LEADS,
} from '../src/leads/cotizacion-emifast.js';
import { CanalesPlataforma } from '../src/notificaciones/canales-plataforma.js';
import { RELOJ_NOTIFICACIONES, TEMA_ENVIO } from '../src/notificaciones/notificaciones.service.js';
import { claveDeMarca, clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  directorioTemporal,
  tokenDesdeBase,
} from './utilidades.js';

// HU-S03 (#92): leads de FeSeguros contra PostgreSQL, con la RLS (#52) y la API como novit_api.
// Cubre CP-LEA-01 a CP-LEA-11 y CP-INT-09, RN-LEA-01 a RN-LEA-05, RN-INT-16, RN-NOT-02 y el
// aislamiento por aseguradora (CP-LEA-11). El reloj de los avisos es fijo, en la hora de Lima; el del
// límite por IP es el de la base (#358), así que cada corrida envía desde IPs propias.

type Servidor = Parameters<typeof request>[0];
interface Cuerpo {
  [k: string]: unknown;
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
const c = (r: request.Response): Cuerpo => r.body as Cuerpo;

/** 10:00 de Lima (15:00 UTC) y 22:30 de Lima del mismo día. */
const DIEZ_LIMA = Date.parse('2026-12-16T15:00:00Z');
const NOCHE_LIMA = Date.parse('2026-12-17T03:30:00Z');

interface Trabajo {
  tema: string;
  carga: unknown;
  opciones: OpcionesEncolado;
}

/** Cola que guarda los trabajos para revisarlos y entregarlos a mano. */
class ColaManual implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = true;
  readonly procesadores = new Map<string, Procesador<unknown>>();
  pendientes: Trabajo[] = [];

  encolar(tema: string, carga: unknown, opciones: OpcionesEncolado = {}) {
    this.pendientes.push({ tema, carga: structuredClone(carga), opciones });
    return Promise.resolve({ id: randomUUID() });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }

  async entregar(tema: string): Promise<void> {
    const trabajos = this.pendientes.filter((t) => t.tema === tema);
    this.pendientes = this.pendientes.filter((t) => !trabajos.includes(t));
    for (const t of trabajos) {
      const meta: MetadatosTrabajo = { id: 'manual', tema, intento: 1 };
      await this.procesadores.get(tema)?.(t.carga, meta);
    }
  }
}

/** WhatsApp con credenciales y activo, sin tocar la fila de integración. */
const canalesConWhatsapp = {
  correo: () =>
    Promise.resolve({
      activa: true,
      remitenteAdministrador: null,
      remitenteTrabajador: null,
      flujos: new Map<string, boolean>(),
    }),
  whatsapp: () =>
    Promise.resolve({
      integracionId: null,
      activa: true,
      numeroId: '1234567890',
      token: 'EAAprueba0123456789',
      flujos: new Map<string, boolean>(),
    }),
};

class CotizacionFalsa implements CotizacionEmifast {
  readonly creadas: DatosCotizacion[] = [];
  cotizar(_integracion: string, datos: DatosCotizacion): Promise<void> {
    this.creadas.push(datos);
    return Promise.resolve();
  }
}

const PLANTILLA_WA = { clave: 'lead_nuevo', canal: 'whatsapp' } as const;

/** RUC con dígito verificador válido (RN-ORG-01), al azar. */
function rucValido(): string {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const base = `20${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
  const suma = pesos.reduce((s, p, i) => s + p * Number(base.charAt(i)), 0);
  const resto = 11 - (suma % 11);
  return `${base}${resto === 10 ? 0 : resto === 11 ? 1 : resto}`;
}
const nuevoDni = () => String(randomInt(10_000_000, 99_999_999));

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let e: Escenario;
let cola: ColaManual;
let cotizacion: CotizacionFalsa;
let ahora = DIEZ_LIMA;
let soltar: () => Promise<void> = () => Promise.resolve();
let plantillaPrevia: { activa: boolean; meta_template: string | null };
/** Segundo admin de FeSeguros (CP-LEA-07: Carlos). */
let carlos: string;
let ip = 0;
/** Prefijo de IP de esta corrida: el límite cuenta en la base y la base de pruebas se reutiliza. */
const RED = `10.${String(randomInt(0, 256))}`;
/** IP sin usar en esta corrida (CP-LEA-08). */
const ipNueva = () => `${RED}.${String(++ip >> 8)}.${String(ip & 255)}`;

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  bd = clienteDuenio();
  // La plantilla de WhatsApp del aviso es de toda la plataforma: se aprueba solo durante la prueba.
  soltar = await candadoIntegraciones(clienteDuenio(), 'exclusivo');
  plantillaPrevia = await bd.plantillaMensaje.findUniqueOrThrow({
    where: { clave_canal: PLANTILLA_WA },
    select: { activa: true, meta_template: true },
  });
  await bd.plantillaMensaje.update({
    where: { clave_canal: PLANTILLA_WA },
    data: { activa: true, meta_template: 'novit_lead_nuevo' },
  });
  e = await crearEscenario(bd);
  const rolAa = await bd.rol.findUniqueOrThrow({ where: { clave: 'admin_aseguradora' } });
  carlos = (
    await bd.usuario.create({
      data: {
        aseguradora_id: e.feseguros,
        tipo_documento: 'dni',
        nro_documento: nuevoDni(),
        nombres: 'Carlos',
        apellido_paterno: 'Mendoza',
        email: `carlos.mendoza.${e.sufijo}@example.com`,
        celular: '+51987000222',
        acepta_whatsapp: true,
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    })
  ).id;
  await bd.usuarioRol.create({ data: { usuario_id: carlos, rol_id: rolAa.id } });
  // Ana (admin de FeSeguros de la escena) también acepta WhatsApp (CP-LEA-06).
  await bd.usuario.update({
    where: { id: e.usuarios.adminFeSeguros },
    data: { celular: '+51987000111', acepta_whatsapp: true },
  });

  const dir = directorioTemporal('leads');
  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    WEB_ORIGEN: 'https://web.prueba.pe',
  });
  cola = new ColaManual();
  cotizacion = new CotizacionFalsa();
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(SERVICIO_COLAS)
    .useValue(cola)
    .overrideProvider(SERVICIO_CORREO)
    .useValue(new CorreoLocal(join(dir, 'correos')))
    .overrideProvider(SERVICIO_WHATSAPP)
    .useValue(new WhatsappLocal(join(dir, 'whatsapp')))
    .overrideProvider(CanalesPlataforma)
    .useValue(canalesConWhatsapp)
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue({ ahora: () => new Date(ahora) })
    .overrideProvider(COTIZACION_EMIFAST)
    .useValue(cotizacion)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  // Cada prueba envía desde su IP (X-Forwarded-For), como detrás del proxy de Vercel.
  app.set('trust proxy', true);
  await app.init();
  servidor = app.getHttpServer();
}, 180_000);

afterAll(async () => {
  await bd.plantillaMensaje.update({ where: { clave_canal: PLANTILLA_WA }, data: plantillaPrevia });
  await app.close();
  await bd.$disconnect();
  await soltar();
});

beforeEach(() => {
  ahora = DIEZ_LIMA;
  cola.pendientes = [];
});

const como = (usuarioId: string) => ({
  get: (ruta: string) =>
    request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId),
  patch: (ruta: string, cuerpo: object) =>
    request(servidor).patch(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
  post: (ruta: string, cuerpo?: object) =>
    request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
});

/** Cada envío desde una IP distinta, salvo que la prueba la fije (CP-LEA-08). */
function enviar(cuerpo: Record<string, unknown>, desde = ipNueva()) {
  return request(servidor).post('/v1/public/leads').set('x-forwarded-for', desde).send(cuerpo);
}

const formulario = (o: Record<string, unknown> = {}) => ({
  empresa_nombre: 'Minera Nueva S.A.',
  contacto_nombre: 'Rosa Vega',
  cargo: 'Jefa de SST',
  email: `rosa.vega.${randomUUID().slice(0, 8)}@example.com`,
  celular: '987654321',
  rango_trabajadores: '51_200',
  acepta_privacidad: true,
  captcha: TOKEN_CAPTCHA_PRUEBA,
  aseguradora_id: e.feseguros,
  ...o,
});

async function leadPorCorreo(email: string) {
  return bd.lead.findFirst({ where: { email } });
}

/** Lead de una aseguradora creado como dueño (sin pasar por el formulario). */
async function crearLead(
  o: {
    aseguradora?: string;
    estado?: 'nuevo' | 'en_seguimiento' | 'convertido' | 'descartado';
    asesor?: string | null;
    ruc?: string | null;
    empresa?: string;
    contacto?: string;
    creado?: Date;
  } = {},
) {
  const estado = o.estado ?? 'nuevo';
  let empresa_id: string | null = null;
  if (estado === 'convertido') {
    empresa_id = (
      await bd.empresa.create({
        data: {
          aseguradora_id: o.aseguradora ?? e.feseguros,
          razon_social: 'Convertida S.A.C.',
          ruc: rucValido(),
          rubro: 'servicios',
          origen: 'lead',
          estado: 'activa',
        },
      })
    ).id;
  }
  return bd.lead.create({
    data: {
      aseguradora_id: o.aseguradora ?? e.feseguros,
      empresa_nombre: o.empresa ?? 'Pesquera Pacífico Sur S.A.C.',
      ruc: o.ruc ?? null,
      contacto_nombre: o.contacto ?? 'Lorena Castillo',
      email: `lorena.${randomUUID().slice(0, 8)}@example.com`,
      celular: '987650005',
      rango_trabajadores: 'r51_200',
      acepta_privacidad: true,
      estado,
      asesor_id: o.asesor ?? null,
      empresa_id,
      motivo_descarte: estado === 'descartado' ? 'No califica.' : null,
      ...(o.creado === undefined ? {} : { creado_en: o.creado }),
    },
  });
}

describe('RN-LEA-01 · formulario público (POST /public/leads)', () => {
  it('CP-LEA-01: sin aceptar la privacidad responde 422 con el mensaje y no crea el lead', async () => {
    const datos = formulario({ acepta_privacidad: false });
    const r = await enviar(datos);
    expect(r.status).toBe(422);
    expect(c(r).error.mensaje).toBe(MENSAJE_PRIVACIDAD_LEAD);
    expect(c(r).error.fields).toContainEqual({
      campo: 'acepta_privacidad',
      codigo: 'RN-LEA-01',
      mensaje: 'Acepta la política de privacidad para continuar.',
    });
    expect(await leadPorCorreo(datos.email)).toBeNull();
  });

  it('CP-LEA-03: con RUC inválido responde 422 «El RUC no es válido.»; sin RUC se crea nuevo', async () => {
    const malo = formulario({ ruc: '20512345678' });
    const r = await enviar(malo);
    expect(r.status).toBe(422);
    expect(c(r).error.fields).toContainEqual({
      campo: 'ruc',
      codigo: 'RN-ORG-01',
      mensaje: MENSAJE_RUC_INVALIDO,
    });
    expect(await leadPorCorreo(malo.email)).toBeNull();

    const sinRuc = formulario();
    const ok = await enviar(sinRuc);
    expect(ok.status).toBe(201);
    expect(c(ok).mensaje).toBe(MENSAJE_LEAD_RECIBIDO);
    const lead = await leadPorCorreo(sinRuc.email);
    expect(lead).toMatchObject({
      estado: 'nuevo',
      ruc: null,
      celular: '987654321',
      aseguradora_id: e.feseguros,
      acepta_privacidad: true,
    });
  });

  it('CP-LEA-08: captcha inválido → 422 sin lead; 5 válidos con sus utm; el sexto → 429 con Retry-After', async () => {
    const desde = ipNueva();
    const sinCaptcha = formulario({ captcha: 'otro' });
    const r = await enviar(sinCaptcha, desde);
    expect(r.status).toBe(422);
    expect(c(r).error.mensaje).toBe(MENSAJE_CAPTCHA_LEAD);
    expect(await leadPorCorreo(sinCaptcha.email)).toBeNull();
    // Un campo inválido tampoco gasta el cupo (P-167): solo cuentan los leads creados.
    expect((await enviar(formulario({ celular: '12' }), desde)).status).toBe(422);

    const correos: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const d = formulario({ utm: { utm_source: 'google', utm_campaign: `sctr-${String(i)}` } });
      correos.push(d.email);
      expect((await enviar(d, desde)).status).toBe(201);
    }
    for (const [i, correo] of correos.entries()) {
      const lead = await leadPorCorreo(correo);
      expect(lead?.estado).toBe('nuevo');
      expect(lead?.utm).toEqual({ utm_source: 'google', utm_campaign: `sctr-${String(i)}` });
    }
    const sexto = formulario();
    const limite = await enviar(sexto, desde);
    expect(limite.status).toBe(429);
    expect(c(limite).error).toMatchObject({ codigo: 'LIMITE', mensaje: MENSAJE_LIMITE_LEADS });
    // El primero se liberará a la hora de su envío, que fue hace unos segundos.
    const espera = Number(limite.headers['retry-after']);
    expect(espera).toBeGreaterThan(3_500);
    expect(espera).toBeLessThanOrEqual(3_600);
    expect(await leadPorCorreo(sexto.email)).toBeNull();
    // Otra IP sigue con su propio cupo.
    expect((await enviar(formulario())).status).toBe(201);
  });

  it('CP-LEA-08 (#358): 20 envíos simultáneos desde la misma IP → exactamente 5 × 201 y 15 × 429', async () => {
    const desde = ipNueva();
    const empresa = `Ráfaga ${randomUUID().slice(0, 8)}`;
    const respuestas = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        enviar(formulario({ empresa_nombre: `${empresa} ${String(i)}` }), desde),
      ),
    );
    const estados = respuestas.map((x) => x.status).sort();
    expect(estados.filter((x) => x === 201)).toHaveLength(5);
    expect(estados.filter((x) => x === 429)).toHaveLength(15);
    for (const x of respuestas.filter((y) => y.status === 429)) {
      expect(c(x).error).toMatchObject({ codigo: 'LIMITE', mensaje: MENSAJE_LIMITE_LEADS });
      expect(Number(x.headers['retry-after'])).toBeGreaterThan(0);
    }
    expect(await bd.lead.count({ where: { empresa_nombre: { startsWith: empresa } } })).toBe(5);
    // Cada lead creado queda una vez en la cuenta del límite (registro_auditoria, con la IP).
    expect(
      await bd.registroAuditoria.count({
        where: {
          accion: ACCION_LEAD_RECIBIDO,
          entidad_id: {
            in: (
              await bd.lead.findMany({
                where: { empresa_nombre: { startsWith: empresa } },
                select: { id: true },
              })
            ).map((l) => l.id),
          },
          ip: desde,
        },
      }),
    ).toBe(5);
  });

  it('RN-LEA-01: devuelve todos los campos obligatorios que faltan', async () => {
    const r = await enviar({
      acepta_privacidad: true,
      captcha: TOKEN_CAPTCHA_PRUEBA,
      aseguradora_id: e.feseguros,
    });
    expect(r.status).toBe(422);
    expect(c(r).error.fields?.map((f) => f.campo)).toEqual([
      'empresa_nombre',
      'contacto_nombre',
      'email',
      'celular',
      'rango_trabajadores',
    ]);
  });
});

describe('RN-LEA-02 y RN-LEA-05 · aviso de lead nuevo', () => {
  let inicio = new Date();
  beforeEach(async () => {
    // Los envíos de cada prueba: los creados desde que empezó (la hora de la base, no la del reloj fijo).
    const [fila] = await bd.$queryRaw<{ ahora: Date }[]>`SELECT clock_timestamp() AS ahora`;
    inicio = fila?.ahora ?? new Date();
  });
  async function enviosDe(usuario: string) {
    const envios = await bd.envioMensaje.findMany({
      where: { usuario_id: usuario, creado_en: { gte: inicio } },
      select: { canal: true, plantilla: { select: { clave: true } } },
    });
    return envios.map((x) => `${x.canal}:${x.plantilla.clave}`).sort();
  }

  it('CP-LEA-06: a las 10:00 los 2 admin reciben el aviso por correo y por WhatsApp, sin espera', async () => {
    const d = formulario({ celular: '987654321' });
    expect((await enviar(d)).status).toBe(201);
    const lead = await leadPorCorreo(d.email);
    if (lead === null) throw new Error('No se creó el lead.');
    for (const admin of [e.usuarios.adminFeSeguros, carlos]) {
      expect(await enviosDe(admin)).toEqual(['correo:lead_nuevo', 'whatsapp:lead_nuevo']);
      const campana = await bd.notificacion.findMany({
        where: { usuario_id: admin, tipo: 'lead' },
      });
      expect(campana.some((n) => n.enlace === `/consola/leads/${lead.id}`)).toBe(true);
    }
    // El admin de la otra aseguradora no recibe nada (CP-LEA-11).
    expect(await enviosDe(e.usuarios.adminSur)).toEqual([]);
    // RN-NOT-02: a las 10:00 salen sin retraso.
    const envios = cola.pendientes.filter((t) => t.tema === TEMA_ENVIO);
    expect(envios).toHaveLength(4);
    expect(envios.every((t) => (t.opciones.retrasoSegundos ?? 0) === 0)).toBe(true);

    // RN-LEA-05: el botón WhatsApp abre wa.me con el celular del lead.
    const detalle = await como(e.usuarios.adminFeSeguros).get(`/leads/${lead.id}`);
    expect(detalle.status).toBe(200);
    expect(c(detalle).whatsapp_url).toBe('https://wa.me/51987654321');
  });

  it('RN-NOT-02: un lead de las 22:30 deja el aviso para las 07:00 de Lima', async () => {
    ahora = NOCHE_LIMA;
    expect((await enviar(formulario())).status).toBe(201);
    const envios = cola.pendientes.filter((t) => t.tema === TEMA_ENVIO);
    expect(envios.length).toBeGreaterThan(0);
    // De 22:30 a 07:00: 8 h 30 min.
    expect(envios.every((t) => t.opciones.retrasoSegundos === 8.5 * 3600)).toBe(true);
  });

  it('CP-LEA-04: el RUC de una empresa cliente marca el lead y el aviso lo dice a todos los admin', async () => {
    const ruc = rucValido();
    const cliente = await bd.empresa.create({
      data: {
        aseguradora_id: e.feseguros,
        razon_social: 'Empresa Andina S.A.C.',
        ruc,
        rubro: 'mineria',
        origen: 'manual',
        estado: 'activa',
      },
    });
    const d = formulario({ ruc, empresa_nombre: 'Empresa Andina S.A.C.' });
    expect((await enviar(d)).status).toBe(201);
    const lead = await leadPorCorreo(d.email);
    expect(lead?.empresa_existente_id).toBe(cliente.id);
    for (const admin of [e.usuarios.adminFeSeguros, carlos]) {
      // La plantilla de WhatsApp «lead_nuevo_cliente» sigue sin aprobar en Meta: sale solo el correo.
      expect(await enviosDe(admin)).toEqual(['correo:lead_nuevo_cliente']);
    }
    const detalle = await como(carlos).get(`/leads/${lead?.id ?? ''}`);
    expect(c(detalle).ya_es_cliente).toEqual({
      id: cliente.id,
      razon_social: 'Empresa Andina S.A.C.',
      en_alcance: true,
    });
  });
});

describe('RN-LEA-03 · transiciones, asesor y notas', () => {
  it('CP-LEA-05: transiciones del lead', async () => {
    const lead = await crearLead();
    const ana = como(e.usuarios.adminFeSeguros);
    const directo = await ana.patch(`/leads/${lead.id}`, { estado: 'convertido' });
    expect(directo.status).toBe(409);
    expect(c(directo).error.codigo).toBe('TRANSICION_INVALIDA');

    const seguimiento = await ana.patch(`/leads/${lead.id}`, { estado: 'en_seguimiento' });
    expect(seguimiento.status).toBe(200);
    expect(c(seguimiento).estado).toBe('en_seguimiento');

    const sinMotivo = await ana.patch(`/leads/${lead.id}`, { estado: 'descartado' });
    expect(sinMotivo.status).toBe(422);
    expect(c(sinMotivo).error.fields).toEqual([
      { campo: 'motivo_descarte', codigo: 'RN-LEA-03', mensaje: MENSAJE_MOTIVO_DESCARTE },
    ]);
    expect((await bd.lead.findUniqueOrThrow({ where: { id: lead.id } })).estado).toBe(
      'en_seguimiento',
    );

    const descartado = await ana.patch(`/leads/${lead.id}`, {
      estado: 'descartado',
      motivo_descarte: 'No realiza actividades de riesgo.',
    });
    expect(descartado.status).toBe(200);
    const guardado = await bd.lead.findUniqueOrThrow({ where: { id: lead.id } });
    expect(guardado).toMatchObject({
      estado: 'descartado',
      motivo_descarte: 'No realiza actividades de riesgo.',
    });

    const volver = await ana.patch(`/leads/${lead.id}`, { estado: 'nuevo' });
    expect(volver.status).toBe(409);
    expect(c(volver).error.codigo).toBe('TRANSICION_INVALIDA');

    // Cada cambio deja su nota automática; el motivo también queda como nota.
    const notas = await bd.leadNota.findMany({
      where: { lead_id: lead.id },
      orderBy: { creado_en: 'asc' },
    });
    expect(notas.map((n) => n.texto)).toEqual([
      'Pasó a en seguimiento',
      'Asesor: Ana Torres',
      'Descartado: No realiza actividades de riesgo.',
    ]);
    const auditoria = await bd.registroAuditoria.count({
      where: { accion: 'lead.actualizar', entidad_id: lead.id },
    });
    expect(auditoria).toBe(2);
  });

  it('CP-LEA-07: quien lo pasa a en seguimiento queda como asesor; Carlos lo reasigna a su nombre', async () => {
    const lead = await crearLead();
    await como(e.usuarios.adminFeSeguros).patch(`/leads/${lead.id}`, { estado: 'en_seguimiento' });
    expect((await bd.lead.findUniqueOrThrow({ where: { id: lead.id } })).asesor_id).toBe(
      e.usuarios.adminFeSeguros,
    );
    const r = await como(carlos).patch(`/leads/${lead.id}`, { asesor_id: carlos });
    expect(r.status).toBe(200);
    expect(c(r).asesor).toEqual({ id: carlos, nombre: 'Carlos Mendoza' });
    expect((await bd.lead.findUniqueOrThrow({ where: { id: lead.id } })).asesor_id).toBe(carlos);
    const notas = await bd.leadNota.findMany({
      where: { lead_id: lead.id },
      orderBy: { creado_en: 'asc' },
    });
    expect(notas.at(-1)).toMatchObject({ texto: 'Asesor: Carlos Mendoza', usuario_id: carlos });
  });

  it('RN-LEA-05: el superadmin pasa a seguimiento sin quedar como asesor, y puede reasignar', async () => {
    const lead = await crearLead();
    const sa = como(e.usuarios.superadmin);
    await sa.patch(`/leads/${lead.id}`, { estado: 'en_seguimiento' });
    expect((await bd.lead.findUniqueOrThrow({ where: { id: lead.id } })).asesor_id).toBeNull();
    expect((await sa.patch(`/leads/${lead.id}`, { asesor_id: carlos })).status).toBe(200);
    expect((await sa.patch(`/leads/${lead.id}`, { asesor_id: e.usuarios.superadmin })).status).toBe(
      422,
    );
  });

  it('RN-LEA-05: no se reasigna un lead cerrado', async () => {
    const lead = await crearLead({ estado: 'descartado' });
    const r = await como(carlos).patch(`/leads/${lead.id}`, { asesor_id: carlos });
    expect(r.status).toBe(409);
  });

  it('CP-LEA-10: la nota queda con su autor y su fecha; no hay ruta para editarla ni borrarla', async () => {
    const lead = await crearLead();
    const r = await como(carlos).post(`/leads/${lead.id}/notas`, { texto: 'Llamar el lunes' });
    expect(r.status).toBe(201);
    expect(c(r)).toMatchObject({
      texto: 'Llamar el lunes',
      autor: { id: carlos, nombre: 'Carlos Mendoza' },
    });
    expect(typeof c(r).creado_en).toBe('string');
    const vacia = await como(carlos).post(`/leads/${lead.id}/notas`, { texto: '  ' });
    expect(vacia.status).toBe(422);
    const nota = c(r).id as string;
    expect(
      (
        await request(servidor)
          .patch(`/v1/leads/${lead.id}/notas/${nota}`)
          .set(CABECERA_USUARIO_PRUEBA, carlos)
          .send({ texto: 'x' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(servidor)
          .delete(`/v1/leads/${lead.id}/notas/${nota}`)
          .set(CABECERA_USUARIO_PRUEBA, carlos)
      ).status,
    ).toBe(404);
  });
});

describe('RN-LEA-04 · convertir en empresa', () => {
  const admin = (o: Record<string, unknown> = {}) => ({
    tipo_documento: 'dni',
    nro_documento: nuevoDni(),
    nombres: 'Rosa',
    apellido_paterno: 'Vega',
    apellido_materno: 'Paz',
    email: `rosa.${randomUUID().slice(0, 8)}@example.com`,
    celular: '987654321',
    ...o,
  });

  it('CP-LEA-09: sin datos 422; con el RUC de Andina 409 y sigue en seguimiento; completo, convertido', async () => {
    const lead = await crearLead({
      estado: 'en_seguimiento',
      asesor: e.usuarios.adminFeSeguros,
      empresa: 'Rosa Vega Servicios',
      contacto: 'Rosa Vega',
    });
    const ana = como(e.usuarios.adminFeSeguros);
    const sinDatos = await ana.post(`/leads/${lead.id}/convertir`, {
      razon_social: 'Rosa Vega Servicios S.A.C.',
      admin: { tipo_documento: 'dni', nombres: 'Rosa', email: 'rosa@example.com' },
    });
    expect(sinDatos.status).toBe(422);
    expect(c(sinDatos).error.fields?.map((f) => f.campo)).toEqual(
      expect.arrayContaining(['ruc', 'rubro', 'admin.nro_documento', 'admin.apellido_paterno']),
    );

    const rucAndina = rucValido();
    await bd.empresa.create({
      data: {
        aseguradora_id: e.feseguros,
        razon_social: 'Empresa Andina S.A.C.',
        ruc: rucAndina,
        rubro: 'mineria',
        origen: 'manual',
        estado: 'activa',
      },
    });
    const duplicado = await ana.post(`/leads/${lead.id}/convertir`, {
      ruc: rucAndina,
      razon_social: 'Rosa Vega Servicios S.A.C.',
      rubro: 'servicios',
      admin: admin(),
    });
    expect(duplicado.status).toBe(409);
    expect(c(duplicado).error.mensaje).toBe(MENSAJE_RUC_DUPLICADO);
    expect(await bd.lead.findUniqueOrThrow({ where: { id: lead.id } })).toMatchObject({
      estado: 'en_seguimiento',
      empresa_id: null,
    });
    expect(await bd.leadNota.count({ where: { lead_id: lead.id } })).toBe(0);

    const ruc = rucValido();
    const datosAdmin = admin();
    const ok = await ana.post(`/leads/${lead.id}/convertir`, {
      ruc,
      razon_social: 'Rosa Vega Servicios S.A.C.',
      rubro: 'servicios',
      admin: datosAdmin,
    });
    expect(ok.status).toBe(201);
    const empresa = await bd.empresa.findUniqueOrThrow({ where: { ruc } });
    expect(empresa).toMatchObject({
      origen: 'lead',
      aseguradora_id: e.feseguros,
      estado: 'activa',
    });
    const rosa = await bd.usuario.findFirstOrThrow({
      where: { empresa_id: empresa.id, nro_documento: datosAdmin.nro_documento },
      include: { roles: { include: { rol: true } } },
    });
    expect(rosa.estado).toBe('invitado');
    expect(rosa.roles.map((r) => r.rol.clave)).toEqual(['admin_empresa']);
    expect(await bd.lead.findUniqueOrThrow({ where: { id: lead.id } })).toMatchObject({
      estado: 'convertido',
      empresa_id: empresa.id,
    });
    const notas = await bd.leadNota.findMany({ where: { lead_id: lead.id } });
    expect(notas.map((n) => n.texto)).toEqual(['Convertido en empresa']);
    const detalle = await ana.get(`/leads/${lead.id}`);
    expect(c(detalle).empresa).toEqual({
      id: empresa.id,
      razon_social: 'Rosa Vega Servicios S.A.C.',
      en_alcance: true,
    });
    expect(typeof c(detalle).convertido_en).toBe('string');
  });

  it('CP-LEA-02: convertir solo desde en seguimiento (un lead nuevo responde 409)', async () => {
    const lead = await crearLead();
    const r = await como(carlos).post(`/leads/${lead.id}/convertir`, {
      ruc: rucValido(),
      razon_social: 'Nueva S.A.C.',
      rubro: 'servicios',
      admin: admin(),
    });
    expect(r.status).toBe(409);
    expect(c(r).error.codigo).toBe('TRANSICION_INVALIDA');
    expect(await bd.lead.findUniqueOrThrow({ where: { id: lead.id } })).toMatchObject({
      estado: 'nuevo',
    });
  });
});

describe('CP-LEA-10 · indicadores, filtros y CSV', () => {
  it('CP-LEA-10: 7 recibidos, 3 sin atender, 2 en seguimiento, 1 convertido; CSV de los 3 nuevos', async () => {
    // Aseguradora propia, para contar solo sus leads.
    const aseguradora = (
      await bd.aseguradora.create({
        data: {
          razon_social: 'FeSeguros CSV S.A.',
          ruc: rucValido(),
          nombre_portal: 'Escuela de Prevención',
          dominio: `${randomUUID()}.prueba.pe`,
          logo_url: 'https://feseguros.test/logo.png',
          color_primario: '#287DA1',
          estado: 'activa',
        },
      })
    ).id;
    const rolAa = await bd.rol.findUniqueOrThrow({ where: { clave: 'admin_aseguradora' } });
    const admin = (
      await bd.usuario.create({
        data: {
          aseguradora_id: aseguradora,
          tipo_documento: 'dni',
          nro_documento: nuevoDni(),
          nombres: 'Valeria',
          apellido_paterno: 'Ríos',
          email: `valeria.${randomUUID().slice(0, 8)}@example.com`,
          estado: 'activo',
          origen: 'manual',
          debe_cambiar_password: false,
        },
      })
    ).id;
    await bd.usuarioRol.create({ data: { usuario_id: admin, rol_id: rolAa.id } });
    const base = Date.parse('2026-12-10T15:00:00Z');
    const leads = [];
    for (const [i, estado] of (
      [
        'nuevo',
        'nuevo',
        'nuevo',
        'en_seguimiento',
        'en_seguimiento',
        'convertido',
        'descartado',
      ] as const
    ).entries()) {
      leads.push(
        await crearLead({
          aseguradora,
          estado,
          asesor: estado === 'nuevo' ? null : admin,
          empresa: i === 0 ? '=HYPERLINK("http://malo")' : `Empresa ${String(i)} S.A.C.`,
          creado: new Date(base + i * 3_600_000),
        }),
      );
    }
    const valeria = como(admin);
    const lista = await valeria.get('/leads');
    expect(lista.status).toBe(200);
    expect(c(lista).indicadores).toEqual({
      recibidos: 7,
      sin_atender: 3,
      en_seguimiento: 2,
      convertidos: 1,
    });
    // Los más recientes primero.
    expect((c(lista).datos as { id: string }[])[0]?.id).toBe(leads[6]?.id);

    const sinAtender = await valeria.get('/leads?estado=nuevo');
    expect(c(sinAtender).total).toBe(3);

    const csv = await valeria
      .get('/leads/exportar.csv?estado=nuevo')
      .buffer(true)
      .parse((res, fin) => {
        let datos = '';
        res.setEncoding('utf8');
        res.on('data', (t: string) => (datos += t));
        res.on('end', () => {
          fin(null, datos);
        });
      });
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    const lineas = (csv.body as string)
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lineas[0]).toBe(
      '"Fecha de recepción";"Empresa";"RUC";"Contacto";"Cargo";"Correo";"Celular";"Rango de trabajadores";"Estado";"Asesor";"Ya es cliente";"Motivo de descarte";"Fecha de conversión"',
    );
    expect(lineas).toHaveLength(4);
    expect(lineas.slice(1).every((l) => l.includes('"Nuevo"'))).toBe(true);
    expect(csv.body as string).toContain(`"'=HYPERLINK(""http://malo"")"`);
    expect(
      await bd.registroAuditoria.count({ where: { accion: 'lead.exportar', usuario_id: admin } }),
    ).toBe(1);

    // Filtro por fechas de recepción (días de Lima) y por asesor.
    const dia = await valeria.get('/leads?desde=2026-12-10&hasta=2026-12-10');
    expect(c(dia).total).toBe(7);
    const antes = await valeria.get('/leads?hasta=2026-12-09');
    expect(c(antes).total).toBe(0);
    const sinAsesor = await valeria.get('/leads?asesor=sin_asesor');
    expect(c(sinAsesor).total).toBe(3);
  });

  it('CP-LEA-10 (#359): una fecha imposible en el filtro → 422 VALIDACION, no 500, en la lista y el CSV', async () => {
    const ana = como(e.usuarios.adminFeSeguros);
    for (const ruta of [
      '/leads?desde=2026-13-45',
      '/leads?hasta=2027-02-30',
      '/leads/exportar.csv?desde=2026-00-10',
    ]) {
      const r = await ana.get(ruta);
      expect(r.status, ruta).toBe(422);
      expect(c(r).error.codigo).toBe('VALIDACION');
      expect(c(r).error.fields?.[0]).toMatchObject({
        mensaje: 'Usa la fecha con el formato AAAA-MM-DD.',
      });
    }
  });
});

describe('CP-LEA-11 · cada aseguradora ve solo sus leads', () => {
  it('CP-LEA-11: lead ajeno 404; reasignar a otra aseguradora 422; admin_empresa 403', async () => {
    const propio = await crearLead({ empresa: 'Lead propio FeSeguros' });
    const ajeno = await crearLead({ aseguradora: e.otraAseguradora, empresa: 'Lead del Sur' });
    const ana = como(e.usuarios.adminFeSeguros);

    const lista = await ana.get('/leads?q=lead');
    const ids = (c(lista).datos as { id: string }[]).map((l) => l.id);
    expect(ids).toContain(propio.id);
    expect(ids).not.toContain(ajeno.id);
    const otro = await ana.get(`/leads/${ajeno.id}`);
    expect(otro.status).toBe(404);
    expect(c(otro).error.codigo).toBe('NO_ENCONTRADO');
    expect((await ana.patch(`/leads/${ajeno.id}`, { estado: 'en_seguimiento' })).status).toBe(404);
    expect((await ana.post(`/leads/${ajeno.id}/notas`, { texto: 'x' })).status).toBe(404);

    const reasignar = await ana.patch(`/leads/${propio.id}`, { asesor_id: e.usuarios.adminSur });
    expect(reasignar.status).toBe(422);
    expect(c(reasignar).error.fields?.[0]?.mensaje).toBe(MENSAJE_ASESOR_INVALIDO);
    expect((await bd.lead.findUniqueOrThrow({ where: { id: propio.id } })).asesor_id).toBeNull();

    const ae = await como(e.usuarios.adminAndina).get('/leads');
    expect(ae.status).toBe(403);
    expect(c(ae).error.codigo).toBe('SIN_PERMISO');
    expect((await como(e.usuarios.adminAndina).get('/leads/exportar.csv')).status).toBe(403);

    // Un RUC que es cliente de otra aseguradora: se marca, sin nombrar la empresa (RN-ORG-02).
    const rucAjeno = rucValido();
    await bd.empresa.create({
      data: {
        aseguradora_id: e.otraAseguradora,
        razon_social: 'Cliente del Sur S.A.C.',
        ruc: rucAjeno,
        rubro: 'servicios',
        origen: 'manual',
        estado: 'activa',
      },
    });
    const conRucAjeno = formulario({ ruc: rucAjeno });
    expect((await enviar(conRucAjeno)).status).toBe(201);
    const marcado = await leadPorCorreo(conRucAjeno.email);
    const vista = await ana.get(`/leads/${marcado?.id ?? ''}`);
    expect(c(vista).ya_es_cliente).toEqual({ id: null, razon_social: null, en_alcance: false });
    expect(JSON.stringify(vista.body)).not.toContain('Cliente del Sur');

    // El superadmin ve los dos, cada uno con su compañía (T-173 #626).
    for (const [aseguradora, suyo, otro] of [
      [e.feseguros, propio.id, ajeno.id],
      [e.otraAseguradora, ajeno.id, propio.id],
    ] as const) {
      const sa = await como(e.usuarios.superadmin)
        .get('/leads?q=lead')
        .set('X-Marca', await claveDeMarca(bd, aseguradora));
      const ids = (c(sa).datos as { id: string }[]).map((l) => l.id);
      expect(ids).toContain(suyo);
      expect(ids).not.toContain(otro);
    }
  });
});

describe('RN-INT-16 · Leads → cotización SCTR', () => {
  it('CP-INT-09: desactivado por defecto; activado, el lead con RUC que no es cliente crea la cotización', async () => {
    const integracion = await bd.integracion.create({
      data: {
        tipo: 'emifast',
        aseguradora_id: e.feseguros,
        activa: false,
        config: {},
        secretos_cifrados: Buffer.alloc(0),
        estado: 'desactivada',
      },
    });
    const primero = formulario({ ruc: rucValido() });
    expect((await enviar(primero)).status).toBe(201);
    expect(cola.pendientes.filter((t) => t.tema === TEMA_COTIZACION_LEADS)).toHaveLength(0);

    await bd.integracionFlujo.create({
      data: { integracion_id: integracion.id, clave: FLUJO_LEADS_COTIZACION, activo: true },
    });
    const ruc = rucValido();
    const segundo = formulario({ ruc, empresa_nombre: 'Agro Norte S.A.C.' });
    expect((await enviar(segundo)).status).toBe(201);
    await cola.entregar(TEMA_COTIZACION_LEADS);
    const lead = await leadPorCorreo(segundo.email);
    expect(cotizacion.creadas).toEqual([
      {
        lead_id: lead?.id,
        ruc,
        razon_social: 'Agro Norte S.A.C.',
        rango_trabajadores: '51_200',
        contacto: 'Rosa Vega',
        email: segundo.email,
        celular: '987654321',
      },
    ]);

    // Sin RUC no se envía, y la actividad lo dice.
    expect((await enviar(formulario())).status).toBe(201);
    expect(cola.pendientes.filter((t) => t.tema === TEMA_COTIZACION_LEADS)).toHaveLength(0);
    expect(
      await bd.registroAuditoria.count({
        where: { entidad_id: integracion.id, accion: 'integracion.cotizacion_sin_ruc' },
      }),
    ).toBe(1);
  });
});
