import { describe, expect, it } from 'vitest';
import {
  esRangoTrabajadores,
  ETIQUETAS_RANGO_TRABAJADORES,
  RANGOS_TRABAJADORES,
  rangoTrabajadores,
} from '../index.js';

describe('RN-LEA-01 · rango de trabajadores del lead (05, rango_trabajadores)', () => {
  it('RN-LEA-01: los 5 valores de la base con su etiqueta', () => {
    expect(RANGOS_TRABAJADORES).toEqual(['1_10', '11_50', '51_200', '201_500', 'mas_500']);
    expect(Object.keys(ETIQUETAS_RANGO_TRABAJADORES)).toEqual([...RANGOS_TRABAJADORES]);
    expect(ETIQUETAS_RANGO_TRABAJADORES.mas_500).toBe('Más de 500');
  });

  it('RN-LEA-01: cada cantidad cae en su rango, con los extremos incluidos', () => {
    expect(rangoTrabajadores(1)).toBe('1_10');
    expect(rangoTrabajadores(10)).toBe('1_10');
    expect(rangoTrabajadores(11)).toBe('11_50');
    expect(rangoTrabajadores(200)).toBe('51_200');
    expect(rangoTrabajadores(201)).toBe('201_500');
    expect(rangoTrabajadores(501)).toBe('mas_500');
    expect(rangoTrabajadores(0)).toBeNull();
    expect(rangoTrabajadores(2.5)).toBeNull();
  });

  it('RN-LEA-01: solo acepta los valores del enum', () => {
    expect(esRangoTrabajadores('51_200')).toBe(true);
    expect(esRangoTrabajadores('51-200')).toBe(false);
    expect(esRangoTrabajadores(50)).toBe(false);
  });
});
