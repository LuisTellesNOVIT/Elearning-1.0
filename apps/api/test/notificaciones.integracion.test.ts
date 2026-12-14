import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../src/infraestructura/archivos/almacen-archivos.js';
import { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import {
  type OpcionesEncolado,
  type Procesador,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import {
  ErrorProveedorCorreo,
  type MensajeCorreo,
  SERVICIO_CORREO,
  type ServicioCorreo,
} from '../src/infraestructura/correo/servicio-correo.js';
import { firmarAviso } from '../src/notificaciones/firma-webhook.js';
import {
  type CargaEnvio,
  Notificaciones,
  RELOJ_NOTIFICACIONES,
  type SolicitudEnvio,
  TEMA_ENVIO,
} from '../src/notificaciones/notificaciones.service.js';
import { REMITENTE_ADMINISTRACION } from '../src/notificaciones/reglas-envio.js';
import {
  clienteDuenio,
  type CuentaPrueba,
  crearCuenta,
  crearEmpresa,
  URL_PRUEBAS,
} from './datos-acceso.js';
import {
  candadoIntegraciones,
  CABECERA_USUARIO_PRUEBA,
  configuracionDePrueba,
  directorioTemporal,
  tokenDesdeBase,
} from './utilidades.js';

// T-24 (#193) contra PostgreSQL real, con la API conectada como novit_api (#142): servicio de
// notificaciones por correo (RN-NOT-01 sin WhatsApp, RN-NOT-02, RN-NOT-03, RN-NOT-06, RN-ORG-03),
// campana (07 §12) y webhook de rebotes (P-106 #204). Casos CP-NOT-01, CP-NOT-02, CP-NOT-03,
// CP-INT-10 y la parte de los envíos de CP-ORG-03. La cola es manual: la prueba decide cuándo se
// entrega cada trabajo y ve el retraso con que se encoló (#94, B3: sin schedules).

type Servidor = Parameters<typeof request>[0];

interface Trabajo {
  tema: string;
  carga: unknown;
  opciones: OpcionesEncolado;
  entregas: number;
}

/** Cola que no entrega sola: guarda cada trabajo y la prueba lo entrega con `entregar`. */
class ColaManual implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = true;
  readonly procesadores = new Map<string, Procesador<unknown>>();
  pendientes: Trabajo[] = [];
  falla = false;

  encolar(tema: string, carga: unknown, opciones: OpcionesEncolado = {}) {
    if (this.falla) return Promise.reject(new Error('cola no disponible'));
    this.pendientes.push({ tema, carga: structuredClone(carga), opciones, entregas: 0 });
    return Promise.resolve({ id: randomUUID() });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }

  /** Trabajos de envío pendientes de un envio_mensaje. */
  delEnvio(envioId: string): Trabajo[] {
    return this.pendientes.filter(
      (t) => t.tema === TEMA_ENVIO && (t.carga as CargaEnvio).envio_id === envioId,
    );
  }

  /** Entrega (y quita) el trabajo como lo haría la cola; `repetir` lo entrega otra vez. */
  async entregar(trabajo: Trabajo, intentoCola = 1): Promise<void> {
    this.pendientes = this.pendientes.filter((t) => t !== trabajo);
    trabajo.entregas += 1;
    const procesador = this.procesadores.get(trabajo.tema);
    if (!procesador) throw new Error(`Sin procesador para ${trabajo.tema}`);
    await procesador(trabajo.carga, { id: 'manual', tema: trabajo.tema, intento: intentoCola });
  }

  /** Entrega todos los trabajos de envío del momento, sin mirar su retraso. */
  async entregarEnvios(): Promise<void> {
    for (const t of this.pendientes.filter((p) => p.tema === TEMA_ENVIO)) await this.entregar(t);
  }
}

/** Correo local que puede fallar como el proveedor (RN-NOT-03). */
class CorreoControlado implements ServicioCorreo {
  fallo: ErrorProveedorCorreo | null = null;
  readonly intentos: MensajeCorreo[] = [];

  constructor(private readonly interno: CorreoLocal) {}

  enviar(mensaje: MensajeCorreo): Promise<{ id: string }> {
    this.intentos.push(mensaje);
    if (this.fallo) return Promise.reject(this.fallo);
    return this.interno.enviar(mensaje);
  }

  get enviados() {
    return this.interno.enviados;
  }

  para(email: string) {
    return this.interno.enviados.filter((m) => m.para.includes(email));
  }
}

const SECRETO_WEBHOOK = `whsec_${Buffer.from('secreto-del-webhook-de-pruebas-t24').toString('base64')}`;

/** Instante a partir de la hora de Lima (UTC−5). */
const lima = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-05:00`);

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let cola: ColaManual;
let correo: CorreoControlado;
let notificaciones: Notificaciones;
let reloj = lima('2026-12-14', '10:00');

let andina: Awaited<ReturnType<typeof crearEmpresa>>;
let arequipa: Awaited<ReturnType<typeof crearEmpresa>>;
let rosa: CuentaPrueba;
let jose: CuentaPrueba;
let adminAndina: CuentaPrueba;

// HU-S04 (#75): estas pruebas cuentan con el correo activo y el token de 5 minutos y 6 dígitos.
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();
beforeAll(async () => {
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
}, 900_000);
afterAll(async () => {
  await soltarIntegraciones();
});

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  bd = clienteDuenio();
  andina = await crearEmpresa(bd, 'Empresa Andina S.A.C.');
  arequipa = await crearEmpresa(bd, 'Constructora Arequipa S.A.');
  rosa = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
  jose = await crearCuenta(bd, { empresaId: arequipa.empresaId, rol: 'trabajador' });
  adminAndina = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });

  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    CORREO_WEBHOOK_SECRETO: SECRETO_WEBHOOK,
  });
  cola = new ColaManual();
  correo = new CorreoControlado(new CorreoLocal(directorioTemporal('correos-t24')));
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(SERVICIO_COLAS)
    .useValue(cola)
    .overrideProvider(SERVICIO_CORREO)
    .useValue(correo)
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue({ ahora: () => reloj })
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
  notificaciones = app.get(Notificaciones);
}, 120_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
});

beforeEach(() => {
  reloj = lima('2026-12-14', '10:00');
  correo.fallo = null;
  cola.falla = false;
  cola.pendientes = [];
});

const recordatorio = (usuarioId: string, empresaId: string, extra: Partial<SolicitudEnvio> = {}) =>
  notificaciones.enviar({
    plantilla: 'certificado_por_vencer',
    usuario_id: usuarioId,
    empresa_id: empresaId,
    origen: 'aviso',
    variables: {
      nombre: 'Rosa',
      curso: 'Uso correcto de EPP',
      vence_en: '26/12/2026',
      enlace: 'https://escuela.prueba.pe/mis-cursos',
    },
    ...extra,
  });

const envio = (id: string) => bd.envioMensaje.findUniqueOrThrow({ where: { id } });

async function entregarDe(envioId: string): Promise<void> {
  for (const t of cola.delEnvio(envioId)) await cola.entregar(t);
}

const como = (usuarioId: string) => ({
  get: (ruta: string) =>
    request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId),
  patch: (ruta: string, cuerpo: object = {}) =>
    request(servidor).patch(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
});

describe('RN-NOT-02 · CP-NOT-01: qué mensajes salen de noche', () => {
  it('CP-NOT-01: el recordatorio de las 20:59 sale', async () => {
    reloj = lima('2026-12-14', '20:59');
    const r = await recordatorio(rosa.id, andina.empresaId);
    const [trabajo] = cola.delEnvio(r.envio_id ?? '');
    expect(trabajo?.opciones.retrasoSegundos).toBeUndefined();
    await entregarDe(r.envio_id ?? '');
    expect(await envio(r.envio_id ?? '')).toMatchObject({ estado: 'enviado', intentos: 1 });
  });

  it('CP-NOT-01: los de las 21:00, 22:30 y 06:59 no salen de noche y salen a las 07:00', async () => {
    const casos: [string, string, number][] = [
      ['2026-12-14', '21:00', 10 * 3600],
      ['2026-12-14', '22:30', 8.5 * 3600],
      ['2026-12-15', '06:59', 60],
    ];
    for (const [fecha, hora, espera] of casos) {
      reloj = lima(fecha, hora);
      const r = await recordatorio(rosa.id, andina.empresaId);
      const id = r.envio_id ?? '';
      const [trabajo] = cola.delEnvio(id);
      // Espera con el retraso de la cola hasta las 07:00 de Lima (#94, B3: sin schedules).
      expect(trabajo?.opciones.retrasoSegundos, hora).toBe(espera);

      // Si la cola lo entregara antes de hora, vuelve a esperar sin gastar un intento.
      const antes = correo.intentos.length;
      if (trabajo) await cola.entregar(trabajo);
      expect(correo.intentos.length).toBe(antes);
      expect(await envio(id)).toMatchObject({ estado: 'en_cola', intentos: 0 });
      const [otraVez] = cola.delEnvio(id);
      expect(otraVez?.opciones.retrasoSegundos).toBe(espera);

      reloj = lima(fecha === '2026-12-14' ? '2026-12-15' : fecha, '07:00');
      await entregarDe(id);
      expect(await envio(id)).toMatchObject({ estado: 'enviado', intentos: 1 });
    }
  });

  it('CP-NOT-01: a las 22:30 salen el 2FA, la recuperación de contraseña y la invitación', async () => {
    reloj = lima('2026-12-14', '22:30');
    const pedidos: SolicitudEnvio[] = [
      {
        plantilla: 'codigo_2fa',
        usuario_id: adminAndina.id,
        empresa_id: andina.empresaId,
        origen: 'solicitud',
        variables: { codigo: '123456', minutos: '5' },
      },
      {
        plantilla: 'recuperacion_password',
        usuario_id: rosa.id,
        empresa_id: andina.empresaId,
        origen: 'solicitud',
        variables: { indicacion: 'Usa este enlace:', enlace: 'https://e.pe/restablecer?token=x' },
      },
      {
        plantilla: 'invitacion',
        usuario_id: rosa.id,
        empresa_id: andina.empresaId,
        origen: 'solicitud',
        variables: { nombre: 'Rosa', dias: '7', vence_en: '21 de diciembre de 2026', enlace: 'x' },
      },
    ];
    for (const pedido of pedidos) {
      const r = await notificaciones.enviar(pedido);
      const [trabajo] = cola.delEnvio(r.envio_id ?? '');
      expect(trabajo?.opciones.retrasoSegundos, pedido.plantilla).toBeUndefined();
      await entregarDe(r.envio_id ?? '');
      expect(await envio(r.envio_id ?? '')).toMatchObject({ estado: 'enviado' });
    }
  });

  it('CP-NOT-01: un aviso no puede pasar por código o enlace pedido para salir de noche', async () => {
    await expect(recordatorio(rosa.id, andina.empresaId, { origen: 'solicitud' })).rejects.toThrow(
      /no sale de noche/,
    );
  });

  it('CP-NOT-01: la recuperación pedida por la API a las 22:30 sale de inmediato', async () => {
    reloj = lima('2026-12-14', '22:30');
    const cuenta = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    await request(servidor).post('/v1/auth/recuperar').send({ correo: cuenta.email }).expect(202);
    const [trabajo] = cola.pendientes.filter((t) => t.tema === TEMA_ENVIO);
    expect(trabajo?.opciones.retrasoSegundos).toBeUndefined();
    await cola.entregarEnvios();
    const [enviado] = correo.para(cuenta.email ?? '');
    expect(enviado?.asunto).toBe('Restablece tu contraseña · Escuela de Prevención');
    // Mismo texto de la etapa 0 (#143): solo cambia que ahora pasa por el servicio.
    expect(enviado?.texto).toMatch(
      /^Recibimos un pedido para restablecer tu contraseña\.\n\nUsa este enlace para crear una contraseña nueva:\n\nhttp:\/\/localhost:3000\/restablecer\?token=\S+\n\nEl enlace vence en 1 hora/,
    );
  });
});

describe('RN-NOT-03 · CP-NOT-02: reintentos ante fallo del proveedor', () => {
  it('CP-NOT-02: reintenta al minuto, a los 5 y a los 30; no hay un cuarto reintento y queda fallido con el error', async () => {
    correo.fallo = new ErrorProveedorCorreo(
      'El proveedor de correo rechazó el envío (HTTP 503).',
      true,
    );
    const r = await recordatorio(rosa.id, andina.empresaId);
    const id = r.envio_id ?? '';
    const intentosAntes = correo.intentos.length;
    const esperas: (number | undefined)[] = [];
    await entregarDe(id);
    for (let i = 0; i < 3; i++) {
      const [reintento] = cola.delEnvio(id);
      esperas.push(reintento?.opciones.retrasoSegundos);
      expect(await envio(id)).toMatchObject({
        estado: 'en_cola',
        intentos: i + 1,
        error: 'El proveedor de correo rechazó el envío (HTTP 503).',
      });
      await entregarDe(id);
    }
    expect(esperas).toEqual([60, 300, 1800]);
    // Sin un cuarto reintento.
    expect(cola.delEnvio(id)).toHaveLength(0);
    expect(await envio(id)).toMatchObject({
      estado: 'fallido',
      intentos: 4,
      error: 'El proveedor de correo rechazó el envío (HTTP 503).',
    });
    expect(correo.intentos.length - intentosAntes).toBe(4);
  });

  it('CP-NOT-02: si el reintento sale bien, el envío queda enviado y sin error', async () => {
    correo.fallo = new ErrorProveedorCorreo(
      'No se pudo conectar con el proveedor de correo.',
      true,
    );
    const r = await recordatorio(rosa.id, andina.empresaId);
    const id = r.envio_id ?? '';
    await entregarDe(id);
    correo.fallo = null;
    await entregarDe(id);
    expect(await envio(id)).toMatchObject({ estado: 'enviado', intentos: 2, error: null });
  });

  it('RN-NOT-03: un rechazo que no se arregla reintentando (HTTP 422) queda fallido sin reintentos', async () => {
    correo.fallo = new ErrorProveedorCorreo(
      'El proveedor de correo rechazó el envío (HTTP 422).',
      false,
    );
    const r = await recordatorio(rosa.id, andina.empresaId);
    await entregarDe(r.envio_id ?? '');
    expect(cola.delEnvio(r.envio_id ?? '')).toHaveLength(0);
    expect(await envio(r.envio_id ?? '')).toMatchObject({ estado: 'fallido', intentos: 1 });
  });

  it('T-24: un envío nunca sale dos veces aunque la cola lo entregue dos veces', async () => {
    const r = await recordatorio(rosa.id, andina.empresaId);
    const id = r.envio_id ?? '';
    const [trabajo] = cola.delEnvio(id);
    if (!trabajo) throw new Error('No se encoló el envío.');
    const antes = correo.intentos.length;
    // Dos entregas a la vez y una tercera después.
    await Promise.all([cola.entregar(trabajo), cola.entregar({ ...trabajo })]);
    await cola.entregar({ ...trabajo });
    expect(correo.intentos.length - antes).toBe(1);
    expect(await envio(id)).toMatchObject({ estado: 'enviado', intentos: 1 });
  });

  it('T-24: si el proceso se cae tras tomar el envío, la reentrega lo envía con la misma clave del proveedor', async () => {
    const r = await recordatorio(rosa.id, andina.empresaId);
    const id = r.envio_id ?? '';
    const [trabajo] = cola.delEnvio(id);
    if (!trabajo) throw new Error('No se encoló el envío.');
    // La primera entrega tomó el envío (intentos = 1) y el proceso se cayó antes de enviarlo.
    await bd.envioMensaje.update({ where: { id }, data: { intentos: 1 } });
    await cola.entregar({ ...trabajo }, 2);
    expect(await envio(id)).toMatchObject({ estado: 'enviado', intentos: 1 });
    expect(correo.intentos.at(-1)?.claveIdempotencia).toBe(`envio-${id}-1`);
  });
});

describe('RN-NOT-06 · CP-INT-10: remitente según quién recibe', () => {
  it('CP-INT-10: el recordatorio del trabajador sale de no-responder@ del portal y el aviso del admin de notificaciones@', async () => {
    const aseguradora = await bd.aseguradora.findUniqueOrThrow({
      where: { id: andina.aseguradoraId },
    });
    const deRosa = await recordatorio(rosa.id, andina.empresaId);
    const deAdmin = await notificaciones.enviar({
      plantilla: 'certificados_por_vencer_resumen',
      usuario_id: adminAndina.id,
      empresa_id: andina.empresaId,
      origen: 'aviso',
      variables: {
        nombre: 'Lucía',
        empresa: 'Empresa Andina S.A.C.',
        cantidad: '14',
        dias: '30',
        enlace: 'https://escuela.prueba.pe/admin/calificaciones',
      },
    });
    await entregarDe(deRosa.envio_id ?? '');
    await entregarDe(deAdmin.envio_id ?? '');
    expect(correo.para(rosa.email ?? '').at(-1)?.de).toBe(
      `Escuela de Prevención <no-responder@${aseguradora.dominio}>`,
    );
    expect(correo.para(adminAndina.email ?? '').at(-1)?.de).toBe(REMITENTE_ADMINISTRACION);
    expect(REMITENTE_ADMINISTRACION).toBe('NOVIT Learning <notificaciones@novitlearning.pe>');
  });

  it('CP-INT-10: un aviso interno (sin empresa ni usuario) sale de notificaciones@', async () => {
    const r = await notificaciones.enviar({
      plantilla: 'reporte_programado',
      destino: 'Equipo.NOVIT@novit.test',
      empresa_id: null,
      origen: 'aviso',
      variables: {
        empresa: 'Empresa Andina S.A.C.',
        periodo: 'Diciembre 2026',
        enlace: 'https://e.pe',
      },
    });
    await entregarDe(r.envio_id ?? '');
    expect(await envio(r.envio_id ?? '')).toMatchObject({
      estado: 'enviado',
      empresa_id: null,
      usuario_id: null,
      destino: 'equipo.novit@novit.test',
    });
    expect(correo.para('equipo.novit@novit.test').at(-1)?.de).toBe(REMITENTE_ADMINISTRACION);
  });
});

describe('RN-ORG-03 · CP-ORG-03: no sale ningún mensaje a una empresa suspendida', () => {
  it('CP-ORG-03: con la empresa suspendida no se crea envío ni notificación', async () => {
    const e = await crearEmpresa(bd, 'Constructora Suspendida S.A.');
    const ana = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    await bd.empresa.update({ where: { id: e.empresaId }, data: { estado: 'suspendida' } });
    const r = await recordatorio(ana.id, e.empresaId, {
      campana: { tipo: 'vencimiento', titulo: 'Tu certificado vence pronto.' },
    });
    expect(r).toEqual({ envio_id: null, notificacion_id: null, motivo: 'empresa_suspendida' });
    expect(await bd.envioMensaje.count({ where: { empresa_id: e.empresaId } })).toBe(0);
    expect(await bd.notificacion.count({ where: { usuario_id: ana.id } })).toBe(0);
    expect(cola.pendientes).toHaveLength(0);
  });

  it('CP-ORG-03: un envío en cola de una empresa que se suspende queda cancelado y no sale', async () => {
    const e = await crearEmpresa(bd, 'Constructora Que Se Suspende S.A.');
    const ana = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const r = await recordatorio(ana.id, e.empresaId);
    await bd.empresa.update({ where: { id: e.empresaId }, data: { estado: 'suspendida' } });
    await entregarDe(r.envio_id ?? '');
    expect(await envio(r.envio_id ?? '')).toMatchObject({
      estado: 'cancelado',
      error: 'La empresa está suspendida.',
    });
    expect(correo.para(ana.email ?? '')).toHaveLength(0);
    // Al reactivarla no se reintenta (P-126 #227, punto 4).
    await bd.empresa.update({ where: { id: e.empresaId }, data: { estado: 'activa' } });
    expect(cola.delEnvio(r.envio_id ?? '')).toHaveLength(0);
  });
});

describe('RN-NOT-01 (sin WhatsApp): correo si es válido; si no, solo la campana', () => {
  it('sin correo, solo crea la notificación en la app', async () => {
    const sinCorreo = await crearCuenta(bd, {
      empresaId: andina.empresaId,
      rol: 'trabajador',
      email: null,
    });
    const r = await recordatorio(sinCorreo.id, andina.empresaId, {
      campana: { tipo: 'vencimiento', titulo: 'Tu certificado vence el 26/12/2026.' },
    });
    expect(r.envio_id).toBeNull();
    expect(r.motivo).toBe('sin_correo');
    expect(
      await bd.notificacion.findUniqueOrThrow({ where: { id: r.notificacion_id ?? '' } }),
    ).toMatchObject({ usuario_id: sinCorreo.id, tipo: 'vencimiento', leida_en: null });
  });

  it('aislamiento: el destinatario tiene que ser de la empresa del envío', async () => {
    await expect(recordatorio(jose.id, andina.empresaId)).rejects.toThrow(
      /no pertenece a la empresa del envío/,
    );
    expect(await bd.envioMensaje.count({ where: { usuario_id: jose.id } })).toBe(0);
  });

  it('una plantilla inexistente, inactiva o con variables faltantes no crea nada', async () => {
    await expect(
      notificaciones.enviar({
        plantilla: 'no_existe',
        usuario_id: rosa.id,
        empresa_id: andina.empresaId,
        origen: 'aviso',
        variables: {},
      }),
    ).rejects.toThrow(/No hay una plantilla de correo activa/);
    await expect(
      notificaciones.enviar({
        // P-113 (#212): las variantes de WhatsApp ya no tienen clave propia.
        plantilla: 'certificado_por_vencer_whatsapp',
        usuario_id: rosa.id,
        empresa_id: andina.empresaId,
        origen: 'aviso',
        variables: {},
      }),
    ).rejects.toThrow(/No hay una plantilla de correo activa/);
    await expect(
      recordatorio(rosa.id, andina.empresaId, { variables: { nombre: 'Rosa' } }),
    ).rejects.toThrow(/Faltan variables .*curso, vence_en, enlace/);
  });

  it('#149: si no se puede encolar, borra el envío y la notificación y lanza', async () => {
    const antes = await bd.envioMensaje.count({ where: { usuario_id: rosa.id } });
    const notifAntes = await bd.notificacion.count({ where: { usuario_id: rosa.id } });
    cola.falla = true;
    await expect(
      recordatorio(rosa.id, andina.empresaId, {
        campana: { tipo: 'vencimiento', titulo: 'No debería quedar.' },
      }),
    ).rejects.toThrow(/cola no disponible/);
    expect(await bd.envioMensaje.count({ where: { usuario_id: rosa.id } })).toBe(antes);
    expect(await bd.notificacion.count({ where: { usuario_id: rosa.id } })).toBe(notifAntes);
  });

  it('adjunta un archivo del almacenamiento privado', async () => {
    const almacen = app.get<AlmacenArchivos>(ALMACEN_ARCHIVOS);
    const clave = `pruebas/t24/${randomUUID()}.pdf`;
    await almacen.guardar(clave, Buffer.from('%PDF-1.7 certificado'), 'application/pdf');
    const r = await notificaciones.enviar({
      plantilla: 'certificado_reenvio',
      usuario_id: rosa.id,
      empresa_id: andina.empresaId,
      origen: 'aviso',
      variables: {
        nombre: 'Rosa',
        curso: 'Uso correcto de EPP',
        codigo: 'FS-EPP-2026-ABCD1234',
        vence_en: '26/12/2027',
        enlace: 'https://escuela.prueba.pe/verificar/FS-EPP-2026-ABCD1234',
      },
      adjuntos: [
        { nombre: 'certificado.pdf', clave_archivo: clave, tipo_contenido: 'application/pdf' },
      ],
    });
    await entregarDe(r.envio_id ?? '');
    const [adjunto] = correo.para(rosa.email ?? '').at(-1)?.adjuntos ?? [];
    expect(adjunto?.nombre).toBe('certificado.pdf');
    expect(Buffer.from(adjunto?.contenido ?? []).toString()).toBe('%PDF-1.7 certificado');
  });
});

describe('RN-NOT-03 · CP-NOT-03: rebote permanente del correo (webhook, P-106 #204)', () => {
  const avisar = (evento: object, firma?: { id?: string; sello?: string; firma?: string }) => {
    const cuerpo = JSON.stringify(evento);
    const id = firma?.id ?? `msg_${randomUUID()}`;
    const sello = firma?.sello ?? String(Math.floor(reloj.getTime() / 1000));
    return request(servidor)
      .post('/v1/webhooks/correo')
      .set('Content-Type', 'application/json')
      .set('svix-id', id)
      .set('svix-timestamp', sello)
      .set('svix-signature', firma?.firma ?? firmarAviso(SECRETO_WEBHOOK, id, sello, cuerpo))
      .send(cuerpo);
  };

  async function enviadoA(cuenta: CuentaPrueba): Promise<{ id: string; proveedor: string }> {
    const r = await recordatorio(cuenta.id, andina.empresaId);
    await entregarDe(r.envio_id ?? '');
    const fila = await envio(r.envio_id ?? '');
    expect(fila.estado).toBe('enviado');
    return { id: fila.id, proveedor: fila.proveedor_id ?? '' };
  }

  it('CP-NOT-03: el envío queda rebotado y el correo del usuario, marcado como no válido', async () => {
    const cuenta = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const { id, proveedor } = await enviadoA(cuenta);
    const evento = {
      type: 'email.bounced',
      created_at: reloj.toISOString(),
      data: { email_id: proveedor, to: [cuenta.email], bounce: { type: 'Permanent' } },
    };
    await avisar(evento).expect(204);
    expect(await envio(id)).toMatchObject({ estado: 'rebotado' });
    const marcado = await bd.usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect(marcado.correo_invalido_en).toEqual(reloj);

    // Un aviso repetido no cambia nada.
    const despues = new Date(reloj.getTime() + 60_000);
    reloj = despues;
    await avisar(evento).expect(204);
    const otraVez = await bd.usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect(otraVez.correo_invalido_en).toEqual(marcado.correo_invalido_en);

    // P-104 (#202): mientras esté marcado no se le envían correos; la campana sí.
    const r = await recordatorio(cuenta.id, andina.empresaId, {
      campana: { tipo: 'vencimiento', titulo: 'Tu certificado vence pronto.' },
    });
    expect(r).toMatchObject({ envio_id: null, motivo: 'correo_invalido' });
    expect(r.notificacion_id).not.toBeNull();
  });

  it('P-104 (#202): al cambiar el correo deja de estar marcado', async () => {
    const cuenta = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    await bd.usuario.update({ where: { id: cuenta.id }, data: { correo_invalido_en: reloj } });
    const r = await como(adminAndina.id).patch(`/usuarios/${cuenta.id}`, {
      email: `nuevo.${randomUUID().slice(0, 8)}@andina.pe`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const fila = await bd.usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect(fila.correo_invalido_en).toBeNull();
  });

  it('CP-NOT-03: un rebote que llega con el envío en cola lo cancela sin enviarlo', async () => {
    const cuenta = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const r = await recordatorio(cuenta.id, andina.empresaId);
    await bd.usuario.update({ where: { id: cuenta.id }, data: { correo_invalido_en: reloj } });
    await entregarDe(r.envio_id ?? '');
    expect(await envio(r.envio_id ?? '')).toMatchObject({ estado: 'cancelado' });
    expect(correo.para(cuenta.email ?? '')).toHaveLength(0);
  });

  it('un rebote temporal no marca el correo; la entrega deja el envío entregado', async () => {
    const cuenta = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const { id, proveedor } = await enviadoA(cuenta);
    await avisar({
      type: 'email.bounced',
      data: { email_id: proveedor, bounce: { type: 'Transient' } },
    }).expect(204);
    expect(await envio(id)).toMatchObject({ estado: 'enviado' });
    await avisar({ type: 'email.delivered', data: { email_id: proveedor } }).expect(204);
    expect(await envio(id)).toMatchObject({ estado: 'entregado' });
    const fila = await bd.usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect(fila.correo_invalido_en).toBeNull();
  });

  it('una firma inválida o vencida responde 401 y no cambia nada', async () => {
    const cuenta = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const { id, proveedor } = await enviadoA(cuenta);
    const evento = { type: 'email.bounced', data: { email_id: proveedor } };
    const r = await avisar(evento, { firma: 'v1,Zmlyb2Fhc2Rhc2Q=' }).expect(401);
    expect(r.body.error).toMatchObject({
      codigo: 'NO_AUTENTICADO',
      mensaje: 'La firma del aviso no es válida.',
    });
    const viejo = String(Math.floor(reloj.getTime() / 1000) - 600);
    await avisar(evento, { sello: viejo }).expect(401);
    await request(servidor).post('/v1/webhooks/correo').send(evento).expect(401);
    expect(await envio(id)).toMatchObject({ estado: 'enviado' });
    const fila = await bd.usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect(fila.correo_invalido_en).toBeNull();
  });
});

describe('Campana: GET /me/notificaciones y PATCH /me/notificaciones/{id}/leida (07 §12)', () => {
  const avisar = (usuarioId: string, titulo: string) =>
    bd.notificacion.create({
      data: { usuario_id: usuarioId, tipo: 'vencimiento', titulo, enlace: '/mis-cursos' },
    });

  it('los 5 roles ven solo las suyas, de la más nueva a la más antigua, con el total de no leídas', async () => {
    const supervisor = await crearCuenta(bd, {
      empresaId: andina.empresaId,
      rol: 'supervisor',
      sedeId: andina.sedeId,
    });
    const adminAseg = await crearCuenta(bd, {
      empresaId: null,
      aseguradoraId: andina.aseguradoraId,
      rol: 'admin_aseguradora',
    });
    const superadmin = await crearCuenta(bd, { empresaId: null, rol: 'superadmin' });
    const trabajador = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const admin = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
    const deJose = await avisar(jose.id, 'De otra empresa');
    for (const cuenta of [trabajador, supervisor, admin, adminAseg, superadmin]) {
      await avisar(cuenta.id, 'Primera');
      await new Promise((r) => setTimeout(r, 5));
      await avisar(cuenta.id, 'Segunda');
      const r = await como(cuenta.id).get('/me/notificaciones');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.no_leidas).toBe(2);
      expect(r.body.data.map((n: { titulo: string }) => n.titulo)).toEqual(['Segunda', 'Primera']);
      expect(JSON.stringify(r.body)).not.toContain(deJose.id);
    }
  });

  it('marca como leída la propia; la de otra persona responde 404', async () => {
    const trabajador = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const propia = await avisar(trabajador.id, 'Tu certificado vence pronto.');
    const ajena = await avisar(jose.id, 'De Arequipa');
    const r = await como(trabajador.id).patch(`/me/notificaciones/${propia.id}/leida`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: propia.id, titulo: 'Tu certificado vence pronto.' });
    expect(r.body.leida_en).not.toBeNull();
    // Marcarla otra vez no cambia la fecha.
    const otra = await como(trabajador.id).patch(`/me/notificaciones/${propia.id}/leida`);
    expect(otra.body.leida_en).toBe(r.body.leida_en);
    const lista = await como(trabajador.id).get('/me/notificaciones');
    expect(lista.body.no_leidas).toBe(0);

    const ajenaR = await como(trabajador.id).patch(`/me/notificaciones/${ajena.id}/leida`);
    expect(ajenaR.status).toBe(404);
    expect(
      (await bd.notificacion.findUniqueOrThrow({ where: { id: ajena.id } })).leida_en,
    ).toBeNull();
    // Ni el superadmin (alcance «todo») marca la de otra persona.
    const superadmin = await crearCuenta(bd, { empresaId: null, rol: 'superadmin' });
    expect((await como(superadmin.id).patch(`/me/notificaciones/${ajena.id}/leida`)).status).toBe(
      404,
    );
    expect((await como(trabajador.id).patch('/me/notificaciones/no-es-uuid/leida')).status).toBe(
      404,
    );
  });

  it('sin sesión responde 401', async () => {
    await request(servidor).get('/v1/me/notificaciones').expect(401);
  });
});

describe('OpenAPI (T-24 #193)', () => {
  it('la campana y el webhook de correo están en OpenAPI', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    const rutas = (r.body as { paths: Record<string, Record<string, unknown>> }).paths;
    expect(Object.keys(rutas)).toEqual(
      expect.arrayContaining([
        '/v1/me/notificaciones',
        '/v1/me/notificaciones/{id}/leida',
        '/v1/webhooks/correo',
      ]),
    );
    expect(Object.keys(rutas['/v1/me/notificaciones/{id}/leida'] ?? {})).toContain('patch');
    expect(Object.keys(rutas['/v1/webhooks/correo'] ?? {})).toContain('post');
  });
});
