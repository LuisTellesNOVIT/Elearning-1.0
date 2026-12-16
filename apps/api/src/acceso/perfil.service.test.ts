import { describe, expect, it } from 'vitest';
import { celularDeEntrada, fechaLima, segundosDeEspera } from './perfil.service.js';

// HU-T12 (#89): piezas puras de «Mi perfil». Lo demás se prueba contra PostgreSQL en
// test/perfil.integracion.test.ts (CP-USR-18 a CP-USR-21).

describe('RN-USR-04 · celular de PATCH /me', () => {
  it.each([
    ['912345678', '912345678'],
    ['912 345 678', '912345678'],
    ['+51912345678', '912345678'],
    ['+51 912-345-678', '912345678'],
  ])('«%s» se lee como %s', (entrada, esperado) => {
    expect(celularDeEntrada(entrada)).toBe(esperado);
  });
});

describe('P-155 (#319) · Retry-After del cuarto pedido de la hora', () => {
  const ahora = new Date('2026-12-15T15:00:00.000Z'); // 10:00 de Lima
  it('espera hasta que el primer pedido de la hora sale de la ventana', () => {
    expect(segundosDeEspera(new Date('2026-12-15T14:20:00.000Z'), ahora)).toBe(20 * 60);
  });
  it('nunca menos de 1 segundo', () => {
    expect(segundosDeEspera(new Date('2026-12-15T13:59:59.900Z'), ahora)).toBe(1);
  });
});

describe('Aviso al correo anterior (P-135 #256) · fecha en hora de Lima', () => {
  it('las 00:30 UTC del 16/12 son las 19:30 del 15/12 en Lima', () => {
    expect(fechaLima(new Date('2026-12-16T00:30:00.000Z'))).toBe('15/12/2026 a las 19:30');
  });
  it('medianoche de Lima: 00:05, no 24:05', () => {
    expect(fechaLima(new Date('2026-12-16T05:05:00.000Z'))).toBe('16/12/2026 a las 00:05');
  });
});
