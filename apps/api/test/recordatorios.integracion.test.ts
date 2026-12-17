import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { ACCION_RECORDATORIO, MENSAJES_RECORDATORIO } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import {
  type OpcionesEncolado,
  type Procesador,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import { SERVICIO_WHATSAPP } from '../src/infraestructura/whatsapp/servicio-whatsapp.js';
import { WhatsappLocal } from '../src/infraestructura/whatsapp/whatsapp-local.js';
import { CanalesPlataforma } from '../src/notificaciones/canales-plataforma.js';
import { RELOJ_NOTIFICACIONES } from '../src/notificaciones/notificaciones.service.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import { clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  directorioTemporal,
  tokenDesdeBase,
} from './utilidades.js';

// T-79 (#434): POST /recordatorios (07 §12; RN-NOT-07; P-178 #433 punto 1; P-180 #443) contra
// PostgreSQL real con la RLS y la API como novit_api (#142). CP-NOT-16 (canal por RN-NOT-01, uno al
// día, omitidos y nunca a quien no activó su cuenta, CP-ACT-16) y CP-NOT-17 (aislamiento entre
// empresas y roles). Toma el candado exclusivo de integraciones: aprueba la variante de WhatsApp de
// recordatorio_manual y la deja como estaba.

type Servidor = Parameters<typeof request>[0];

/** Cola que guarda lo encolado sin entregarlo: el envío ya quedó en envio_mensaje. */
class ColaQuieta implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = true;
  encolados: { tema: string; opciones: OpcionesEncolado }[] = [];
  encolar(tema: string, _carga: unknown, opciones: OpcionesEncolado = {}) {
    this.encolados.push({ tema, opciones });
    return Promise.resolve({ id: randomUUID() });
  }
  registrarProcesador<T>(_tema: string, _procesador: Procesador<T>): void {
    // Sin entrega: la prueba revisa envio_mensaje y la campana.
  }
}

/** WhatsApp con credenciales y activo, sin tocar la fila de integracion. */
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

const PLANTILLA_WA = { clave: 'recordatorio_manual', canal: 'whatsapp' } as const;

const reloj = { ahora: () => new Date() };

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let cola: ColaQuieta;
let e: Escenario;
let categoria: string;
let rolTrabajador: string;
let soltar: () => Promise<void> = () => Promise.resolve();
let plantillaPrevia: { activa: boolean; meta_template: string | null };

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'exclusivo');
  bd = clienteDuenio();
  plantillaPrevia = await bd.plantillaMensaje.findUniqueOrThrow({
    where: { clave_canal: PLANTILLA_WA },
    select: { activa: true, meta_template: true },
  });
  await bd.plantillaMensaje.update({
    where: { clave_canal: PLANTILLA_WA },
    data: { activa: true, meta_template: 'novit_recordatorio_manual' },
  });
  e = await crearEscenario(bd);
  categoria = await crearCategoria(bd, 'Seguridad');
  rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;

  const dir = directorioTemporal('recordatorios');
  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    WEB_ORIGEN: 'https://web.prueba.pe',
  });
  cola = new ColaQuieta();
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
    .useValue(reloj)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
}, 180_000);

afterAll(async () => {
  await bd.plantillaMensaje.update({ where: { clave_canal: PLANTILLA_WA }, data: plantillaPrevia });
  await app.close();
  await bd.$disconnect();
  await soltar();
});

/** Instante a una hora de Lima de hoy (Lima es UTC−5). */
function aLasDeLima(hora: number, minuto = 0): Date {
  const lima = new Date(Date.now() - 5 * 3_600_000);
  return new Date(
    Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate(), hora + 5, minuto),
  );
}

beforeEach(() => {
  cola.encolados = [];
  const a10 = aLasDeLima(10);
  reloj.ahora = () => a10;
});

const recordar = (quien: string, usuario_ids: unknown) =>
  request(servidor)
    .post('/v1/recordatorios')
    .set(CABECERA_USUARIO_PRUEBA, quien)
    .send({ usuario_ids });

let n = 0;
/** Trabajador con o sin correo y WhatsApp, y con o sin un curso pendiente. */
async function trabajador(
  nombres: string,
  d: {
    empresa?: string;
    email?: boolean;
    whatsapp?: boolean;
    estado?: 'activo' | 'pre_matriculado' | 'invitado' | 'bloqueado' | 'inactivo';
    pendiente?: 'no_iniciado' | 'en_curso' | 'desaprobado' | 'aprobado' | null;
  } = {},
): Promise<string> {
  n += 1;
  const empresa = d.empresa ?? e.andina;
  const u = await bd.usuario.create({
    data: {
      empresa_id: empresa,
      sede_id: empresa === e.andina ? e.sedes.lima : e.sedes.cayma,
      tipo_documento: 'dni',
      nro_documento: String(randomInt(10_000_000, 99_999_999)),
      nombres,
      apellido_paterno: 'Quispe',
      email: d.email === false ? null : e.correo(`${nombres.toLowerCase()}.${String(n)}`),
      celular: d.whatsapp === true ? `9${String(randomInt(10_000_000, 99_999_999))}` : null,
      acepta_whatsapp: d.whatsapp === true,
      fecha_aceptacion_whatsapp: d.whatsapp === true ? new Date() : null,
      estado: d.estado ?? 'activo',
      origen: 'manual',
      debe_cambiar_password: false,
    },
  });
  await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
  const estado = d.pendiente === undefined ? 'en_curso' : d.pendiente;
  if (estado !== null) {
    const c = await crearCurso(bd, {
      categoria,
      titulo: `Uso correcto de EPP ${String(n)} ${e.sufijo}`,
      modulos: [1],
    });
    await crearMatricula(bd, { empresa, usuario: u.id, curso: c.id, estado });
  }
  return u.id;
}

const enviosDe = (usuario: string) =>
  bd.envioMensaje.findMany({
    where: { usuario_id: usuario, plantilla: { clave: 'recordatorio_manual' } },
    select: { canal: true, estado: true },
  });
const campanasDe = (usuario: string) =>
  bd.notificacion.findMany({
    where: { usuario_id: usuario, tipo: 'recordatorio' },
    select: { titulo: true, enlace: true },
  });
const auditoriaDe = (usuario: string) =>
  bd.registroAuditoria.count({ where: { accion: ACCION_RECORDATORIO, entidad_id: usuario } });

describe('CP-NOT-16 · recordatorio manual por el canal de RN-NOT-01 (RN-NOT-07, T-79 #434)', () => {
  it('envía a los activos con cursos pendientes y omite a los demás con su motivo', async () => {
    const juan = await trabajador('Juan', { whatsapp: true });
    const rosa = await trabajador('Rosa');
    const pedro = await trabajador('Pedro', { email: false });
    const pre = await trabajador('Norma', { whatsapp: true, estado: 'pre_matriculado' });
    const invitado = await trabajador('Luis', { estado: 'invitado' });
    const bloqueado = await trabajador('Ana', { estado: 'bloqueado' });
    const inactivo = await trabajador('Elena', { estado: 'inactivo' });
    const alDia = await trabajador('Carlos', { pendiente: 'aprobado' });
    const sinCursos = await trabajador('Mario', { pendiente: null });

    const r = await recordar(e.usuarios.adminAndina, [
      juan,
      rosa,
      pedro,
      pre,
      invitado,
      bloqueado,
      inactivo,
      alDia,
      sinCursos,
      juan,
    ]);
    expect(r.status).toBe(202);
    const cuerpo = r.body as {
      enviados: number;
      omitidos: { usuario_id: string; nombre: string; motivo: string }[];
      en_espera: boolean;
    };
    expect(cuerpo.enviados).toBe(3);
    expect(cuerpo.en_espera).toBe(false);
    expect(cuerpo.omitidos).toEqual([
      { usuario_id: pre, nombre: 'Norma Quispe', motivo: 'Aún no activa su cuenta.' },
      { usuario_id: invitado, nombre: 'Luis Quispe', motivo: 'Aún no activa su cuenta.' },
      { usuario_id: bloqueado, nombre: 'Ana Quispe', motivo: 'Su cuenta está bloqueada.' },
      { usuario_id: inactivo, nombre: 'Elena Quispe', motivo: 'Está inactivo.' },
      { usuario_id: alDia, nombre: 'Carlos Quispe', motivo: 'No tiene cursos pendientes.' },
      { usuario_id: sinCursos, nombre: 'Mario Quispe', motivo: 'No tiene cursos pendientes.' },
    ]);

    // RN-NOT-01: WhatsApp a quien lo aceptó, correo a quien solo tiene correo y solo la app al resto.
    expect(await enviosDe(juan)).toEqual([{ canal: 'whatsapp', estado: 'en_cola' }]);
    expect(await enviosDe(rosa)).toEqual([{ canal: 'correo', estado: 'en_cola' }]);
    expect(await enviosDe(pedro)).toEqual([]);
    for (const u of [juan, rosa, pedro]) {
      expect(await campanasDe(u)).toEqual([
        { titulo: MENSAJES_RECORDATORIO.campana, enlace: '/mis-cursos' },
      ]);
      expect(await auditoriaDe(u)).toBe(1);
    }
    // CP-ACT-16: quien no activó su cuenta no recibe nada, ni WhatsApp ni correo ni campana.
    for (const u of [pre, invitado, bloqueado, inactivo, alDia, sinCursos]) {
      expect(await enviosDe(u)).toEqual([]);
      expect(await campanasDe(u)).toEqual([]);
      expect(await auditoriaDe(u)).toBe(0);
    }
    const auditoria = await bd.registroAuditoria.findFirstOrThrow({
      where: { accion: ACCION_RECORDATORIO, entidad_id: rosa },
      select: { usuario_id: true, empresa_id: true, entidad: true },
    });
    expect(auditoria).toEqual({
      usuario_id: e.usuarios.adminAndina,
      empresa_id: e.andina,
      entidad: 'usuario',
    });
  });

  it('uno al día de Lima por trabajador, venga de la pantalla que venga', async () => {
    const juan = await trabajador('Juan', { whatsapp: true });
    expect((await recordar(e.usuarios.adminAndina, [juan])).body).toMatchObject({ enviados: 1 });

    // Otro admin u otra pantalla, el mismo día a las 20:59: no sale otro.
    reloj.ahora = () => aLasDeLima(20, 59);
    const segundo = await recordar(e.usuarios.superadmin, [juan]);
    expect(segundo.status).toBe(202);
    expect(segundo.body).toEqual({
      enviados: 0,
      omitidos: [{ usuario_id: juan, nombre: 'Juan Quispe', motivo: MENSAJES_RECORDATORIO.yaHoy }],
      en_espera: false,
    });
    expect(await enviosDe(juan)).toHaveLength(1);
    expect(await auditoriaDe(juan)).toBe(1);
  });

  it('de 21:00 a 07:00 queda en espera hasta las 07:00 (RN-NOT-02)', async () => {
    const rosa = await trabajador('Rosa');
    reloj.ahora = () => aLasDeLima(22, 30);
    const r = await recordar(e.usuarios.adminAndina, [rosa]);
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ enviados: 1, en_espera: true });
    // El envío se encola con la espera hasta las 07:00 del día siguiente (8 h 30 min).
    const envio = cola.encolados.find((t) => t.tema === 'notificaciones-envio');
    expect(envio?.opciones.retrasoSegundos).toBe(8.5 * 3600);
  });

  it('dos pedidos a la vez no pasan juntos el límite del día', async () => {
    const rosa = await trabajador('Rosa');
    const [a, b] = await Promise.all([
      recordar(e.usuarios.adminAndina, [rosa]),
      recordar(e.usuarios.adminAndina, [rosa]),
    ]);
    expect([a.status, b.status]).toEqual([202, 202]);
    expect([a.body.enviados, b.body.enviados].sort()).toEqual([0, 1]);
    expect(await auditoriaDe(rosa)).toBe(1);
  });
});

describe('CP-NOT-17 · recordatorios solo de la propia empresa y de quien puede enviarlos', () => {
  it('un trabajador de otra empresa responde 404 y no se envía a nadie', async () => {
    const rosa = await trabajador('Rosa');
    const jose = await trabajador('Jose', { empresa: e.arequipa });
    const r = await recordar(e.usuarios.adminAndina, [rosa, jose]);
    expect(r.status).toBe(404);
    expect(r.body.error.codigo).toBe('NO_ENCONTRADO');
    expect(await enviosDe(rosa)).toEqual([]);
    expect(await auditoriaDe(rosa)).toBe(0);

    const inexistente = await recordar(e.usuarios.adminAndina, [randomUUID()]);
    expect(inexistente.status).toBe(404);
    // Un admin de aseguradora o un superadmin sin empresa tampoco es destinatario.
    expect((await recordar(e.usuarios.adminAndina, [e.usuarios.superadmin])).status).toBe(404);
  });

  it('el superadmin envía a una empresa cualquiera; el admin de Arequipa, solo a la suya', async () => {
    const jose = await trabajador('Jose', { empresa: e.arequipa });
    const r = await recordar(e.usuarios.superadmin, [jose]);
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ enviados: 1, omitidos: [] });
    const rosa = await trabajador('Rosa');
    expect((await recordar(e.usuarios.adminArequipa, [rosa])).status).toBe(404);
  });

  it('el supervisor, el admin de aseguradora y el trabajador reciben 403 SIN_PERMISO', async () => {
    const rosa = await trabajador('Rosa');
    for (const quien of [e.usuarios.supervisorLima, e.usuarios.adminFeSeguros, rosa]) {
      const r = await recordar(quien, [rosa]);
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
    }
    expect(await enviosDe(rosa)).toEqual([]);
  });

  it('valida la lista: vacía o con más de 500 responde 422 con su mensaje', async () => {
    const vacia = await recordar(e.usuarios.adminAndina, []);
    expect(vacia.status).toBe(422);
    expect(vacia.body.error.fields).toEqual([
      expect.objectContaining({ campo: 'usuario_ids', mensaje: 'Elige al menos un trabajador.' }),
    ]);
    const muchos = Array.from({ length: 501 }, () => randomUUID());
    const grande = await recordar(e.usuarios.adminAndina, muchos);
    expect(grande.status).toBe(422);
    expect(grande.body.error.fields).toEqual([
      expect.objectContaining({
        campo: 'usuario_ids',
        mensaje: 'Puedes enviar hasta 500 recordatorios a la vez.',
      }),
    ]);
    expect((await recordar(e.usuarios.adminAndina, ['no-es-uuid'])).status).toBe(422);
  });
});

describe('OpenAPI de POST /recordatorios (07 §12)', () => {
  it('declara el token, el cuerpo y las respuestas 202, 401, 403, 404 y 422', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    type Ruta = {
      post?: { security?: unknown[]; responses: Record<string, unknown>; requestBody?: unknown };
    };
    const ruta = (r.body as { paths: Record<string, Ruta> }).paths['/v1/recordatorios']?.post;
    expect(ruta?.security).toEqual([{ bearer: [] }]);
    expect(ruta?.requestBody).toBeDefined();
    expect(Object.keys(ruta?.responses ?? {})).toEqual(
      expect.arrayContaining(['202', '401', '403', '404', '422']),
    );
  });
});
