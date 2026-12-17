import { describe, expect, it } from 'vitest';
import { depurarTexto, depurarValor } from './depurar-registro.js';

// T-61 (#380): los registros y las alertas no llevan correo, celular, documento ni tokens.
describe('depurarTexto (T-61 #380)', () => {
  it('reemplaza correos', () => {
    expect(depurarTexto('No se pudo invitar a rosa.quispe@andina.pe')).toBe(
      'No se pudo invitar a [correo]',
    );
  });

  it('reemplaza celulares de Perú con y sin +51', () => {
    expect(depurarTexto('celular 987654321 y +51 912 345 678')).toBe(
      'celular [celular] y [celular]',
    );
  });

  it('reemplaza DNI y documentos numéricos de 8 a 12 dígitos', () => {
    expect(depurarTexto('DNI 45678912 · CE 001234567 · ruta /v1/activacion/40123456')).toBe(
      'DNI [documento] · CE [documento] · ruta /v1/activacion/[documento]',
    );
  });

  it('reemplaza JWT, Bearer, claves con prefijo y parámetros sensibles', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.firma_de-prueba';
    expect(depurarTexto(`token ${jwt}`)).toBe('token [token]');
    expect(depurarTexto('Authorization: Bearer abc.def-ghi')).toBe('Authorization: Bearer [token]');
    expect(depurarTexto('clave re_123456789abcdef')).toBe('clave [secreto]');
    expect(depurarTexto('/v1/x?token=abc123&password=Secreta1')).toBe(
      '/v1/x?token=[oculto]&password=[oculto]',
    );
    expect(depurarTexto('codigo=123456 y PIN 1234')).toBe('codigo=[oculto] y PIN [oculto]');
  });

  it('reemplaza la clave de una cadena de conexión', () => {
    expect(depurarTexto('postgresql://novit_api:Secreta123@db.neon.tech/app')).toBe(
      'postgresql://[credencial]@db.neon.tech/app',
    );
  });

  it('reemplaza tokens opacos largos y conserva los UUID', () => {
    const token = 'Zk3mQp8vR2xW9yT4uL7nB1cD6eF0gH5jK';
    expect(depurarTexto(`/v1/public/invitacion/${token}`)).toBe('/v1/public/invitacion/[token]');
    const uuid = '0b9b8f3e-6a1c-4f2d-9e7a-3c5d1b2a4f6e';
    expect(depurarTexto(`request_id=${uuid}`)).toBe(`request_id=${uuid}`);
  });

  it('conserva lo que no es dato personal: fechas, horas, montos, ids de Vercel', () => {
    const texto =
      'GET /v1/cursos 200 15 ms · 2026-12-16T10:15:00.000Z · 1,000 filas · lim1::iad1::abcde-1765912345678-0123456789ab';
    expect(depurarTexto(texto)).toBe(texto);
  });

  it('depurarValor depura errores (pila incluida) y objetos anidados', () => {
    const error = new Error('Duplicado: rosa@andina.pe');
    expect(depurarValor(error)).toContain('Error: Duplicado: [correo]');
    expect(depurarValor({ a: ['987654321', { b: 'x@y.pe' }], n: 5 })).toEqual({
      a: ['[celular]', { b: '[correo]' }],
      n: 5,
    });
  });
});
