import { describe, expect, it } from 'vitest';
import { textoUltimoAcceso } from './ultimo-acceso';

// T-77 (#422), P-175 (#424): «Último acceso» con el día de Lima (UTC−5).
describe('«Último acceso» (T-77 #422)', () => {
  // 16/12/2026, 08:30 en Lima.
  const ahora = new Date('2026-12-16T13:30:00Z');

  it('sin acceso: «Nunca»', () => {
    expect(textoUltimoAcceso(null, ahora)).toBe('Nunca');
  });

  it('el mismo día de Lima: «hoy, HH:MM»', () => {
    expect(textoUltimoAcceso('2026-12-16T14:12:00Z', ahora)).toBe('hoy, 09:12');
    // 00:10 de Lima del 16 (05:10 UTC) sigue siendo hoy.
    expect(textoUltimoAcceso('2026-12-16T05:10:00Z', ahora)).toBe('hoy, 00:10');
  });

  it('el día anterior en Lima: «ayer, HH:MM», aunque en UTC ya sea el mismo día', () => {
    // 15/12 a las 23:03 en Lima = 16/12 04:03 UTC.
    expect(textoUltimoAcceso('2026-12-16T04:03:00Z', ahora)).toBe('ayer, 23:03');
    expect(textoUltimoAcceso('2026-12-15T23:03:00Z', ahora)).toBe('ayer, 18:03');
  });

  it('de 2 a 30 días: «hace N días»', () => {
    expect(textoUltimoAcceso('2026-12-07T15:00:00Z', ahora)).toBe('hace 9 días');
    expect(textoUltimoAcceso('2026-11-16T15:00:00Z', ahora)).toBe('hace 30 días');
  });

  it('desde los 31 días: la fecha corta', () => {
    const texto = textoUltimoAcceso('2026-11-03T15:00:00Z', ahora);
    expect(texto).toMatch(/^3 nov\.? 2026$/);
  });
});
