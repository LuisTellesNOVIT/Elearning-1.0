import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { ConsultaLeadsDto } from '../leads/leads.dto.js';
import { FiltroResultadosDto } from '../encuestas/encuestas.dto.js';
import { esFechaCalendario } from './fecha-calendario.js';

const errores = (clase: new () => object, valores: Record<string, unknown>) =>
  validateSync(plainToInstance<object, object>(clase, valores)).flatMap((e) =>
    Object.values(e.constraints ?? {}).map((mensaje) => `${e.property}: ${mensaje}`),
  );

describe('#359 · fechas de calendario en los filtros', () => {
  it.each(['2026-12-01', '2024-02-29', '2026-12-31'])('acepta %s', (v) => {
    expect(esFechaCalendario(v)).toBe(true);
  });

  it.each([
    '2026-13-45',
    '2026-00-10',
    '2027-02-30',
    '2026-04-31',
    '2026-1-01',
    '01/12/2026',
    20261201,
  ])('rechaza %s', (v) => {
    expect(esFechaCalendario(v)).toBe(false);
  });

  it('CP-LEA-10 (#359): la bandeja de leads rechaza desde y hasta imposibles con el mensaje del DTO', () => {
    expect(errores(ConsultaLeadsDto, { desde: '2026-13-45', hasta: '2026-00-10' })).toEqual([
      'desde: Usa la fecha con el formato AAAA-MM-DD.',
      'hasta: Usa la fecha con el formato AAAA-MM-DD.',
    ]);
    expect(errores(ConsultaLeadsDto, { desde: '2026-12-01', hasta: '2026-12-31' })).toEqual([]);
  });

  it('RN-ENC (#359): los resultados de encuestas rechazan desde y hasta imposibles', () => {
    expect(errores(FiltroResultadosDto, { desde: '2026-02-30', hasta: '2026-13-01' })).toEqual([
      'desde: Usa el formato AAAA-MM-DD.',
      'hasta: Usa el formato AAAA-MM-DD.',
    ]);
    expect(errores(FiltroResultadosDto, { desde: '2026-07-01' })).toEqual([]);
  });
});
