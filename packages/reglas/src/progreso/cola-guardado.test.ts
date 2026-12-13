import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearColaGuardado } from './cola-guardado.js';

// T-21 (#189), hallazgo B6 de #94 (HU-T05 #65): un solo guardado SCORM en vuelo; los siguientes se
// unen y gana el último estado; el guardado al salir siempre se envía.

interface Estado {
  lesson_location: string;
}

function preparar() {
  const enviados: { estado: Estado; alSalir: boolean }[] = [];
  const resolutores: (() => void)[] = [];
  const cola = crearColaGuardado<Estado>((estado, alSalir) => {
    enviados.push({ estado, alSalir });
    if (alSalir) return;
    return new Promise<void>((r) => resolutores.push(r));
  });
  const terminar = async () => {
    resolutores.shift()?.();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { cola, enviados, terminar };
}

const e = (l: string): Estado => ({ lesson_location: l });

afterEach(() => {
  vi.useRealTimers();
});

describe('T-21 · Cola de guardados SCORM (B6 de #94)', () => {
  it('B6: 300 «guardar» seguidos producen un guardado en vuelo y uno más con el último estado', async () => {
    const { cola, enviados, terminar } = preparar();
    for (let i = 0; i < 300; i++) cola.guardar(e(`r${i}`));
    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.estado.lesson_location).toBe('r0');
    expect(cola.enVuelo).toBe(true);
    await terminar();
    expect(enviados).toHaveLength(2);
    expect(enviados[1]?.estado.lesson_location).toBe('r299');
    await terminar();
    expect(enviados).toHaveLength(2);
    expect(cola.enVuelo).toBe(false);
  });

  it('B6: no repite un estado igual al último enviado', async () => {
    const { cola, enviados, terminar } = preparar();
    cola.guardar(e('a'));
    await terminar();
    cola.guardar(e('a'));
    expect(enviados).toHaveLength(1);
    cola.guardar(e('b'));
    expect(enviados).toHaveLength(2);
  });

  it('B6: el guardado al salir se envía enseguida, aunque haya uno en vuelo, y descarta el que esperaba', async () => {
    const { cola, enviados, terminar } = preparar();
    cola.guardar(e('a'));
    cola.guardar(e('b'));
    cola.guardar(e('c'), true);
    expect(enviados.map((x) => [x.estado.lesson_location, x.alSalir])).toEqual([
      ['a', false],
      ['c', true],
    ]);
    await terminar();
    expect(enviados).toHaveLength(2);
  });

  it('B6: al salir con el estado que esperaba en la cola, igual lo envía (no se pierde el Commit final)', () => {
    const { cola, enviados } = preparar();
    cola.guardar(e('a'));
    cola.guardar(e('final'));
    cola.guardar(e('final'), true);
    expect(enviados.map((x) => [x.estado.lesson_location, x.alSalir])).toEqual([
      ['a', false],
      ['final', true],
    ]);
  });

  it('B6: al salir sin cambios desde el último envío no envía nada', async () => {
    const { cola, enviados, terminar } = preparar();
    cola.guardar(e('a'));
    await terminar();
    cola.guardar(e('a'), true);
    expect(enviados).toHaveLength(1);
  });

  it('B6: un guardado fallido no traba la cola', async () => {
    const enviados: string[] = [];
    const cola = crearColaGuardado<Estado>((estado) => {
      enviados.push(estado.lesson_location);
      return Promise.reject(new Error('sin red'));
    });
    cola.guardar(e('a'));
    cola.guardar(e('b'));
    await new Promise((r) => setTimeout(r, 0));
    expect(enviados).toEqual(['a', 'b']);
  });

  it('B6: un guardado colgado libera la cola tras la espera máxima', async () => {
    vi.useFakeTimers();
    const enviados: string[] = [];
    const cola = crearColaGuardado<Estado>(
      (estado) => {
        enviados.push(estado.lesson_location);
        return new Promise(() => undefined);
      },
      { esperaMaximaMs: 1000 },
    );
    cola.guardar(e('a'));
    cola.guardar(e('b'));
    await vi.advanceTimersByTimeAsync(999);
    expect(enviados).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(1);
    expect(enviados).toEqual(['a', 'b']);
  });

  it('B6: sin promesa (vista previa sin guardado), cada estado distinto pasa cuando termina el anterior', async () => {
    const enviados: string[] = [];
    const cola = crearColaGuardado<Estado>((estado) => {
      enviados.push(estado.lesson_location);
    });
    cola.guardar(e('a'));
    cola.guardar(e('b'));
    cola.guardar(e('c'));
    await new Promise((r) => setTimeout(r, 0));
    expect(enviados).toEqual(['a', 'c']);
  });
});
