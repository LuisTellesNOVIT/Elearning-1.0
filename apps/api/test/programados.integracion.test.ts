import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { CanalesPlataforma } from '../src/notificaciones/canales-plataforma.js';
import {
  Notificaciones,
  RELOJ_NOTIFICACIONES,
  type SolicitudEnvio,
  TEMA_ENVIO,
} from '../src/notificaciones/notificaciones.service.js';
import { TEMA_REPORTES } from '../src/reportes/exportaciones-reporte.service.js';
import { ProgramadosService } from '../src/reportes/programados.service.js';
import { clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { candadoIntegraciones, configuracionDePrueba, directorioTemporal } from './utilidades.js';

// T-28 (#243): hallazgos A1, M1 y M2 de la revisión de calidad de la puerta de la etapa 2 (#95)
// sobre los envíos programados del reporte de avance (RN-REP-02, HU-A10 #74), contra PostgreSQL real
// con la API como novit_api.
// - A1 · RN-REP-02 y RN-NOT-04: por WhatsApp el archivo sale como documento de la plantilla de Meta.
// - M1 · #193 y RN-NOT-03: un reintento de la ejecución no reenvía a quien ya lo recibió.
// - M2 · #149: el barrido encola tras confirmar, compensa si la cola falla y sigue con las demás.
// Toma el candado exclusivo de integraciones: aprueba la plantilla de WhatsApp del reporte y la deja
// como estaba.

interface Trabajo {
  tema: string;
  carga: unknown;
  opciones: OpcionesEncolado;
}

/** Cola que no entrega sola y que puede fallar al encolar un tema. */
class ColaManual implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = true;
  readonly procesadores = new Map<string, Procesador<unknown>>();
  pendientes: Trabajo[] = [];
  /** Encolados que fallan, por tema (se consumen de a uno). */
  fallos = new Map<string, number>();

  encolar(tema: string, carga: unknown, opciones: OpcionesEncolado = {}) {
    const fallos = this.fallos.get(tema) ?? 0;
    if (fallos > 0) {
      this.fallos.set(tema, fallos - 1);
      return Promise.reject(new Error('La cola no está disponible.'));
    }
    this.pendientes.push({ tema, carga: structuredClone(carga), opciones });
    return Promise.resolve({ id: randomUUID() });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }

  /** Entrega lo pendiente de un tema (y lo que esas entregas encolen del mismo tema). */
  async entregar(tema: string, intento = 1): Promise<void> {
    for (;;) {
      const trabajos = this.pendientes.filter((t) => t.tema === tema);
      if (trabajos.length === 0) return;
      this.pendientes = this.pendientes.filter((t) => !trabajos.includes(t));
      for (const t of trabajos) {
        const meta: MetadatosTrabajo = { id: 'manual', tema, intento };
        await this.procesadores.get(tema)?.(t.carga, meta);
      }
    }
  }
}

/** WhatsApp con credenciales y activo, sin tocar la fila de integracion (la prueba es de reportes). */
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

/** Variante de WhatsApp (P-113 #212: misma clave que el correo, canal whatsapp). */
const PLANTILLA_WA = { clave: 'reporte_programado', canal: 'whatsapp' } as const;

let app: NestExpressApplication;
let bd: PrismaClient;
let cola: ColaManual;
let correo: CorreoLocal;
let whatsapp: WhatsappLocal;
let notificaciones: Notificaciones;
let programados: ProgramadosService;
let e: Escenario;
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
    data: { activa: true, meta_template: 'novit_reporte_programado' },
  });
  e = await crearEscenario(bd);

  const dir = directorioTemporal('programados');
  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    WEB_ORIGEN: 'https://web.prueba.pe',
  });
  cola = new ColaManual();
  correo = new CorreoLocal(join(dir, 'correos'));
  whatsapp = new WhatsappLocal(join(dir, 'whatsapp'));
  // RN-NOT-02: los reportes salen de día; el reloj fija las 10:00 de Lima.
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(SERVICIO_COLAS)
    .useValue(cola)
    .overrideProvider(SERVICIO_CORREO)
    .useValue(correo)
    .overrideProvider(SERVICIO_WHATSAPP)
    .useValue(whatsapp)
    .overrideProvider(CanalesPlataforma)
    .useValue(canalesConWhatsapp)
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue({ ahora: () => new Date('2026-12-14T15:00:00Z') })
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  await app.init();
  notificaciones = app.get(Notificaciones);
  programados = app.get(ProgramadosService);
}, 180_000);

afterAll(async () => {
  await bd.plantillaMensaje.update({ where: { clave_canal: PLANTILLA_WA }, data: plantillaPrevia });
  await app.close();
  await bd.$disconnect();
  await soltar();
});

beforeEach(() => {
  cola.pendientes = [];
  cola.fallos.clear();
  vi.restoreAllMocks();
});

/** Programación ya vencida de Empresa Andina, creada como dueño. */
async function programacion(datos: {
  canal: 'correo' | 'whatsapp';
  formato: 'pdf' | 'excel' | 'pdf_excel';
  destinatarios: string[];
  vencida?: Date;
}) {
  return bd.reporteProgramado.create({
    data: {
      empresa_id: e.andina,
      tipo: 'avance',
      frecuencia: 'semanal',
      formato: datos.formato,
      canal: datos.canal,
      destinatarios: datos.destinatarios,
      proxima_ejecucion: datos.vencida ?? new Date(Date.now() - 60_000),
    },
  });
}

async function ejecucionDe(reporteId: string) {
  return bd.ejecucionReporte.findFirstOrThrow({
    where: { reporte_id: reporteId },
    orderBy: { creado_en: 'desc' },
  });
}

const enviosA = (destino: string) =>
  bd.envioMensaje.count({ where: { destino, plantilla: { clave: 'reporte_programado' } } });

describe('A1 · RN-REP-02 y RN-NOT-04: el reporte programado por WhatsApp lleva el archivo como documento', () => {
  it('RN-REP-02: con PDF y Excel salen dos mensajes de la plantilla aprobada, cada uno con su documento y sin enlace a /admin/reportes', async () => {
    const celular = `+519${String(randomInt(10_000_000, 99_999_999))}`;
    await bd.usuario.update({
      where: { id: e.usuarios.rosaLima },
      data: { celular, acepta_whatsapp: true, fecha_aceptacion_whatsapp: new Date() },
    });
    const p = await programacion({
      canal: 'whatsapp',
      formato: 'pdf_excel',
      destinatarios: [celular],
    });
    const antes = whatsapp.enviados.length;

    const resumen = await programados.barrer(new Date(), [e.andina]);
    expect(resumen.ejecuciones).toHaveLength(1);
    await cola.entregar(TEMA_REPORTES);
    await cola.entregar(TEMA_ENVIO);

    const mensajes = whatsapp.enviados.slice(antes);
    expect(mensajes).toHaveLength(2);
    for (const m of mensajes) {
      expect(m.para).toBe(celular.slice(1));
      expect(m.plantilla).toBe('novit_reporte_programado');
      // Cuerpo: empresa y periodo; el enlace ya no va (el destinatario puede no ser admin).
      expect(m.parametros).toHaveLength(2);
      expect(m.parametros.join(' ')).not.toContain('/admin/reportes');
    }
    const documentos = mensajes.map((m) => m.documento);
    expect(documentos.map((d) => d?.nombre.split('.').at(-1)).sort()).toEqual(['pdf', 'xlsx']);
    const pdf = documentos.find((d) => d?.nombre.endsWith('.pdf'));
    expect(pdf?.tipoContenido).toBe('application/pdf');
    expect(
      Buffer.from(pdf?.contenido ?? [])
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');

    const envios = await bd.envioMensaje.findMany({
      where: { usuario_id: e.usuarios.rosaLima, plantilla: PLANTILLA_WA },
    });
    expect(envios).toHaveLength(2);
    expect(envios.every((x) => x.canal === 'whatsapp' && x.estado === 'enviado')).toBe(true);
    // Una sola campana por corrida, aunque salgan dos documentos.
    expect(
      await bd.notificacion.count({ where: { usuario_id: e.usuarios.rosaLima, tipo: 'reporte' } }),
    ).toBe(1);
    expect((await ejecucionDe(p.id)).estado).toBe('lista');
  });
});

describe('M1 · #193: un envío nunca sale dos veces', () => {
  it('RN-NOT-03: si la ejecución falla en el segundo destinatario, el reintento no reenvía al primero', async () => {
    const uno = `uno.${randomUUID().slice(0, 8)}@andina.pe`;
    const dos = `dos.${randomUUID().slice(0, 8)}@andina.pe`;
    const p = await programacion({ canal: 'correo', formato: 'pdf', destinatarios: [uno, dos] });
    await programados.barrer(new Date(), [e.andina]);
    cola.pendientes = cola.pendientes.filter(
      (t) => (t.carga as { ejecucion_id?: string }).ejecucion_id !== undefined,
    );
    const ejecucion = await ejecucionDe(p.id);

    const original = notificaciones.enviar.bind(notificaciones);
    let falla = true;
    vi.spyOn(notificaciones, 'enviar').mockImplementation((s: SolicitudEnvio) => {
      if (falla && s.destino === dos) {
        falla = false;
        return Promise.reject(new Error('La cola de envíos no está disponible.'));
      }
      return original(s);
    });

    await expect(programados.ejecutar(ejecucion.id, { intento: 1 })).rejects.toThrow(
      'La cola de envíos no está disponible.',
    );
    await programados.ejecutar(ejecucion.id, { intento: 2 });

    expect([await enviosA(uno), await enviosA(dos)]).toEqual([1, 1]);
    const correos = correo.enviados.length;
    await cola.entregar(TEMA_ENVIO);
    const recibidos = correo.enviados.slice(correos).flatMap((c) => c.para);
    expect(recibidos.sort()).toEqual([dos, uno].sort());
    expect((await ejecucionDe(p.id)).estado).toBe('lista');
  });

  it('RN-NOT-03: el mismo pedido con la misma clave crea un solo envío y no lo vuelve a encolar si ya salió', async () => {
    const destino = `clave.${randomUUID().slice(0, 8)}@andina.pe`;
    const solicitud: SolicitudEnvio = {
      plantilla: 'reporte_programado',
      destino,
      empresa_id: e.andina,
      origen: 'aviso',
      audiencia: 'administracion',
      variables: { empresa: 'Empresa Andina', periodo: 'diciembre 2026', enlace: 'x' },
      clave_idempotencia: `prueba:${randomUUID()}:${destino}`,
    };
    const primero = await notificaciones.enviar(solicitud);
    await cola.entregar(TEMA_ENVIO);
    const segundo = await notificaciones.enviar(solicitud);
    expect(segundo.envio_id).toBe(primero.envio_id);
    expect(cola.pendientes).toHaveLength(0);
    expect(await enviosA(destino)).toBe(1);
  });
});

describe('M2 · #149: el barrido encola tras confirmar y compensa', () => {
  it('si encolar falla, la programación vuelve a su fecha, no queda una ejecución pendiente y el barrido sigue con las demás', async () => {
    const otra = await crearEscenario(bd);
    const vencida = new Date(Date.now() - 3_600_000);
    const crear = (destino: string, fecha: Date) =>
      bd.reporteProgramado.create({
        data: {
          empresa_id: otra.andina,
          tipo: 'avance',
          frecuencia: 'semanal',
          formato: 'pdf',
          canal: 'correo',
          destinatarios: [destino],
          proxima_ejecucion: fecha,
        },
      });
    // La primera (la más antigua) choca con la cola caída; la segunda debe procesarse igual.
    const primera = await crear('primera@andina.pe', new Date(vencida.getTime() - 60_000));
    const segunda = await crear('segunda@andina.pe', vencida);
    cola.fallos.set(TEMA_REPORTES, 1);

    const resumen = await programados.barrer(new Date(), [otra.andina]);

    expect(resumen.ejecuciones).toHaveLength(1);
    expect(resumen.sin_encolar).toBe(1);
    const trasPrimera = await bd.reporteProgramado.findUniqueOrThrow({ where: { id: primera.id } });
    expect(trasPrimera.proxima_ejecucion.toISOString()).toBe(
      primera.proxima_ejecucion.toISOString(),
    );
    expect(await bd.ejecucionReporte.count({ where: { reporte_id: primera.id } })).toBe(0);
    const deLaSegunda = await bd.ejecucionReporte.findMany({ where: { reporte_id: segunda.id } });
    expect(deLaSegunda.map((x) => x.id)).toEqual(resumen.ejecuciones);
    expect(
      (
        await bd.reporteProgramado.findUniqueOrThrow({ where: { id: segunda.id } })
      ).proxima_ejecucion.getTime(),
    ).toBeGreaterThan(Date.now());

    // El barrido siguiente, con la cola de vuelta, retoma la que quedó.
    const otraVez = await programados.barrer(new Date(), [otra.andina]);
    expect(otraVez).toMatchObject({ sin_encolar: 0 });
    expect(otraVez.ejecuciones).toHaveLength(1);
    expect(await bd.ejecucionReporte.count({ where: { reporte_id: primera.id } })).toBe(1);
  });
});
