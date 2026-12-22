import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  borrarDatosSinConexion,
  inicioVisto,
  recordarInicio,
  recordarPerfil,
  VIGENCIA_INICIO_MS,
} from './descargas';

/** T-116 (#525): lo último que vio en Inicio queda en el equipo hasta que cierra sesión. */
describe('Lo último visto en Inicio', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await recordarPerfil({ id: 'norma' });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('cada parte se guarda por separado y solo la ve su dueño (RN-SEG-08)', () => {
    recordarInicio('norma', 'principal', { a: 1 });
    recordarInicio('norma', 'logros', { b: 2 });
    expect(inicioVisto('norma', 'principal')).toEqual({ a: 1 });
    expect(inicioVisto('norma', 'logros')).toEqual({ b: 2 });
    expect(inicioVisto('rosa', 'principal')).toBeNull();
  });

  it('CP-PRO-24: se borra al cerrar sesión y una respuesta tardía no lo vuelve a guardar', async () => {
    recordarInicio('norma', 'principal', { a: 1 });
    await borrarDatosSinConexion();
    expect(inicioVisto('norma', 'principal')).toBeNull();
    recordarInicio('norma', 'principal', { a: 2 });
    expect(window.localStorage.getItem('novit-inicio-visto')).toBeNull();
  });

  it('vence a los 7 días', () => {
    vi.useFakeTimers();
    recordarInicio('norma', 'principal', { a: 1 });
    vi.advanceTimersByTime(VIGENCIA_INICIO_MS + 1);
    expect(inicioVisto('norma', 'principal')).toBeNull();
  });
});
