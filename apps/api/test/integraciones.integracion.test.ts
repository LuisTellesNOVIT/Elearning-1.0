import 'reflect-metadata';
import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cifrar, codigoTotp, secretoTotp } from '../src/acceso/criptografia.js';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import {
  type OpcionesEncolado,
  type Procesador,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import {
  type CredencialesWhatsapp,
  ErrorProveedorWhatsapp,
  type MensajePlantillaWhatsapp,
  SERVICIO_WHATSAPP,
  type ServicioWhatsapp,
} from '../src/infraestructura/whatsapp/servicio-whatsapp.js';
import { WhatsappLocal } from '../src/infraestructura/whatsapp/whatsapp-local.js';
import { IntegracionesService } from '../src/integraciones/integraciones.service.js';
import { PreferenciasService } from '../src/notificaciones/preferencias.js';
import type { AlcanceSolicitud } from '../src/seguridad/sesion.js';
import {
  type CargaEnvio,
  Notificaciones,
  RELOJ_NOTIFICACIONES,
  TEMA_ENVIO,
} from '../src/notificaciones/notificaciones.service.js';
import {
  clienteDuenio,
  type CuentaPrueba,
  crearCuenta,
  crearEmpresa,
  URL_PRUEBAS,
} from './datos-acceso.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  directorioTemporal,
  tokenDesdeBase,
} from './utilidades.js';

// HU-S04 (#75) contra PostgreSQL real, con la API conectada como novit_api (#142): consola de
// integraciones (RN-INT-01 a RN-INT-07, RN-SEG-11), canal WhatsApp (RN-NOT-01, RN-NOT-04, RN-NOT-05,
// P-105 #203), webhook de Meta (RN-INT-06) y parámetros del token en el 2FA (RN-INT-07). Las filas de
// integración son únicas: este archivo toma el candado exclusivo y deja todo como lo encontró.

type Servidor = Parameters<typeof request>[0];

interface Trabajo {
  tema: string;
  carga: unknown;
  opciones: OpcionesEncolado;
}

/** Cola que no entrega sola: la prueba decide cuándo sale cada envío y cada reintento. */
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

  async entregarDe(envioId: string): Promise<void> {
    const trabajos = this.pendientes.filter(
      (t) => t.tema === TEMA_ENVIO && (t.carga as CargaEnvio).envio_id === envioId,
    );
    this.pendientes = this.pendientes.filter((t) => !trabajos.includes(t));
    for (const t of trabajos) {
      await this.procesadores.get(t.tema)?.(t.carga, { id: 'manual', tema: t.tema, intento: 1 });
    }
  }

  async entregarEnvios(): Promise<void> {
    const trabajos = this.pendientes.filter((t) => t.tema === TEMA_ENVIO);
    this.pendientes = this.pendientes.filter((t) => !trabajos.includes(t));
    for (const t of trabajos) {
      await this.procesadores.get(t.tema)?.(t.carga, { id: 'manual', tema: t.tema, intento: 1 });
    }
  }
}

/** WhatsApp local que puede fallar como Meta (RN-NOT-03, CP-NOT-09). */
class WhatsappControlado implements ServicioWhatsapp {
  fallo: ErrorProveedorWhatsapp | null = null;
  readonly intentos: MensajePlantillaWhatsapp[] = [];
  constructor(readonly interno: WhatsappLocal) {}
  get proveedor() {
    return this.interno.proveedor;
  }
  enviarPlantilla(c: CredencialesWhatsapp, m: MensajePlantillaWhatsapp) {
    this.intentos.push(m);
    if (this.fallo) return Promise.reject(this.fallo);
    return this.interno.enviarPlantilla(c, m);
  }
  consultarNumero(c: CredencialesWhatsapp) {
    return this.interno.consultarNumero(c);
  }
}

const CLAVE_CIFRADO = randomBytes(32).toString('base64');
const TOTP_CLAVE = 'clave-totp-de-prueba-con-32-caracteres-o-mas';
const TOKEN_META = 'EAAprueba0123456789';
const SECRETO_APP = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const lima = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-05:00`);

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let cola: ColaManual;
let correo: CorreoLocal;
let whatsapp: WhatsappControlado;
let notificaciones: Notificaciones;
let reloj = lima('2026-12-14', '10:00');
let archivoDns: string;
let soltar: () => Promise<void> = () => Promise.resolve();

let andina: Awaited<ReturnType<typeof crearEmpresa>>;
let superadmin: CuentaPrueba;
let totpSuperadmin: string;
let adminAndina: CuentaPrueba;
let adminAseguradora: CuentaPrueba;
let trabajador: CuentaPrueba;

/** Estado de las filas y plantillas que este archivo toca, para dejarlas como estaban. */
let respaldo: {
  integraciones: {
    id: string;
    activa: boolean;
    estado: string;
    config: unknown;
    secretos_cifrados: Uint8Array;
  }[];
  plantillas: {
    clave: string;
    canal: 'correo' | 'whatsapp';
    activa: boolean;
    meta_template: string | null;
  }[];
};

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'exclusivo');
  bd = clienteDuenio();
  respaldo = {
    integraciones: await bd.integracion.findMany({
      where: { aseguradora_id: null },
      select: { id: true, activa: true, estado: true, config: true, secretos_cifrados: true },
    }),
    plantillas: await bd.plantillaMensaje.findMany({
      where: { canal: 'whatsapp' },
      select: { clave: true, canal: true, activa: true, meta_template: true },
    }),
  };
  andina = await crearEmpresa(bd, 'Empresa Andina S.A.C.');
  totpSuperadmin = secretoTotp();
  superadmin = await crearCuenta(bd, { empresaId: null, rol: 'superadmin' });
  await bd.usuario.update({
    where: { id: superadmin.id },
    data: { totp_secreto: cifrar(TOTP_CLAVE, totpSuperadmin) },
  });
  adminAndina = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
  adminAseguradora = await crearCuenta(bd, {
    empresaId: null,
    aseguradoraId: andina.aseguradoraId,
    rol: 'admin_aseguradora',
  });
  trabajador = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });

  const dir = directorioTemporal('integraciones');
  archivoDns = join(dir, 'dns.json');
  writeFileSync(archivoDns, '{}');
  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    SECRETOS_CLAVE_CIFRADO: CLAVE_CIFRADO,
    TOTP_CLAVE_CIFRADO: TOTP_CLAVE,
    DNS_DRIVER: 'local',
    DNS_LOCAL_ARCHIVO: archivoDns,
  });
  cola = new ColaManual();
  correo = new CorreoLocal(join(dir, 'correos'));
  whatsapp = new WhatsappControlado(new WhatsappLocal(join(dir, 'whatsapp')));
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(SERVICIO_COLAS)
    .useValue(cola)
    .overrideProvider(SERVICIO_CORREO)
    .useValue(correo)
    .overrideProvider(SERVICIO_WHATSAPP)
    .useValue(whatsapp)
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue({ ahora: () => reloj })
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
  notificaciones = app.get(Notificaciones);
}, 900_000);

afterAll(async () => {
  for (const f of respaldo.integraciones) {
    await bd.integracionFlujo.deleteMany({ where: { integracion_id: f.id } });
    await bd.integracion.update({
      where: { id: f.id },
      data: {
        activa: f.activa,
        estado: f.estado as never,
        config: f.config as never,
        secretos_cifrados: f.secretos_cifrados as Uint8Array<ArrayBuffer>,
      },
    });
  }
  for (const p of respaldo.plantillas) {
    await bd.plantillaMensaje.update({
      where: { clave_canal: { clave: p.clave, canal: p.canal } },
      data: { activa: p.activa, meta_template: p.meta_template },
    });
  }
  await app.close();
  await bd.$disconnect();
  await soltar();
});

beforeEach(() => {
  reloj = lima('2026-12-14', '10:00');
  whatsapp.fallo = null;
  cola.pendientes = [];
  writeFileSync(archivoDns, '{}');
});

const como = (usuarioId: string) => ({
  get: (ruta: string) =>
    request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId),
  patch: (ruta: string, cuerpo: object = {}) =>
    request(servidor).patch(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
  post: (ruta: string, cuerpo: object = {}) =>
    request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
});
const sa = () => como(superadmin.id);

const fila = (tipo: 'correo' | 'whatsapp' | 'token_2fa') =>
  bd.integracion.findFirstOrThrow({ where: { tipo, aseguradora_id: null } });

const auditoria = (entidadId: string, accion: string) =>
  bd.registroAuditoria.findMany({
    where: { entidad: 'integracion', entidad_id: entidadId, accion },
    orderBy: { creado_en: 'asc' },
  });

interface CuerpoError {
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
const errorDe = (r: request.Response) => (r.body as CuerpoError).error;

/** Deja WhatsApp conectado, con número verificado, clave y token de verificación. */
async function conectarWhatsapp(): Promise<void> {
  const w = await fila('whatsapp');
  if (w.activa) return;
  await sa()
    .patch('/integraciones/whatsapp', {
      config: { numero: '+51 1 640 2200', numero_id: '1234567890' },
    })
    .expect(200);
  await sa()
    .post('/integraciones/whatsapp/rotar', { campo: 'token_acceso', valor: TOKEN_META })
    .expect(200);
  await sa()
    .post('/integraciones/whatsapp/rotar', { campo: 'secreto_app', valor: SECRETO_APP })
    .expect(200);
  await sa().post('/integraciones/whatsapp/rotar', { campo: 'token_verificacion' }).expect(200);
  await sa().patch('/integraciones/whatsapp', { activa: true }).expect(200);
}

/** Variante de WhatsApp de la clave (P-113 #212: misma clave, canal whatsapp). */
async function aprobarPlantilla(clave: string, aprobada: boolean): Promise<void> {
  await bd.plantillaMensaje.update({
    where: { clave_canal: { clave, canal: 'whatsapp' } },
    data: aprobada
      ? { activa: true, meta_template: `novit_${clave}` }
      : { activa: false, meta_template: null },
  });
}

const recordatorio = (usuarioId: string) =>
  notificaciones.enviar({
    plantilla: 'certificado_por_vencer',
    usuario_id: usuarioId,
    empresa_id: andina.empresaId,
    origen: 'aviso',
    variables: {
      nombre: 'Norma',
      curso: 'Uso correcto de EPP',
      vence_en: '26/12/2026',
      enlace: 'https://escuela.prueba.pe/mis-cursos',
    },
  });

async function trabajadorConWhatsapp(acepta = true): Promise<CuentaPrueba> {
  const t = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
  await bd.usuario.update({
    where: { id: t.id },
    data: {
      celular: `9${String(randomInt(10_000_000, 99_999_999))}`,
      acepta_whatsapp: acepta,
      fecha_aceptacion_whatsapp: acepta ? new Date() : null,
    },
  });
  return t;
}

describe('RN-INT-01 · CP-INT-03: solo el superadmin configura integraciones', () => {
  it('CP-INT-03: el admin de empresa y el de aseguradora reciben 403 y nada cambia; el cambio del superadmin queda auditado', async () => {
    const antes = await fila('correo');
    for (const u of [adminAndina, adminAseguradora, trabajador]) {
      const r = await como(u.id)
        .patch('/integraciones/correo', { config: { remitente_administrador: 'otro@novit.pe' } })
        .expect(403);
      expect(errorDe(r).codigo).toBe('SIN_PERMISO');
      await como(u.id).get('/integraciones').expect(403);
      await como(u.id).post('/integraciones/correo/revelar', { campo: 'api_key' }).expect(403);
    }
    expect((await fila('correo')).config).toEqual(antes.config);

    const r = await sa()
      .patch('/integraciones/correo', {
        config: { remitente_administrador: 'avisos@novitlearning.pe' },
      })
      .expect(200);
    expect(r.body).toMatchObject({ tipo: 'correo' });
    const [registro] = (await auditoria(antes.id, 'integracion.editar')).slice(-1);
    expect(registro).toMatchObject({
      usuario_id: superadmin.id,
      antes: { tipo: 'correo', remitente_administrador: 'notificaciones@novitlearning.pe' },
      despues: { tipo: 'correo', remitente_administrador: 'avisos@novitlearning.pe' },
    });
    await sa()
      .patch('/integraciones/correo', {
        config: { remitente_administrador: 'notificaciones@novitlearning.pe' },
      })
      .expect(200);
  });

  it('RN-SEG-11: la lista muestra las claves enmascaradas y nunca en claro', async () => {
    await conectarWhatsapp();
    const r = await sa().get('/integraciones').expect(200);
    const texto = JSON.stringify(r.body);
    expect(texto).not.toContain(TOKEN_META);
    expect(texto).not.toContain(SECRETO_APP);
    const wa = (
      r.body as { tipo: string; campos: { clave: string; valor: string | null }[] }[]
    ).find((i) => i.tipo === 'whatsapp');
    expect(wa?.campos.find((c) => c.clave === 'token_acceso')?.valor).toMatch(/^•+$/);
    // En la base, cifradas (RN-INT-02).
    const w = await fila('whatsapp');
    expect(Buffer.from(w.secretos_cifrados).toString('utf8')).not.toContain(TOKEN_META);
  });

  it('un tipo que no existe responde 404', async () => {
    await sa().patch('/integraciones/fax', { activa: true }).expect(404);
  });
});

describe('RN-SEG-11 · CP-INT-01: ver una clave exige 2FA reciente', () => {
  it('CP-INT-01: con el último 2FA hace 30 minutos pide el código; con el código la muestra y queda auditado', async () => {
    await conectarWhatsapp();
    const w = await fila('whatsapp');
    // Último 2FA hace 30 minutos: un registro de dos_pasos.verificar con esa antigüedad.
    reloj = new Date(Date.now() + 30 * 60_000);
    const sin = await sa()
      .post('/integraciones/whatsapp/revelar', { campo: 'token_acceso' })
      .expect(403);
    expect(errorDe(sin).mensaje).toBe('Confirma tu código de verificación para ver la clave.');
    const mal = await sa()
      .post('/integraciones/whatsapp/revelar', { campo: 'token_acceso', codigo: '000000' })
      .expect(403);
    expect(errorDe(mal).codigo).toBe('SIN_PERMISO');

    reloj = new Date();
    const codigo = codigoTotp(totpSuperadmin, Math.floor(Date.now() / 30_000));
    const r = await sa()
      .post('/integraciones/whatsapp/revelar', { campo: 'token_acceso', codigo })
      .expect(200);
    expect(r.body).toEqual({ campo: 'token_acceso', valor: TOKEN_META });
    const [registro] = (await auditoria(w.id, 'integracion.revelar_secreto')).slice(-1);
    expect(registro).toMatchObject({
      usuario_id: superadmin.id,
      despues: { campo: 'token_acceso' },
    });
    expect(JSON.stringify(registro)).not.toContain(TOKEN_META);
    // Dentro de los 10 minutos no lo vuelve a pedir.
    await sa().post('/integraciones/whatsapp/revelar', { campo: 'token_acceso' }).expect(200);
  });
});

describe('RN-SEG-11 y RN-SEG-06 · T-29 (#244, M3 de #95): «Mostrar» limita los códigos como el 2FA del login', () => {
  // La API verifica el código con su reloj: los códigos se calculan con el mismo.
  /** Un código de 6 dígitos que no vale en la ventana de ±1 paso del reloj de la API. */
  const codigoIncorrecto = (): string => {
    const paso = Math.floor(reloj.getTime() / 30_000);
    const validos = [-1, 0, 1, 2].map((d) => codigoTotp(totpSuperadmin, paso + d));
    for (let n = 0; ; n++) {
      const c = String(n).padStart(6, '0');
      if (!validos.includes(c)) return c;
    }
  };
  const codigoCorrecto = () => codigoTotp(totpSuperadmin, Math.floor(reloj.getTime() / 30_000));
  const mostrar = (codigo?: string) =>
    sa().post(
      '/integraciones/whatsapp/revelar',
      codigo === undefined ? { campo: 'token_acceso' } : { campo: 'token_acceso', codigo },
    );
  const registros = (accion: string) =>
    bd.registroAuditoria.findMany({
      where: { usuario_id: superadmin.id, accion },
      orderBy: { creado_en: 'asc' },
    });
  const desbloquear = () =>
    bd.usuario.update({
      where: { id: superadmin.id },
      data: { estado: 'activo', bloqueado_hasta: null },
    });

  /** Sin 2FA reciente: el reloj de la API queda 30 minutos después del último 2FA correcto. */
  const sinDosPasosReciente = () => {
    reloj = new Date(Date.now() + 30 * 60_000);
  };

  it('el tercer código incorrecto bloquea 15 minutos con 423 BLOQUEADO; ni el código correcto pasa hasta que vence', async () => {
    await conectarWhatsapp();
    // Parte de un 2FA correcto: los fallos se cuentan desde ahí.
    sinDosPasosReciente();
    await mostrar(codigoCorrecto()).expect(200);
    const fallosAntes = (await registros('dos_pasos.fallido')).length;
    sinDosPasosReciente();
    try {
      const uno = await mostrar(codigoIncorrecto()).expect(403);
      expect(errorDe(uno)).toEqual({
        codigo: 'SIN_PERMISO',
        mensaje: 'Código incorrecto. Te quedan 2 intentos.',
      });
      const dos = await mostrar(codigoIncorrecto()).expect(403);
      expect(errorDe(dos).mensaje).toBe('Código incorrecto. Te quedan 1 intentos.');
      const tres = await mostrar(codigoIncorrecto()).expect(423);
      expect(errorDe(tres)).toEqual({
        codigo: 'BLOQUEADO',
        mensaje: 'Demasiados intentos. Vuelve a intentar en 15 minutos.',
      });

      // 08 · Usuario: activo → bloqueado, 15 minutos (RN-SEG-06, decisión #130).
      const cuenta = await bd.usuario.findUniqueOrThrow({ where: { id: superadmin.id } });
      expect(cuenta.estado).toBe('bloqueado');
      expect(cuenta.bloqueado_hasta?.getTime()).toBe(reloj.getTime() + 15 * 60_000);

      // Bloqueada, ni el código correcto muestra la clave, y el intento no se cuenta.
      const correcto = await mostrar(codigoCorrecto()).expect(423);
      expect(errorDe(correcto).codigo).toBe('BLOQUEADO');

      // Queda auditado: cada fallo y el bloqueo, sin el código.
      const fallos = await registros('dos_pasos.fallido');
      expect(fallos.length - fallosAntes).toBe(3);
      expect(fallos.at(-1)).toMatchObject({ entidad: 'usuario', entidad_id: superadmin.id });
      const [bloqueo] = (await registros('dos_pasos.bloquear')).slice(-1);
      expect(bloqueo).toMatchObject({ entidad: 'usuario', entidad_id: superadmin.id });
      expect(bloqueo?.despues).toMatchObject({ origen: 'integracion.revelar_secreto' });

      // Pasados los 15 minutos, el código correcto vale y reinicia la cuenta de fallos.
      reloj = new Date(reloj.getTime() + 15 * 60_000 + 1_000);
      const r = await mostrar(codigoCorrecto()).expect(200);
      expect(r.body).toEqual({ campo: 'token_acceso', valor: TOKEN_META });
    } finally {
      await desbloquear();
    }
  });

  it('un código correcto reinicia los intentos', async () => {
    await conectarWhatsapp();
    sinDosPasosReciente();
    try {
      await mostrar(codigoIncorrecto()).expect(403);
      await mostrar(codigoIncorrecto()).expect(403);
      await mostrar(codigoCorrecto()).expect(200);
      // Más de 10 minutos después vuelve a pedir el código, con los 3 intentos.
      reloj = new Date(Date.now() + 30 * 60_000);
      const r = await mostrar(codigoIncorrecto()).expect(403);
      expect(errorDe(r).mensaje).toBe('Código incorrecto. Te quedan 2 intentos.');
      const cuenta = await bd.usuario.findUniqueOrThrow({ where: { id: superadmin.id } });
      expect(cuenta.estado).toBe('activo');
    } finally {
      await desbloquear();
    }
  });

  it('códigos a la vez no pasan el límite: de 6 incorrectos simultáneos, solo 3 se cuentan', async () => {
    await conectarWhatsapp();
    sinDosPasosReciente();
    await mostrar(codigoCorrecto()).expect(200);
    const fallosAntes = (await registros('dos_pasos.fallido')).length;
    sinDosPasosReciente();
    try {
      const respuestas = await Promise.all(
        Array.from({ length: 6 }, () => mostrar(codigoIncorrecto())),
      );
      const estados = respuestas.map((r) => r.status).sort();
      expect(estados).toEqual([403, 403, 423, 423, 423, 423]);
      expect((await registros('dos_pasos.fallido')).length - fallosAntes).toBe(3);
    } finally {
      await desbloquear();
    }
  });
});

describe('RN-INT-07 · CP-INT-08 y CP-INT-13: parámetros del token de seguridad', () => {
  it('CP-INT-08: fuera de rango responde 422 y no cambia nada; los límites se guardan', async () => {
    const antes = await fila('token_2fa');
    for (const config of [
      { vigencia_min: 2 },
      { vigencia_min: 11 },
      { digitos: 5 },
      { digitos: 9 },
      { vigencia_min: 3, digitos: 9 },
    ]) {
      const r = await sa().patch('/integraciones/token_2fa', { config }).expect(422);
      expect(errorDe(r).codigo).toBe('VALIDACION');
      expect((await fila('token_2fa')).config).toEqual(antes.config);
    }
    const r = await sa()
      .patch('/integraciones/token_2fa', { config: { intentos: 5 } })
      .expect(422);
    expect(errorDe(r).fields?.[0]?.mensaje).toBe(
      'Los intentos y los días del dispositivo recordado no se editan.',
    );
    for (const config of [
      { vigencia_min: 3, digitos: 6 },
      { vigencia_min: 10, digitos: 8 },
    ]) {
      await sa().patch('/integraciones/token_2fa', { config }).expect(200);
      expect((await fila('token_2fa')).config).toMatchObject(config);
    }
    // El token no tiene interruptor (P-106 #204).
    await sa().patch('/integraciones/token_2fa', { activa: false }).expect(409);
    await sa()
      .patch('/integraciones/token_2fa', { config: { vigencia_min: 5, digitos: 6 } })
      .expect(200);
  });

  it('CP-INT-13: con 3 minutos y 8 dígitos el código es de 8 y vence a los 3 min; el anterior conserva sus 5 min y 6 dígitos', async () => {
    const login = (c: CuentaPrueba) =>
      request(servidor).post('/v1/auth/login').send({ identificador: c.email, clave: c.password });
    const ultimoCodigo = async (email: string) => {
      await cola.entregarEnvios();
      const m = [...correo.enviados].reverse().find((x) => x.para.includes(email));
      return { codigo: /\b(\d{6,8})\b/.exec(m?.texto ?? '')?.[1] ?? '', texto: m?.texto ?? '' };
    };
    const admin = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
    const otro = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
    const email = admin.email ?? '';

    // Un código emitido antes del cambio: 6 dígitos y 5 minutos.
    const previo = await login(otro).expect(200);
    const anterior = await ultimoCodigo(otro.email ?? '');
    expect(anterior.codigo).toMatch(/^\d{6}$/);
    expect(anterior.texto).toContain('Vence en 5 minutos.');

    await sa()
      .patch('/integraciones/token_2fa', { config: { vigencia_min: 3, digitos: 8 } })
      .expect(200);
    try {
      const r = await login(admin).expect(200);
      expect(r.body).toMatchObject({ requiere_2fa: true, digitos: 8, vigencia_min: 3 });
      const { codigo, texto } = await ultimoCodigo(email);
      expect(codigo).toMatch(/^\d{8}$/);
      expect(texto).toContain('Vence en 3 minutos.');
      const desafio = await bd.codigoVerificacion.findUniqueOrThrow({
        where: { id: (r.body as { desafio_id: string }).desafio_id },
      });
      const vigencia = desafio.expira_en.getTime() - Date.now();
      expect(vigencia).toBeGreaterThan(3 * 60_000 - 10_000);
      expect(vigencia).toBeLessThanOrEqual(3 * 60_000);

      // A los 3 min 10 s: el código venció y se envía uno nuevo.
      await bd.codigoVerificacion.update({
        where: { id: desafio.id },
        data: { expira_en: new Date(Date.now() - 10_000) },
      });
      const vencido = await request(servidor)
        .post('/v1/auth/2fa/verificar')
        .send({ desafio_id: desafio.id, codigo })
        .expect(401);
      expect(errorDe(vencido).mensaje).toBe('El código venció. Te enviamos uno nuevo.');

      // El código anterior al cambio sigue valiendo con sus 6 dígitos.
      const ok = await request(servidor)
        .post('/v1/auth/2fa/verificar')
        .send({
          desafio_id: (previo.body as { desafio_id: string }).desafio_id,
          codigo: anterior.codigo,
        })
        .expect(200);
      expect(ok.body).toMatchObject({ token_type: 'Bearer' });
    } finally {
      await sa()
        .patch('/integraciones/token_2fa', { config: { vigencia_min: 5, digitos: 6 } })
        .expect(200);
    }
  });
});

describe('RN-INT-02 · CP-INT-04, CP-INT-11 y CP-INT-12: claves y Emifast', () => {
  it('CP-INT-04 y CP-INT-12: Emifast guarda su configuración, rota el secreto y el anterior vale 24 horas', async () => {
    const emifast = await bd.integracion.create({
      data: {
        tipo: 'emifast',
        aseguradora_id: andina.aseguradoraId,
        activa: false,
        estado: 'desactivada',
        config: { url_base: null, hora_retorno: '23:59' },
        secretos_cifrados: new Uint8Array(0),
      },
    });
    const q = `?aseguradora_id=${andina.aseguradoraId}`;
    await sa()
      .patch(`/integraciones/emifast${q}`, {
        config: { url_base: 'https://api.emifast.pe/v1', client_id: 'novit-learning' },
      })
      .expect(200);
    expect(await auditoria(emifast.id, 'integracion.editar')).toHaveLength(1);

    // HU-E01 (#76) reemplaza a P-106 (#204): sin client_secret la prueba falla y no se activa; sin
    // activar, «Sincronizar ahora» responde 409.
    const sinClave = await sa().post(`/integraciones/emifast/probar${q}`).expect(200);
    expect((sinClave.body as { ok: boolean }).ok).toBe(false);
    await sa().patch(`/integraciones/emifast${q}`, { activa: true }).expect(422);
    const sinc = await sa().post(`/integraciones/emifast/sincronizar${q}`).expect(409);
    expect(errorDe(sinc)).toEqual({
      codigo: 'CONFLICTO',
      mensaje: 'Activa la integración Emifast para sincronizar.',
    });
    await sa().get(`/integraciones/emifast/sincronizaciones${q}`).expect(200);

    const servicio = app.get(IntegracionesService);
    const revelar = async () => {
      const codigo = codigoTotp(totpSuperadmin, Math.floor(Date.now() / 30_000));
      const r = await sa()
        .post(`/integraciones/emifast/revelar${q}`, { campo: 'client_secret', codigo })
        .expect(200);
      return (r.body as { valor: string }).valor;
    };
    reloj = new Date();
    await sa().post(`/integraciones/emifast/rotar${q}`, { campo: 'client_secret' }).expect(200);
    const primero = await revelar();
    const guardado = await bd.integracion.findUniqueOrThrow({ where: { id: emifast.id } });
    expect(Buffer.from(guardado.secretos_cifrados).toString('latin1')).not.toContain(primero);

    const rotado = await sa()
      .post(`/integraciones/emifast/rotar${q}`, { campo: 'client_secret' })
      .expect(200);
    expect((rotado.body as { anterior_vence_en: string }).anterior_vence_en).toBeTruthy();
    const nuevo = await revelar();
    expect(nuevo).not.toBe(primero);
    const ahora = Date.now();
    const en = (horas: number) => new Date(ahora + horas * 3_600_000);
    expect(await servicio.secretoEmifastValido(andina.aseguradoraId, nuevo, en(0))).toBe(true);
    expect(await servicio.secretoEmifastValido(andina.aseguradoraId, primero, en(23))).toBe(true);
    expect(await servicio.secretoEmifastValido(andina.aseguradoraId, primero, en(25))).toBe(false);
    expect(await servicio.secretoEmifastValido(andina.aseguradoraId, 'otro', en(0))).toBe(false);
    const rotaciones = await auditoria(emifast.id, 'integracion.rotar_secreto');
    expect(rotaciones).toHaveLength(2);
    expect(JSON.stringify(rotaciones)).not.toContain(primero);

    // Con client_id y client_secret, la prueba pasa y la integración se activa (HU-E01 #76).
    const lista = await sa().post(`/integraciones/emifast/probar${q}`).expect(200);
    expect((lista.body as { ok: boolean }).ok).toBe(true);
    await sa().patch(`/integraciones/emifast${q}`, { activa: true }).expect(200);
    await bd.integracion.update({
      where: { id: emifast.id },
      data: { activa: false, estado: 'desactivada' },
    });
  });

  it('CP-INT-11: una clave de correo rechazada no reemplaza a la anterior; una válida la reemplaza en el momento', async () => {
    const c = await fila('correo');
    const mala = await sa()
      .post('/integraciones/correo/rotar', { campo: 'api_key', valor: 'clave-invalida' })
      .expect(422);
    expect(errorDe(mala).mensaje).toBe(
      'El proveedor rechazó la clave nueva. Sigue en uso la anterior.',
    );
    expect(Buffer.from((await fila('correo')).secretos_cifrados)).toEqual(
      Buffer.from(c.secretos_cifrados),
    );
    await sa()
      .post('/integraciones/correo/rotar', { campo: 'api_key', valor: 're_prueba_123456789' })
      .expect(200);
    const registros = await auditoria(c.id, 'integracion.rotar_secreto');
    expect(registros.slice(-2).map((r) => (r.despues as { ok: boolean }).ok)).toEqual([
      false,
      true,
    ]);
    expect(JSON.stringify(registros)).not.toMatch(/re_prueba_123456789|clave-invalida/);
    // El correo sale con la clave nueva (RN-INT-02), que nunca queda en los archivos locales.
    expect(JSON.stringify(correo.enviados)).not.toContain('re_prueba_123456789');
  });
});

describe('RN-INT-03 y RN-INT-05 · CP-INT-02 y CP-INT-06: probar y activar el correo', () => {
  it('CP-INT-02: «Probar conexión» envía un correo de prueba y guarda resultado y hora', async () => {
    const antes = correo.enviados.length;
    reloj = new Date();
    const r = await sa().post('/integraciones/correo/probar').expect(200);
    expect(r.body).toMatchObject({ ok: true, estado: 'conectada' });
    expect(correo.enviados.length).toBe(antes + 1);
    expect(correo.enviados.at(-1)?.para).toEqual([superadmin.email]);
    const c = await fila('correo');
    expect(c.ultima_prueba_ok).toBe(true);
    expect(c.ultima_prueba_en?.toISOString()).toBe(reloj.toISOString());
  });

  it('CP-INT-06: sin DMARC responde 422 y sigue desactivada; con DMARC y la prueba correcta queda conectada', async () => {
    await sa().patch('/integraciones/correo', { activa: false }).expect(200);
    try {
      writeFileSync(archivoDns, JSON.stringify({ 'novitlearning.pe': { dmarc: false } }));
      const r = await sa().patch('/integraciones/correo', { activa: true }).expect(422);
      expect(errorDe(r).mensaje).toContain('DMARC');
      expect(await fila('correo')).toMatchObject({ activa: false, estado: 'desactivada' });

      writeFileSync(archivoDns, '{}');
      await sa().patch('/integraciones/correo', { activa: true }).expect(200);
      expect(await fila('correo')).toMatchObject({ activa: true, estado: 'conectada' });
    } finally {
      writeFileSync(archivoDns, '{}');
      const c = await fila('correo');
      if (!c.activa) await sa().patch('/integraciones/correo', { activa: true }).expect(200);
    }
  });

  it('RN-INT-04: con el correo desactivado no salen avisos por correo, pero sí los códigos que pide la persona', async () => {
    const t = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const enCola = await recordatorio(t.id);
    await sa().patch('/integraciones/correo', { activa: false }).expect(200);
    try {
      expect(
        await bd.envioMensaje.findUniqueOrThrow({ where: { id: enCola.envio_id ?? '' } }),
      ).toMatchObject({ estado: 'cancelado', error: 'La integración está desactivada.' });
      const aviso = await recordatorio(t.id);
      expect(aviso).toMatchObject({ envio_id: null, motivo: 'correo_desactivado' });
      expect(aviso.notificacion_id).toBeNull();
      const codigo = await notificaciones.enviar({
        plantilla: 'codigo_2fa',
        usuario_id: t.id,
        empresa_id: andina.empresaId,
        origen: 'solicitud',
        variables: { codigo: '123456', minutos: '5' },
      });
      expect(codigo.envio_id).not.toBeNull();
    } finally {
      await sa().patch('/integraciones/correo', { activa: true }).expect(200);
    }
  });
});

describe('RN-NOT-01, RN-NOT-04 y P-105 · CP-NOT-04, CP-NOT-09 y CP-INT-05: WhatsApp', () => {
  it('CP-NOT-04 y CP-NOT-09: sin plantilla aprobada sale por correo y queda en la actividad; aprobada, sale por WhatsApp', async () => {
    await conectarWhatsapp();
    const norma = await trabajadorConWhatsapp();
    await aprobarPlantilla('certificado_por_vencer', false);
    const primero = await recordatorio(norma.id);
    expect(primero).toMatchObject({ canal: 'correo', respaldo: 'plantilla_sin_aprobar' });
    const w = await fila('whatsapp');
    const actividad = await auditoria(w.id, 'integracion.plantilla_sin_aprobar');
    expect(actividad.at(-1)?.despues).toMatchObject({
      plantilla: 'certificado_por_vencer',
    });

    await aprobarPlantilla('certificado_por_vencer', true);
    const segundo = await recordatorio(norma.id);
    expect(segundo).toMatchObject({ canal: 'whatsapp' });
    await cola.entregarDe(segundo.envio_id ?? '');
    const envio = await bd.envioMensaje.findUniqueOrThrow({
      where: { id: segundo.envio_id ?? '' },
    });
    expect(envio).toMatchObject({ canal: 'whatsapp', estado: 'enviado' });
    expect(whatsapp.interno.enviados.at(-1)).toMatchObject({
      plantilla: 'novit_certificado_por_vencer',
      parametros: [
        'Norma',
        'Uso correcto de EPP',
        '26/12/2026',
        'https://escuela.prueba.pe/mis-cursos',
      ],
    });
  });

  it('HU-A10 (#74): el reporte programado por WhatsApp sale con su plantilla aprobada, sin el enlace a Reportes (T-28 #243: el archivo va como documento)', async () => {
    // Lo que hace ProgramadosService.enviarPorWhatsapp con cada destinatario que aceptó WhatsApp.
    await conectarWhatsapp();
    await aprobarPlantilla('reporte_programado', true);
    const admin = await trabajadorConWhatsapp();
    const r = await notificaciones.enviar({
      plantilla: 'reporte_programado',
      usuario_id: admin.id,
      empresa_id: andina.empresaId,
      origen: 'aviso',
      audiencia: 'administracion',
      variables: {
        empresa: 'Empresa Andina S.A.C.',
        periodo: 'noviembre 2026',
        enlace: 'https://escuela.prueba.pe/admin/reportes',
      },
    });
    expect(r).toMatchObject({ canal: 'whatsapp' });
    await cola.entregarDe(r.envio_id ?? '');
    expect(whatsapp.interno.enviados.at(-1)).toMatchObject({
      plantilla: 'novit_reporte_programado',
      parametros: ['Empresa Andina S.A.C.', 'noviembre 2026'],
    });
  });

  it('CP-NOT-09: si Meta rechaza, se reintenta 3 veces y queda fallido sin reenviarse por correo', async () => {
    await conectarWhatsapp();
    await aprobarPlantilla('certificado_por_vencer', true);
    const norma = await trabajadorConWhatsapp();
    const correosAntes = correo.enviados.length;
    whatsapp.fallo = new ErrorProveedorWhatsapp('Meta no está disponible (HTTP 503).', true);
    const r = await recordatorio(norma.id);
    const id = r.envio_id ?? '';
    for (let i = 0; i < 4; i++) await cola.entregarDe(id);
    const envio = await bd.envioMensaje.findUniqueOrThrow({ where: { id } });
    expect(envio).toMatchObject({ estado: 'fallido', intentos: 4 });
    expect(cola.pendientes).toHaveLength(0);
    expect(correo.enviados.length).toBe(correosAntes);
  });

  it('CP-INT-05: al desactivar WhatsApp los 5 mensajes en cola quedan cancelados y no sale ninguno nuevo', async () => {
    await conectarWhatsapp();
    await aprobarPlantilla('certificado_por_vencer', true);
    const norma = await trabajadorConWhatsapp();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await recordatorio(norma.id)).envio_id ?? '');
    await sa().patch('/integraciones/whatsapp', { activa: false }).expect(200);
    try {
      expect(await fila('whatsapp')).toMatchObject({ activa: false, estado: 'desactivada' });
      const envios = await bd.envioMensaje.findMany({ where: { id: { in: ids } } });
      expect(envios.every((e) => e.estado === 'cancelado' && e.canal === 'whatsapp')).toBe(true);
      const enviadosAntes = whatsapp.interno.enviados.length;
      for (const id of ids) await cola.entregarDe(id);
      const nuevo = await recordatorio(norma.id);
      expect(nuevo.canal).toBe('correo');
      expect(whatsapp.interno.enviados.length).toBe(enviadosAntes);
      // Desactivar dos veces no es una transición válida.
      const otra = await sa().patch('/integraciones/whatsapp', { activa: false }).expect(200);
      expect(otra.body).toMatchObject({ activa: false });
    } finally {
      await sa().patch('/integraciones/whatsapp', { activa: true }).expect(200);
    }
  });
});

describe('RN-INT-06 · CP-INT-07 y CP-NOT-06: webhook de WhatsApp', () => {
  const firmar = (cuerpo: string) =>
    `sha256=${createHmac('sha256', SECRETO_APP).update(cuerpo).digest('hex')}`;
  const aviso = (value: object) =>
    JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ value }] }] });
  const enviarAviso = (cuerpo: string, firma = firmar(cuerpo)) =>
    request(servidor)
      .post('/v1/webhooks/whatsapp')
      .set('content-type', 'application/json')
      .set('x-hub-signature-256', firma)
      .send(cuerpo);

  it('CP-INT-07: el estado pasa a entregado y luego a leído; un número sin verificar no queda conectado', async () => {
    await conectarWhatsapp();
    await aprobarPlantilla('certificado_por_vencer', true);
    const norma = await trabajadorConWhatsapp();
    const r = await recordatorio(norma.id);
    await cola.entregarDe(r.envio_id ?? '');
    const { proveedor_id } = await bd.envioMensaje.findUniqueOrThrow({
      where: { id: r.envio_id ?? '' },
    });
    const estado = (s: string) => aviso({ statuses: [{ id: proveedor_id, status: s }] });

    await enviarAviso(estado('delivered'), 'sha256=00').expect(401);
    await enviarAviso(estado('delivered')).expect(200);
    expect(
      await bd.envioMensaje.findUniqueOrThrow({ where: { id: r.envio_id ?? '' } }),
    ).toMatchObject({
      estado: 'entregado',
    });
    await enviarAviso(estado('read')).expect(200);
    await enviarAviso(estado('delivered')).expect(200); // atrasado: no retrocede
    expect(
      await bd.envioMensaje.findUniqueOrThrow({ where: { id: r.envio_id ?? '' } }),
    ).toMatchObject({
      estado: 'leido',
    });
    const lista = await sa().get('/integraciones').expect(200);
    const wa = (lista.body as { tipo: string; actividad: { mensaje: string }[] }[]).find(
      (i) => i.tipo === 'whatsapp',
    );
    expect(wa?.actividad.some((a) => a.mensaje.startsWith('Leído: certificado_por_vencer'))).toBe(
      true,
    );

    // Número sin verificar en Meta (el simulador lo marca con un id que empieza en 0).
    await sa().patch('/integraciones/whatsapp', { activa: false }).expect(200);
    try {
      await sa()
        .patch('/integraciones/whatsapp', { config: { numero_id: '0123456789' } })
        .expect(200);
      const sinVerificar = await sa()
        .patch('/integraciones/whatsapp', { activa: true })
        .expect(422);
      expect(errorDe(sinVerificar).mensaje).toBe('El número no está verificado en Meta.');
      expect(await fila('whatsapp')).toMatchObject({ activa: false, estado: 'desactivada' });
    } finally {
      await sa()
        .patch('/integraciones/whatsapp', { config: { numero_id: '1234567890' } })
        .expect(200);
      await sa().patch('/integraciones/whatsapp', { activa: true }).expect(200);
    }
  });

  it('GET verifica la suscripción con el token de verificación', async () => {
    await conectarWhatsapp();
    reloj = new Date();
    const codigo = codigoTotp(totpSuperadmin, Math.floor(Date.now() / 30_000));
    const token = (
      await sa()
        .post('/integraciones/whatsapp/revelar', { campo: 'token_verificacion', codigo })
        .expect(200)
    ).body as { valor: string };
    const r = await request(servidor)
      .get('/v1/webhooks/whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': token.valor, 'hub.challenge': '4815' })
      .expect(200);
    expect(r.text).toBe('4815');
    await request(servidor)
      .get('/v1/webhooks/whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'otro', 'hub.challenge': '4815' })
      .expect(403);
  });

  it('CP-NOT-06: la respuesta «BAJA» retira el consentimiento y la notificación siguiente no sale por WhatsApp', async () => {
    await conectarWhatsapp();
    await aprobarPlantilla('certificado_por_vencer', true);
    const norma = await trabajadorConWhatsapp();
    const { celular } = await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } });
    const cuerpo = aviso({
      messages: [{ from: `51${celular ?? ''}`, type: 'text', text: { body: ' baja ' } }],
    });
    await enviarAviso(cuerpo).expect(200);
    await enviarAviso(cuerpo).expect(200); // repetido: no cambia nada
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } });
    expect(u).toMatchObject({
      acepta_whatsapp: false,
      fecha_aceptacion_whatsapp: null,
      whatsapp_registrado_por: norma.id,
    });
    const r = await recordatorio(norma.id);
    expect(r.canal).toBe('correo');
    expect(
      await bd.registroAuditoria.count({
        where: { entidad_id: norma.id, accion: 'usuario.consentimiento_whatsapp' },
      }),
    ).toBe(1);
  });
});

describe('RN-NOT-05 · CP-NOT-05: consentimiento desde el perfil', () => {
  it('CP-NOT-05: al aceptar la primera sale por WhatsApp; al retirarlo, la segunda sale por correo', async () => {
    await conectarWhatsapp();
    await aprobarPlantilla('certificado_por_vencer', true);
    const t = await trabajadorConWhatsapp(false);
    const p = como(t.id);
    const inicial = await p.get('/me/preferencias').expect(200);
    expect(inicial.body).toMatchObject({ acepta_whatsapp: false, fecha_aceptacion_whatsapp: null });

    const acepta = await p.patch('/me/preferencias', { acepta_whatsapp: true }).expect(200);
    expect(acepta.body).toMatchObject({ acepta_whatsapp: true });
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: t.id } });
    expect(u.fecha_aceptacion_whatsapp).not.toBeNull();
    expect(u.whatsapp_registrado_por).toBe(t.id);
    expect((await recordatorio(t.id)).canal).toBe('whatsapp');

    await p.patch('/me/preferencias', { acepta_whatsapp: false }).expect(200);
    expect(await bd.usuario.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({
      acepta_whatsapp: false,
      fecha_aceptacion_whatsapp: null,
    });
    expect((await recordatorio(t.id)).canal).toBe('correo');
    expect(
      await bd.registroAuditoria.count({
        where: { entidad_id: t.id, accion: 'usuario.consentimiento_whatsapp' },
      }),
    ).toBe(2);
  });

  it('RN-NOT-05: sin celular no se acepta WhatsApp (422); el superadmin no tiene preferencias (403)', async () => {
    const t = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const r = await como(t.id).patch('/me/preferencias', { acepta_whatsapp: true }).expect(422);
    expect(errorDe(r).codigo).toBe('VALIDACION');
    await como(t.id).patch('/me/preferencias', { acepta_whatsapp: 'si' }).expect(422);
    await sa().get('/me/preferencias').expect(403);
  });

  it('T-29 (#244, B13 de #95): las preferencias usan la RLS del alcance de la persona y no tocan a otra empresa', async () => {
    const servicio = app.get(PreferenciasService);
    const t = await trabajadorConWhatsapp(false);
    const otra = await crearEmpresa(bd, 'Constructora Rímac S.A.C.');
    const vecino = await crearCuenta(bd, { empresaId: otra.empresaId, rol: 'trabajador' });
    await bd.usuario.update({
      where: { id: vecino.id },
      data: { celular: '987654321', acepta_whatsapp: false },
    });
    const consentimientos = (id: string) =>
      bd.registroAuditoria.count({
        where: { entidad_id: id, accion: 'usuario.consentimiento_whatsapp' },
      });

    // Por HTTP, cada persona cambia solo lo suyo: el trabajador de la otra empresa no cambia.
    await como(t.id).patch('/me/preferencias', { acepta_whatsapp: true }).expect(200);
    expect(await bd.usuario.findUniqueOrThrow({ where: { id: vecino.id } })).toMatchObject({
      acepta_whatsapp: false,
      fecha_aceptacion_whatsapp: null,
    });
    expect(await consentimientos(vecino.id)).toBe(0);

    // Con el contexto de otra empresa la base rechaza el cambio (antes, con conSistema, pasaba):
    // la auditoría de su empresa queda fuera del alcance y la transacción se deshace entera.
    const ajeno: AlcanceSolicitud = {
      alcance: 'propio',
      usuario_id: t.id,
      empresa_id: otra.empresaId,
      aseguradora_id: null,
      sedes: [],
    };
    await expect(servicio.cambiar(ajeno, { acepta_whatsapp: false }, undefined)).rejects.toThrow();
    expect(await bd.usuario.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({
      acepta_whatsapp: true,
    });
    expect(await consentimientos(t.id)).toBe(1);
  });
});
