import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ColasMemoria } from '../infraestructura/colas/colas-memoria.js';
import type { Procesador, ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { CONTEXTO_SISTEMA, ejecutarConAlcance, type PrismaClient } from '@novit/db';
import type { BaseAuditoria } from './auditoria.service.js';
import {
  DepuracionAuditoriaTarea,
  siguienteDepuracion,
  TEMA_DEPURACION_AUDITORIA,
} from './depuracion-auditoria.tarea.js';

// Job diario de depuración de la auditoría (#53, RN-SEG-12, plazo de 2 años confirmado en #102).
// El borrado real (solo registros con más de 2 años) está probado contra PostgreSQL en
// packages/db/src/auditoria.integracion.test.ts.

const HORA = 3600 * 1000;

/** `BaseDatos` sobre el cliente falso, con el mismo `ejecutarConAlcance` que la real. */
function baseFalsa(cliente: PrismaClient): BaseAuditoria {
  return {
    conContexto: (contexto, trabajo) => ejecutarConAlcance(cliente, contexto, trabajo),
    conSistema: (trabajo) => ejecutarConAlcance(cliente, CONTEXTO_SISTEMA, trabajo),
  };
}
const DIA = 24 * HORA;

describe('RN-SEG-12 · hora de la depuración', () => {
  it.each([
    ['2026-12-13T07:00:00.000Z', '2026-12-13T08:00:00.000Z'], // 02:00 de Lima → 03:00 del mismo día
    ['2026-12-13T08:00:00.000Z', '2026-12-14T08:00:00.000Z'], // justo a las 03:00 → al día siguiente
    ['2026-12-13T20:00:00.000Z', '2026-12-14T08:00:00.000Z'],
    ['2026-12-31T23:30:00.000Z', '2027-01-01T08:00:00.000Z'], // cambio de año
  ])('desde %s corre a las 03:00 de Lima: %s', (desde, esperada) => {
    expect(siguienteDepuracion(new Date(desde)).toISOString()).toBe(esperada);
  });
});

describe('RN-SEG-12 · job diario de depuración en la cola en memoria', () => {
  let colas: ColasMemoria;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-13T07:00:00.000Z') });
    colas = new ColasMemoria({ intentosMaximos: 3, esperaBaseMs: 1000 });
  });

  afterEach(() => {
    colas.detener();
    vi.useRealTimers();
  });

  /**
   * Cliente falso: `$transaction` entrega una transacción que registra el SET ROLE y el contexto de
   * `ejecutarConAlcance`. `$queryRaw` (el espía que devuelve) cuenta solo las depuraciones.
   */
  function clienteFalso(eliminados: () => Promise<{ eliminados: number }[]>) {
    const $queryRaw = vi.fn((..._args: unknown[]) => eliminados());
    const contextos: unknown[][] = [];
    const roles: string[] = [];
    const deleteMany = vi.fn((_args: unknown) => Promise.resolve({ count: 2 }));
    const borrarVerificaciones = vi.fn((_args: unknown) => Promise.resolve({ count: 3 }));
    const tx = {
      cambioCorreo: { deleteMany },
      verificacionCorreo: { deleteMany: borrarVerificaciones },
      $executeRawUnsafe: (sql: string) => {
        roles.push(sql);
        return Promise.resolve(0);
      },
      $queryRaw: (plantilla: TemplateStringsArray, ...valores: unknown[]) => {
        if (plantilla.join('?').includes('depurar_registro_auditoria')) {
          return $queryRaw(plantilla, ...valores);
        }
        contextos.push(valores);
        return Promise.resolve([{}]);
      },
    };
    const cliente = {
      $transaction: (trabajo: (t: typeof tx) => Promise<unknown>) => trabajo(tx),
    } as unknown as PrismaClient;
    return { cliente, $queryRaw, contextos, roles, deleteMany, borrarVerificaciones };
  }

  it('corre una vez al día a las 03:00 de Lima y borra los registros con más de 2 años', async () => {
    const { cliente, $queryRaw, contextos, roles, deleteMany, borrarVerificaciones } = clienteFalso(
      () => Promise.resolve([{ eliminados: 4 }]),
    );
    const encolar = vi.spyOn(colas, 'encolar');
    const tarea = new DepuracionAuditoriaTarea(colas, baseFalsa(cliente));
    await tarea.onModuleInit();

    expect(encolar).toHaveBeenLastCalledWith(
      TEMA_DEPURACION_AUDITORIA,
      { programada_para: '2026-12-13T08:00:00.000Z' },
      { claveIdempotencia: '2026-12-13T08:00:00.000Z', retrasoSegundos: 3600 },
    );
    await vi.advanceTimersByTimeAsync(HORA - 1);
    expect($queryRaw).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect($queryRaw).toHaveBeenCalledOnce();
    const sql = ($queryRaw.mock.calls[0]?.[0] as string[]).join('?');
    expect(sql).toMatch(/depurar_registro_auditoria\(\)/);
    // Contexto de sistema (#52): rol de la app con nivel «todo» y sin empresa, ni los afinamientos
    // de la etapa 3 (sedes, propio, integración, camino; T-25 #223).
    expect(roles).toEqual(['SET LOCAL ROLE novit_app']);
    expect(contextos).toEqual([['todo', '', '', '', '', '', '', '']]);
    // P-155 (#319, HU-T12 #89): en la misma transacción se borran los pedidos de cambio de correo
    // con más de 7 días (03:00 de Lima del 13/12 → antes de las 03:00 de Lima del 06/12).
    expect(deleteMany).toHaveBeenCalledWith({
      where: { creado_en: { lt: new Date('2026-12-06T08:00:00.000Z') } },
    });
    // RN-ACT-09 (T-57 #376): y las verificaciones del correo de la solicitud de acceso, con el
    // mismo límite de 7 días, en la misma corrida y sin otra programación.
    expect(borrarVerificaciones).toHaveBeenCalledOnce();
    expect(borrarVerificaciones).toHaveBeenCalledWith({
      where: { creado_en: { lt: new Date('2026-12-06T08:00:00.000Z') } },
    });
    expect(encolar).toHaveBeenLastCalledWith(
      TEMA_DEPURACION_AUDITORIA,
      { programada_para: '2026-12-14T08:00:00.000Z' },
      { claveIdempotencia: '2026-12-14T08:00:00.000Z', retrasoSegundos: 24 * 3600 },
    );

    await vi.advanceTimersByTimeAsync(DIA);
    expect($queryRaw).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(DIA);
    expect($queryRaw).toHaveBeenCalledTimes(3);
  });

  it('si la depuración falla se reintenta y la del día siguiente igual queda programada', async () => {
    let llamadas = 0;
    const { cliente, $queryRaw } = clienteFalso(() => {
      llamadas += 1;
      return llamadas === 1
        ? Promise.reject(new Error('sin conexión'))
        : Promise.resolve([{ eliminados: 1 }]);
    });
    const tarea = new DepuracionAuditoriaTarea(colas, baseFalsa(cliente));
    await tarea.onModuleInit();

    await vi.advanceTimersByTimeAsync(HORA);
    expect($queryRaw).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000); // reintento de la cola
    expect($queryRaw).toHaveBeenCalledTimes(2);
    expect(colas.fallidos).toHaveLength(0);

    // El intento fallido y el reintento programan el mismo día siguiente: la clave de
    // idempotencia deja una sola ejecución.
    await vi.advanceTimersByTimeAsync(DIA);
    expect($queryRaw).toHaveBeenCalledTimes(3);
    // Hasta el 15/12 a las 02:59:59 de Lima no hay otra.
    await vi.advanceTimersByTimeAsync(DIA - 2000);
    expect($queryRaw).toHaveBeenCalledTimes(3);
  });
});

describe('RN-SEG-12 · en Vercel la depuración la dispara la programación de vercel.json (#141)', () => {
  it('no se reprograma sola: solo registra el procesador y cada mensaje depura una vez', async () => {
    const $queryRaw = vi.fn((_plantilla: TemplateStringsArray) =>
      Promise.resolve([{ eliminados: 2 }]),
    );
    const tx = {
      cambioCorreo: { deleteMany: () => Promise.resolve({ count: 0 }) },
      verificacionCorreo: { deleteMany: () => Promise.resolve({ count: 0 }) },
      $executeRawUnsafe: () => Promise.resolve(0),
      $queryRaw: (plantilla: TemplateStringsArray) =>
        plantilla.join('?').includes('depurar_registro_auditoria')
          ? $queryRaw(plantilla)
          : Promise.resolve([{}]),
    };
    const cliente = {
      $transaction: (trabajo: (t: typeof tx) => Promise<unknown>) => trabajo(tx),
    } as unknown as PrismaClient;
    const procesadores = new Map<string, Procesador<unknown>>();
    const encolar = vi.fn(() => Promise.resolve({ id: 'msg' }));
    const colas: ServicioColas = {
      tareasPeriodicasEnPlataforma: true,
      encolar,
      registrarProcesador: <T>(tema: string, p: Procesador<T>) => {
        procesadores.set(tema, p as Procesador<unknown>);
      },
    };
    const tarea = new DepuracionAuditoriaTarea(colas, baseFalsa(cliente));
    await tarea.onModuleInit();
    expect(encolar).not.toHaveBeenCalled();

    // Mensaje que publica la programación (ScheduleQueueMessage), sin `programada_para`.
    await procesadores.get(TEMA_DEPURACION_AUDITORIA)?.(
      { name: 'auditoria-depuracion', scheduledAt: '2026-12-13T08:00:00.000Z' },
      { id: 'msg_1', tema: TEMA_DEPURACION_AUDITORIA, intento: 1 },
    );
    expect($queryRaw).toHaveBeenCalledOnce();
    expect(encolar).not.toHaveBeenCalled();
  });
});
