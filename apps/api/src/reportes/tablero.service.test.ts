import { describe, expect, it } from 'vitest';
import { aprobacionesDelMes } from './tablero.service.js';

describe('Cursos aprobados del mes (T-169 #617)', () => {
  it('cuenta el mes de la fecha de corte y el anterior, también en enero', () => {
    const a = (dia: string) => ({ emitido_en: new Date(`${dia}T00:00:00Z`), duracion_min: 26 });
    expect(
      aprobacionesDelMes(
        [a('2027-01-02'), a('2027-01-01'), a('2026-12-31'), a('2026-11-30'), a('2026-01-05')],
        new Date('2027-01-04T00:00:00Z'),
      ),
    ).toEqual({ mes: 2, mes_anterior: 1, horas_mes: 0.9 });
  });
});
