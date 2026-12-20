import { describe, expect, it } from 'vitest';
import { diasDeVigencia, textoVigencia, vigenciaRestante } from './vigencia';

describe('Vigencia de un certificado (Mis certificados)', () => {
  // 20/12/2026, 23:30 en Lima: en UTC ya es 21/12.
  const ahora = Date.parse('2026-12-21T04:30:00Z');

  it('cuenta los días con el día de Lima', () => {
    expect(diasDeVigencia('2026-12-20', ahora)).toBe(0);
    expect(diasDeVigencia('2027-02-01T00:00:00.000Z', ahora)).toBe(43);
    expect(diasDeVigencia('2026-12-02', ahora)).toBe(-18);
  });

  it('lo dice en palabras', () => {
    expect([0, 1, 43, -1, -18].map(textoVigencia)).toEqual([
      'Vence hoy',
      'Queda 1 día',
      'Quedan 43 días',
      'Venció ayer',
      'Venció hace 18 días',
    ]);
  });

  it('la parte que queda va de 0 a 100', () => {
    expect(vigenciaRestante('2026-12-20', '2027-12-20', ahora)).toBe(100);
    expect(vigenciaRestante('2025-12-02', '2026-12-02', ahora)).toBe(0);
    expect(vigenciaRestante('2026-06-20', '2027-06-20', ahora)).toBe(50);
    expect(vigenciaRestante('2026-12-20', '2026-12-20', ahora)).toBe(0);
  });
});
