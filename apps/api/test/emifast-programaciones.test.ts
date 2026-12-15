import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearConsumidorVercel } from '../src/consumidor-colas.js';
import { ColasVercel } from '../src/infraestructura/colas/colas-vercel.js';
import {
  PROGRAMACIONES_VERCEL,
  RUTAS_DE_ENTREGA,
  temaFisico,
  temaLogico,
} from '../src/infraestructura/colas/consumidores-vercel.js';
import type {
  OpcionesEncolado,
  Procesador,
  ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import {
  SincronizacionEmifastService,
  TEMA_RETORNO_EMIFAST,
  TEMA_SINCRONIZACION_EMIFAST,
} from '../src/integraciones/emifast/sincronizacion-emifast.service.js';

// T-39 (#288): en Vercel, la sincronización cada 6 horas (RN-INT-14) y el retorno de las 23:59
// (RN-INT-13) los dispara un `schedule` de vercel.json, cuyo mensaje no lleva la carga que publica
// el código. Cada tarea tiene su tema, y el tema basta para saber cuál correr.

const AHORA = new Date('2026-12-14T15:00:00Z'); // 10:00 de Lima

/** Servicio sin base de datos: las corridas se espían y no hacen nada. */
function servicioCon(colas: ServicioColas) {
  const servicio = new SincronizacionEmifastService(
    ...([{}, {}, {}, {}, {}, colas, { ahora: () => AHORA }] as unknown as ConstructorParameters<
      typeof SincronizacionEmifastService
    >),
  );
  const sincronizacion = vi.spyOn(servicio, 'sincronizacionProgramada').mockResolvedValue([]);
  const retorno = vi.spyOn(servicio, 'retornoDiario').mockResolvedValue([]);
  return { servicio, sincronizacion, retorno };
}

interface Encolado {
  tema: string;
  carga: unknown;
  opciones: OpcionesEncolado;
}

/** Cola en memoria mínima: guarda lo encolado y no entrega nada sola. */
class ColaLocal implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = false;
  readonly procesadores = new Map<string, Procesador<unknown>>();
  readonly encolados: Encolado[] = [];

  encolar(tema: string, carga: unknown, opciones: OpcionesEncolado = {}) {
    this.encolados.push({ tema, carga, opciones });
    return Promise.resolve({ id: String(this.encolados.length) });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }
}

describe('T-39 (#288): programaciones de Vercel para Emifast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('RN-INT-14 y RN-INT-13: vercel.json programa cada 6 h y a las 23:59 de Lima, en r300', () => {
    const porNombre = new Map(PROGRAMACIONES_VERCEL.map((p) => [p.nombre, p]));
    expect(porNombre.get('emifast-sincronizacion')).toEqual({
      nombre: 'emifast-sincronizacion',
      tema: TEMA_SINCRONIZACION_EMIFAST,
      cron: '0 */6 * * *',
      zonaHoraria: 'America/Lima',
    });
    expect(porNombre.get('emifast-retorno')).toEqual({
      nombre: 'emifast-retorno',
      tema: TEMA_RETORNO_EMIFAST,
      cron: '59 23 * * *',
      zonaHoraria: 'America/Lima',
    });
    expect(temaFisico(TEMA_SINCRONIZACION_EMIFAST)).toBe('r300-emifast-sincronizacion');
    expect(temaFisico(TEMA_RETORNO_EMIFAST)).toBe('r300-emifast-retorno');
  });

  it.each([
    ['r300-emifast-sincronizacion', 'sincronizacion'],
    ['r300-emifast-retorno', 'retorno'],
  ] as const)(
    'RN-INT-13/14: el mensaje de la programación «%s», sin carga, corre su tarea',
    async (fisico, tarea) => {
      const colas = new ColasVercel({ VERCEL: '1' }, RUTAS_DE_ENTREGA, {
        send: vi.fn(() => Promise.resolve({ messageId: 'msg_1' })),
      });
      const { servicio, sincronizacion, retorno } = servicioCon(colas);
      await servicio.onModuleInit();

      // El consumidor del perfil r300 recibe el mensaje del `schedule` tal como lo publica Vercel.
      let manejador:
        ((mensaje: unknown, metadatos: Record<string, unknown>) => Promise<void>) | undefined;
      crearConsumidorVercel('r300', {
        clienteColas: {
          handleCallback: ((m: typeof manejador) => {
            manejador = m;
            return () => Promise.resolve(new Response(null));
          }) as never,
        },
        obtenerColas: () => Promise.resolve(colas),
      });
      expect(temaLogico(fisico)?.perfil).toBe('r300');
      for (const carga of [undefined, null, {}]) {
        await manejador?.(carga, { topicName: fisico, messageId: 'm', deliveryCount: 1 });
      }

      const esperada = tarea === 'retorno' ? retorno : sincronizacion;
      const otra = tarea === 'retorno' ? sincronizacion : retorno;
      expect(esperada).toHaveBeenCalledTimes(3);
      expect(esperada).toHaveBeenCalledWith(AHORA);
      expect(otra).not.toHaveBeenCalled();
    },
  );

  it('en Vercel, arrancar no encola nada: las tareas no se reprograman solas', async () => {
    const send = vi.fn(() => Promise.resolve({ messageId: 'msg_1' }));
    const colas = new ColasVercel({ VERCEL: '1' }, RUTAS_DE_ENTREGA, { send });
    const { servicio } = servicioCon(colas);
    await servicio.onModuleInit();
    await colas.procesar(TEMA_RETORNO_EMIFAST, undefined, {
      id: 'm',
      tema: TEMA_RETORNO_EMIFAST,
      intento: 1,
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('en la cola en memoria cada tarea se programa y se reprograma en su propio tema', async () => {
    vi.useFakeTimers({ now: AHORA, toFake: ['Date'] });
    const colas = new ColaLocal();
    const { servicio, sincronizacion, retorno } = servicioCon(colas);
    await servicio.onModuleInit();

    expect([...colas.procesadores.keys()].sort()).toEqual(
      [TEMA_RETORNO_EMIFAST, TEMA_SINCRONIZACION_EMIFAST].sort(),
    );
    // 10:00 de Lima: la sincronización a las 12:00 (RN-INT-14) y el retorno a las 23:59 (RN-INT-13).
    expect(colas.encolados.map((e) => [e.tema, e.carga, e.opciones.periodica])).toEqual([
      [TEMA_SINCRONIZACION_EMIFAST, { programada_para: '2026-12-14T17:00:00.000Z' }, true],
      [TEMA_RETORNO_EMIFAST, { programada_para: '2026-12-15T04:59:00.000Z' }, true],
    ]);

    const [primero, segundo] = colas.encolados;
    for (const e of [primero, segundo]) {
      if (e === undefined) throw new Error('Faltan trabajos encolados.');
      await colas.procesadores.get(e.tema)?.(e.carga, { id: 'm', tema: e.tema, intento: 1 });
    }
    expect(sincronizacion).toHaveBeenCalledTimes(1);
    expect(retorno).toHaveBeenCalledTimes(1);
    // Cada corrida deja la siguiente en su mismo tema.
    expect(colas.encolados.slice(2).map((e) => e.tema)).toEqual([
      TEMA_SINCRONIZACION_EMIFAST,
      TEMA_RETORNO_EMIFAST,
    ]);
  });
});
