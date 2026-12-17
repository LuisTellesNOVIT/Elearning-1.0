import { describe, expect, it, vi } from 'vitest';
import type { BaseDatos } from '../base-datos/base-datos.js';
import { PROGRAMACIONES_VERCEL } from '../infraestructura/colas/consumidores-vercel.js';
import type { ServicioAlertas } from './alertas.service.js';
import {
  ACCION_PROGRAMACION,
  MonitorProgramaciones,
  periodoMaximoMs,
  programacionesAtrasadas,
  TOLERANCIA_ATRASO_MS,
  vigilar,
} from './monitor-programaciones.js';

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

describe('periodoMaximoMs (T-61 #380)', () => {
  it('entiende el cron de cada programación de vercel.json', () => {
    const periodos = Object.fromEntries(
      PROGRAMACIONES_VERCEL.map((p) => [p.nombre, periodoMaximoMs(p.cron)]),
    );
    expect(periodos).toEqual({
      'auditoria-depuracion': DIA,
      'evaluacion-cierre': 15 * MIN,
      'certificados-vencimientos': DIA,
      'reportes-programados': DIA,
      'automatizaciones-diarias': DIA,
      'emifast-sincronizacion': 6 * HORA,
      'emifast-retorno': DIA,
      'activacion-diaria': DIA,
      'activacion-seguimiento': 7 * DIA,
      'activacion-sin-arranque': DIA,
      'logros-racha': 7 * DIA,
      'logros-diaria': DIA,
    });
  });

  it('rechaza un cron sin periodo conocido: una programación nueva no queda sin revisar', () => {
    expect(() => periodoMaximoMs('0 8 1 * *')).toThrow(/sin periodo conocido/);
    expect(() => periodoMaximoMs('0 8')).toThrow(/inválido/);
  });
});

describe('programacionesAtrasadas (T-61 #380)', () => {
  const ahora = new Date('2026-12-16T15:00:00Z');
  const hace = (ms: number) => new Date(ahora.getTime() - ms);
  const prog = [
    {
      nombre: 'evaluacion-cierre',
      tema: 'evaluacion-cierre',
      cron: '*/15 * * * *',
      zonaHoraria: 'America/Lima',
    },
    {
      nombre: 'logros-diaria',
      tema: 'logros-diaria',
      cron: '30 0 * * *',
      zonaHoraria: 'America/Lima',
    },
  ];

  it('sin ninguna corrida registrada no hay con qué medir', () => {
    expect(programacionesAtrasadas(new Map(), null, ahora, prog)).toEqual([]);
  });

  it('alerta cuando pasó el periodo más la tolerancia de 60 minutos', () => {
    const ultimas = new Map([
      ['evaluacion-cierre', hace(15 * MIN + TOLERANCIA_ATRASO_MS + 1)],
      ['logros-diaria', hace(DIA + TOLERANCIA_ATRASO_MS - 1)],
    ]);
    expect(
      programacionesAtrasadas(ultimas, hace(30 * DIA), ahora, prog).map((a) => a.nombre),
    ).toEqual(['evaluacion-cierre']);
  });

  it('una programación que nunca corrió se mide desde la primera corrida registrada', () => {
    const ultimas = new Map([['evaluacion-cierre', hace(MIN)]]);
    expect(programacionesAtrasadas(ultimas, hace(2 * HORA), ahora, prog)).toEqual([]);
    expect(
      programacionesAtrasadas(ultimas, hace(DIA + 2 * HORA), ahora, prog).map((a) => a.nombre),
    ).toEqual(['logros-diaria']);
  });
});

describe('MonitorProgramaciones.ejecutar (T-61 #380)', () => {
  function armar(activas = true) {
    const avisar = vi.fn(() => Promise.resolve('enviada' as const));
    const alertas = { activas, avisar } as unknown as ServicioAlertas;
    const create = vi.fn(() => Promise.resolve({}));
    const $queryRaw = vi.fn(() => Promise.resolve([]));
    const bd = {
      conSistema: (fn: (tx: unknown) => Promise<unknown>) =>
        fn({ registroAuditoria: { create }, $queryRaw }),
    } as unknown as BaseDatos;
    return { monitor: new MonitorProgramaciones(bd, alertas), avisar, create };
  }

  it('un schedule que falla alerta y el error sigue (la cola lo reintenta)', async () => {
    const { monitor, avisar, create } = armar();
    await expect(
      monitor.ejecutar('certificados-vencimientos', () => Promise.reject(new TypeError('x'))),
    ).rejects.toThrow('x');
    expect(avisar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'programacion_fallida',
        clave: 'programacion_fallida:certificados-vencimientos',
        titulo: 'Falló el schedule certificados-vencimientos',
        detalle: expect.objectContaining({ Error: 'TypeError: x' }) as unknown,
      }),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('una corrida correcta deja programacion.ejecutar en registro_auditoria', async () => {
    const { monitor, avisar, create } = armar();
    await expect(monitor.ejecutar('logros-diaria', () => Promise.resolve(7))).resolves.toBe(7);
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        accion: ACCION_PROGRAMACION,
        entidad: 'programacion',
        despues: { nombre: 'logros-diaria', ms: expect.any(Number) as unknown },
      }) as unknown,
    });
    expect(avisar).not.toHaveBeenCalled();
  });

  it('sin ALERTAS_CORREO no registra corridas', async () => {
    const { monitor, create } = armar(false);
    await monitor.ejecutar('logros-diaria', () => Promise.resolve());
    expect(create).not.toHaveBeenCalled();
  });

  it('rechaza un nombre que no está en PROGRAMACIONES_VERCEL', async () => {
    const { monitor } = armar();
    await expect(monitor.ejecutar('no-existe', () => Promise.resolve())).rejects.toThrow(
      /no está en PROGRAMACIONES_VERCEL/,
    );
  });

  it('vigilar sin monitor corre el trabajo tal cual', async () => {
    await expect(vigilar(undefined, 'cualquiera', () => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});
