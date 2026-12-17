import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ColasMemoria } from './colas-memoria.js';
import type { MetadatosTrabajo } from './servicio-colas.js';

describe('ColasMemoria (cola local)', () => {
  it('entrega la carga al procesador del tema', async () => {
    const colas = new ColasMemoria();
    const recibidos: { carga: unknown; meta: MetadatosTrabajo }[] = [];
    colas.registrarProcesador<{ dni: string }>('correo-envio', async (carga, meta) => {
      recibidos.push({ carga, meta });
      await Promise.resolve();
    });
    const { id } = await colas.encolar('correo-envio', { dni: '45392423' });
    await colas.esperarVacia();
    expect(recibidos).toHaveLength(1);
    expect(recibidos[0]?.carga).toEqual({ dni: '45392423' });
    expect(recibidos[0]?.meta).toEqual({ id, tema: 'correo-envio', intento: 1 });
  });

  it('copia la carga: cambios posteriores del emisor no afectan al trabajo', async () => {
    const colas = new ColasMemoria();
    const procesador = vi.fn(() => Promise.resolve());
    colas.registrarProcesador('copia', procesador);
    const carga = { n: 1 };
    await colas.encolar('copia', carga);
    carga.n = 2;
    await colas.esperarVacia();
    expect(procesador).toHaveBeenCalledWith({ n: 1 }, expect.anything());
  });

  it('reintenta con espera exponencial hasta que el procesador tiene éxito', async () => {
    const colas = new ColasMemoria({ intentosMaximos: 3, esperaBaseMs: 1 });
    const intentos: number[] = [];
    colas.registrarProcesador('reintento', (_c, meta) => {
      intentos.push(meta.intento);
      return meta.intento < 3 ? Promise.reject(new Error('falla temporal')) : Promise.resolve();
    });
    await colas.encolar('reintento', {});
    await colas.esperarVacia();
    expect(intentos).toEqual([1, 2, 3]);
    expect(colas.fallidos).toHaveLength(0);
  });

  it('descarta el trabajo tras agotar los intentos y lo registra como fallido', async () => {
    const colas = new ColasMemoria({ intentosMaximos: 2, esperaBaseMs: 1 });
    colas.registrarProcesador('siempre-falla', () => Promise.reject(new Error('caído')));
    await colas.encolar('siempre-falla', { x: 1 });
    await colas.esperarVacia();
    expect(colas.fallidos).toHaveLength(1);
    expect(colas.fallidos[0]?.trabajo.intento).toBe(2);
  });

  it('ignora un segundo encolado con la misma clave de idempotencia', async () => {
    const colas = new ColasMemoria();
    const procesador = vi.fn(() => Promise.resolve());
    colas.registrarProcesador('idem', procesador);
    const a = await colas.encolar('idem', {}, { claveIdempotencia: 'lote-1' });
    const b = await colas.encolar('idem', {}, { claveIdempotencia: 'lote-1' });
    await colas.esperarVacia();
    expect(a.id).not.toBeNull();
    expect(b.id).toBeNull();
    expect(procesador).toHaveBeenCalledTimes(1);
  });

  it('guarda los trabajos hasta que se registra el procesador', async () => {
    const colas = new ColasMemoria();
    await colas.encolar('tardio', { ok: true });
    await colas.esperarVacia();
    const procesador = vi.fn(() => Promise.resolve());
    colas.registrarProcesador('tardio', procesador);
    await colas.esperarVacia();
    expect(procesador).toHaveBeenCalledTimes(1);
  });

  it('respeta el retraso de entrega', async () => {
    vi.useFakeTimers();
    try {
      const colas = new ColasMemoria();
      const procesador = vi.fn(() => Promise.resolve());
      colas.registrarProcesador('retrasado', procesador);
      await colas.encolar('retrasado', {}, { retrasoSegundos: 60 });
      await vi.advanceTimersByTimeAsync(59_000);
      expect(procesador).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(procesador).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rechaza temas inválidos y procesadores duplicados', () => {
    const colas = new ColasMemoria();
    expect(() => {
      colas.registrarProcesador('Tema Malo', () => Promise.resolve());
    }).toThrow(/Tema de cola inválido/);
    colas.registrarProcesador('unico', () => Promise.resolve());
    expect(() => {
      colas.registrarProcesador('unico', () => Promise.resolve());
    }).toThrow(/Ya hay un procesador/);
  });

  it('duplica la espera en cada reintento: 1 s, 2 s y 4 s', async () => {
    vi.useFakeTimers();
    try {
      const colas = new ColasMemoria({ intentosMaximos: 4, esperaBaseMs: 1000 });
      const inicio = Date.now();
      const momentos: number[] = [];
      colas.registrarProcesador('espera', () => {
        momentos.push(Date.now() - inicio);
        return Promise.reject(new Error('falla'));
      });
      await colas.encolar('espera', {});
      await vi.advanceTimersByTimeAsync(20_000);
      expect(momentos).toEqual([0, 1000, 3000, 7000]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('esperarVacia no espera trabajos programados para más adelante (#141)', async () => {
    const colas = new ColasMemoria();
    const procesador = vi.fn(() => Promise.resolve());
    colas.registrarProcesador('diaria', procesador);
    await colas.encolar('diaria', {}, { retrasoSegundos: 24 * 3600 });
    await colas.encolar('diaria', {});
    await colas.esperarVacia();
    expect(procesador).toHaveBeenCalledTimes(1);
    colas.detener();
  });

  it('esperarVacia no espera la siguiente ejecución de una tarea periódica (#66)', async () => {
    const colas = new ColasMemoria();
    const procesador = vi.fn(() => Promise.resolve());
    colas.registrarProcesador('periodica', procesador);
    await colas.encolar('periodica', {}, { retrasoSegundos: 60, periodica: true });
    await colas.encolar('periodica', {});
    await colas.esperarVacia();
    expect(procesador).toHaveBeenCalledTimes(1);
    colas.detener();
  });
});

describe('ColasMemoria: trabajos que agotan sus intentos (T-61 #380)', () => {
  it('avisa al observador una sola vez, en el último intento', async () => {
    const colas = new ColasMemoria({ intentosMaximos: 2, esperaBaseMs: 1 });
    const agotado = vi.fn(() => Promise.resolve());
    colas.observar({ agotado });
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    colas.registrarProcesador('prueba-agotado', () => Promise.reject(new Error('sin red')));
    const { id } = await colas.encolar('prueba-agotado', {});
    await colas.esperarVacia();
    expect(agotado).toHaveBeenCalledTimes(1);
    expect(agotado).toHaveBeenCalledWith(
      { id, tema: 'prueba-agotado', intento: 2, entregasMaximas: 2 },
      expect.any(Error),
    );
    vi.restoreAllMocks();
  });
});
