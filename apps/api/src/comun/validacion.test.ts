import { describe, expect, it } from 'vitest';
import { mensajeEnEspanol } from './validacion.js';

describe('Mensajes de validación en español', () => {
  it.each([
    'correo must be an email',
    'nombre should not be empty',
    'clave is not strong enough',
    'nota is not a valid decimal number.',
    'minimal allowed date for fecha is 2026-01-01',
    'maximal allowed date for fecha is 2026-12-31',
    'an unknown value was passed to the validate function',
  ])('reemplaza el texto por defecto «%s»', (texto) => {
    expect(mensajeEnEspanol('otro', texto)).toBe('El valor no es válido.');
  });

  it('usa un texto propio cuando el cuerpo no es un objeto', () => {
    expect(mensajeEnEspanol('isObject', 'Validation failed (object is expected)')).toBe(
      'Debe ser un objeto.',
    );
  });

  it('respeta el mensaje que define el DTO', () => {
    const propio = 'El DNI debe tener 8 dígitos.';
    expect(mensajeEnEspanol('matches', propio)).toBe(propio);
    expect(mensajeEnEspanol('nestedValidation', propio)).toBe(propio);
  });
});
