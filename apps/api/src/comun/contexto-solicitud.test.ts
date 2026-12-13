import { afterEach, describe, expect, it, vi } from 'vitest';
import { conRequestId, obtenerRequestId, requestIdActual } from './contexto-solicitud.js';
import { crearRegistro } from './registro.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('request_id de cada solicitud (#55)', () => {
  it('usa el x-vercel-id de Vercel antes que el x-request-id del cliente', () => {
    expect(
      obtenerRequestId({ 'x-vercel-id': 'gru1::iad1::abc12-1765500000000', 'x-request-id': 'r-1' }),
    ).toBe('gru1::iad1::abc12-1765500000000');
  });

  it('acepta el x-request-id del cliente si es válido', () => {
    expect(obtenerRequestId({ 'x-request-id': 'web-7f3a.1' })).toBe('web-7f3a.1');
  });

  it.each([
    ['con salto de línea', 'abc\nERROR falso'],
    ['con espacios', 'uno dos'],
    ['demasiado largo', 'a'.repeat(129)],
    ['vacío', ''],
  ])('reemplaza un id %s por un UUID nuevo', (_caso, valor) => {
    expect(obtenerRequestId({ 'x-request-id': valor })).toMatch(UUID);
  });

  it('sin cabeceras genera un UUID', () => {
    expect(obtenerRequestId({})).toMatch(UUID);
  });

  it('el request_id solo existe dentro de la solicitud', () => {
    expect(requestIdActual()).toBeUndefined();
    conRequestId('sol-1', () => {
      expect(requestIdActual()).toBe('sol-1');
    });
    expect(requestIdActual()).toBeUndefined();
  });
});

describe('Registro de la API con request_id (#55)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fuera de local escribe JSON con el request_id de la solicitud', () => {
    const salida = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const registro = crearRegistro('pruebas');
    conRequestId('sol-json-1', () => {
      registro.log('Matrícula procesada', 'Prueba');
    });
    const linea = String(salida.mock.calls.at(-1)?.[0]);
    expect(JSON.parse(linea)).toMatchObject({
      level: 'log',
      message: 'Matrícula procesada',
      context: 'Prueba',
      request_id: 'sol-json-1',
    });
  });

  it('fuera de una solicitud no agrega request_id', () => {
    const salida = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    crearRegistro('pruebas').log('Arranque', 'Prueba');
    const linea = String(salida.mock.calls.at(-1)?.[0]);
    expect(JSON.parse(linea)).not.toHaveProperty('request_id');
  });

  it('en local escribe texto con request_id=…', () => {
    const salida = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    conRequestId('sol-texto-1', () => {
      crearRegistro('local').log('Hola', 'Prueba');
    });
    expect(String(salida.mock.calls.at(-1)?.[0])).toContain('request_id=sol-texto-1');
  });

  it('en producción no registra el nivel debug', () => {
    const salida = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    crearRegistro('produccion').debug('detalle', 'Prueba');
    expect(salida).not.toHaveBeenCalled();
  });
});
