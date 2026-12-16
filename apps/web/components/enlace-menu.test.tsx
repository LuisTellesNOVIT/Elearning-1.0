/** Bug #400: el menú no precarga rutas en conexiones lentas ni mientras la página carga. */
import { describe, expect, it } from 'vitest';
import { conexionLenta } from './enlace-menu';

describe('#400 precarga de los enlaces del menú', () => {
  it('no precarga en 3G, 2G ni con el ahorro de datos', () => {
    expect(conexionLenta({ effectiveType: '3g' })).toBe(true);
    expect(conexionLenta({ effectiveType: '2g' })).toBe(true);
    expect(conexionLenta({ effectiveType: 'slow-2g' })).toBe(true);
    expect(conexionLenta({ effectiveType: '4g', saveData: true })).toBe(true);
  });

  it('precarga en 4G y en navegadores sin Network Information API (Safari, Firefox)', () => {
    expect(conexionLenta({ effectiveType: '4g' })).toBe(false);
    expect(conexionLenta(undefined)).toBe(false);
  });
});
