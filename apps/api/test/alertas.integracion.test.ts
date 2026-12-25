import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseDatos } from '../src/base-datos/base-datos.js';
import type {
  MensajeCorreo,
  ServicioCorreo,
} from '../src/infraestructura/correo/servicio-correo.js';
import {
  ACCION_ALERTA,
  type Alerta,
  ServicioAlertas,
} from '../src/observabilidad/alertas.service.js';
import {
  ACCION_PROGRAMACION,
  MonitorProgramaciones,
} from '../src/observabilidad/monitor-programaciones.js';
import { clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { candadoIntegraciones, configuracionDePrueba } from './utilidades.js';

// El correo de la plataforma es una fila única y otro archivo la cambia (CP-NOT-24): se toma el turno
// compartido para que sus correos no se desvíen mientras corren estas pruebas.
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();
beforeAll(async () => {
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
}, 900_000);
afterAll(async () => {
  await soltarIntegraciones();
});

// T-61 (#380) contra PostgreSQL real, con la API conectada como novit_api (#142): la cuenta de las
// alertas y las corridas de los schedules viven en registro_auditoria (P-174 #406), así valen para
// todas las instancias de Vercel.

const URL_API = process.env.DATABASE_URL_API_PRUEBAS ?? URL_PRUEBAS;

describe.skipIf(URL_PRUEBAS === undefined)('Alertas y schedules en la base (T-61 #380)', () => {
  const bd = new BaseDatos(URL_API);
  const duenio = clienteDuenio();
  const config = configuracionDePrueba({ ALERTAS_CORREO: 'alertas@novit.test' });

  /** Una «instancia» de la API: su propia memoria, la misma base. */
  function instancia() {
    const enviados: MensajeCorreo[] = [];
    const correo: ServicioCorreo = {
      enviar: (m) => {
        enviados.push(m);
        return Promise.resolve({ id: randomUUID() });
      },
    };
    return { alertas: new ServicioAlertas(config, correo, bd), enviados };
  }

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await duenio.$disconnect();
  });

  it('la misma alerta no sale dos veces aunque la reciban dos instancias', async () => {
    const clave = `error_5xx:500:GET /v1/prueba-${randomUUID()}`;
    const alerta: Alerta = {
      tipo: 'error_5xx',
      clave,
      titulo: 'Error 500 en GET /v1/prueba',
      detalle: { request_id: 'prueba-380-int' },
    };
    const a = instancia();
    const b = instancia();
    await expect(a.alertas.avisar(alerta)).resolves.toBe('enviada');
    await expect(b.alertas.avisar(alerta)).resolves.toBe('agrupada');
    expect(a.enviados).toHaveLength(1);
    expect(b.enviados).toHaveLength(0);

    const filas = await duenio.registroAuditoria.findMany({
      where: { accion: ACCION_ALERTA, despues: { path: ['clave'], equals: clave } },
    });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      entidad: 'alerta',
      empresa_id: null,
      usuario_id: null,
      despues: { tipo: 'error_5xx', clave, omitidas: 0 },
    });
  });

  it('cada corrida correcta queda en registro_auditoria y la revisión encuentra los atrasados', async () => {
    const { alertas } = instancia();
    const monitor = new MonitorProgramaciones(bd, alertas);
    const avisar = vi.spyOn(alertas, 'avisar').mockResolvedValue('enviada');
    const antes = await duenio.registroAuditoria.count({ where: { accion: ACCION_PROGRAMACION } });

    await monitor.ejecutar('logros-diaria', () => Promise.resolve());
    const despues = await duenio.registroAuditoria.findMany({
      where: { accion: ACCION_PROGRAMACION },
      orderBy: { creado_en: 'desc' },
      take: 1,
    });
    expect(await duenio.registroAuditoria.count({ where: { accion: ACCION_PROGRAMACION } })).toBe(
      antes + 1,
    );
    expect(despues[0]).toMatchObject({
      entidad: 'programacion',
      despues: { nombre: 'logros-diaria' },
    });

    // Dos horas después: logros-diaria (diaria) está al día; evaluacion-cierre (cada 15 minutos)
    // no corrió en su periodo más 60 minutos.
    avisar.mockClear();
    const atrasados = await monitor.revisarAtrasos(new Date(Date.now() + 2 * 60 * 60_000));
    expect(atrasados).toContain('evaluacion-cierre');
    expect(atrasados).not.toContain('logros-diaria');
    expect(avisar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'programacion_atrasada',
        clave: 'programacion_atrasada:evaluacion-cierre',
        titulo: 'El schedule evaluacion-cierre no corrió',
      }),
    );
  });
});
