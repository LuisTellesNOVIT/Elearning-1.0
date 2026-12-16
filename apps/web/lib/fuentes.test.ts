/** Bug #400: Roboto no compite con el JavaScript en la primera visita en 3G. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activarFuentes,
  CLASE_FUENTES,
  CSS_FUENTES,
  FAMILIA_RESPALDO,
  GUION_FUENTES,
} from './fuentes';

function ejecutar(conexion?: { effectiveType?: string; saveData?: boolean }) {
  vi.stubGlobal('navigator', { connection: conexion });
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- es el guion del HTML.
  new Function(GUION_FUENTES)();
}

const activas = () => document.documentElement.classList.contains(CLASE_FUENTES);

beforeEach(() => {
  document.documentElement.classList.remove(CLASE_FUENTES);
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('#400 carga de Roboto', () => {
  it('en 3G, 2G o con ahorro de datos, la primera visita espera a que la pantalla responda', () => {
    for (const conexion of [{ effectiveType: '3g' }, { effectiveType: '2g' }, { saveData: true }]) {
      document.documentElement.classList.remove(CLASE_FUENTES);
      ejecutar(conexion);
      expect(activas()).toBe(false);
    }
  });

  it('con buena conexión o sin Network Information API (Safari, Firefox) usa Roboto desde el principio', () => {
    ejecutar({ effectiveType: '4g' });
    expect(activas()).toBe(true);
    document.documentElement.classList.remove(CLASE_FUENTES);
    ejecutar(undefined);
    expect(activas()).toBe(true);
  });

  it('en las visitas siguientes (Roboto ya en la caché) la usa desde el principio aun en 3G', () => {
    activarFuentes();
    expect(activas()).toBe(true);
    document.documentElement.classList.remove(CLASE_FUENTES);
    ejecutar({ effectiveType: '3g' });
    expect(activas()).toBe(true);
  });

  it('mientras espera usa la letra de respaldo de la marca', () => {
    expect(FAMILIA_RESPALDO).toBe("'Helvetica Neue', Arial, sans-serif");
    expect(CSS_FUENTES).toContain(`html:not(.${CLASE_FUENTES})`);
    expect(CSS_FUENTES).toContain(`--fuente-base: ${FAMILIA_RESPALDO};`);
  });
});
