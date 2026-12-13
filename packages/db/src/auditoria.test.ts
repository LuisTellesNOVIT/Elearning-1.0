import { describe, expect, it, vi } from 'vitest';
import {
  type ClienteAuditoria,
  esClaveSensible,
  normalizarIp,
  prepararRegistroAuditoria,
  quitarDatosSensibles,
  registrarAuditoria,
  VALOR_OMITIDO,
} from './auditoria.js';

// Registro de auditoría de acciones sensibles (#53, RN-SEG-12). La parte de la base (solo inserción
// y segunda barrera contra secretos) está en auditoria.integracion.test.ts.

describe('RN-SEG-12 · campos sensibles', () => {
  it.each([
    'password',
    'password_hash',
    'passwordHash',
    'contrasena_actual',
    'contraseña',
    'pin',
    'pin_hash',
    'totp_secreto',
    'secretos_cifrados',
    'client_secret',
    'codigos_recuperacion',
    'codigo_verificacion',
    'codigo_hash',
    'refresh_hash',
    'token',
    'token_hash',
    'refreshToken',
    'otp',
    'otp_hash',
    'api_key',
    'apiKey',
    'x-api-key',
    'Authorization',
    'cookie',
  ])('%s es sensible', (clave) => {
    expect(esClaveSensible(clave)).toBe(true);
  });

  it.each([
    'codigo',
    'clave',
    'hash_contenido',
    'hash_verificacion',
    'huella',
    'nro_documento',
    'email',
    'roles',
    'opinion',
    'spinner',
    'tokens_usados',
  ])('%s no es sensible', (clave) => {
    expect(esClaveSensible(clave)).toBe(false);
  });
});

describe('RN-SEG-12 · no guarda contraseñas, códigos ni secretos', () => {
  it('omite el valor de los campos sensibles en cualquier nivel, también dentro de listas', () => {
    expect(
      quitarDatosSensibles({
        email: 'rosa.quispe@andina.pe',
        password_hash: '$argon2id$v=19$m=65536',
        perfil: { pin: '123456', nombres: 'Rosa' },
        sesiones: [{ refresh_hash: 'abc', ip: '190.12.34.56' }],
        integracion: { config: { remitente: 'escuela@feseguros.pe' }, secretos_cifrados: { k: 1 } },
        codigos_recuperacion: ['11111111', '22222222'],
      }),
    ).toEqual({
      email: 'rosa.quispe@andina.pe',
      password_hash: VALOR_OMITIDO,
      perfil: { pin: VALOR_OMITIDO, nombres: 'Rosa' },
      sesiones: [{ refresh_hash: VALOR_OMITIDO, ip: '190.12.34.56' }],
      integracion: {
        config: { remitente: 'escuela@feseguros.pe' },
        secretos_cifrados: VALOR_OMITIDO,
      },
      codigos_recuperacion: VALOR_OMITIDO,
    });
  });

  it('conserva nulos y booleanos de campos sensibles: no contienen secretos', () => {
    expect(
      quitarDatosSensibles({ pin_hash: null, debe_cambiar_password: true, totp_secreto: false }),
    ).toEqual({ pin_hash: null, debe_cambiar_password: true, totp_secreto: false });
  });

  it('no modifica el objeto original', () => {
    const original = { password: 'Lima2026', nombres: 'Rosa' };
    quitarDatosSensibles(original);
    expect(original).toEqual({ password: 'Lima2026', nombres: 'Rosa' });
  });

  it('convierte fechas y bigint, y descarta undefined y funciones', () => {
    expect(
      quitarDatosSensibles({
        fecha: new Date('2026-12-12T15:00:00.000Z'),
        filas: 5000n,
        nada: undefined,
        f: () => 1,
      }),
    ).toEqual({ fecha: '2026-12-12T15:00:00.000Z', filas: '5000', f: null });
    expect(quitarDatosSensibles(undefined)).toBeNull();
    expect(quitarDatosSensibles(null)).toBeNull();
  });
});

describe('RN-SEG-12 · IP de la acción', () => {
  it.each([
    ['190.12.34.56', '190.12.34.56'],
    ['::ffff:190.12.34.56', '190.12.34.56'],
    ['2001:db8::7', '2001:db8::7'],
    [' 10.0.0.1 ', '10.0.0.1'],
    ['no-es-ip', null],
    ['190.12.34.56, 10.0.0.1', null],
    ['', null],
    [null, null],
    [undefined, null],
  ])('%s → %s', (entrada, esperada) => {
    expect(normalizarIp(entrada)).toBe(esperada);
  });
});

describe('RN-SEG-12 · registro de auditoría', () => {
  it('registra actor, empresa, acción, entidad, antes, después e IP', async () => {
    const create = vi.fn().mockResolvedValue({});
    const cliente: ClienteAuditoria = { registroAuditoria: { create } };
    await registrarAuditoria(cliente, {
      accion: 'usuario.cambiar_rol',
      entidad: 'usuario',
      entidad_id: '00000000-0000-4000-8000-0000000000b1',
      usuario_id: '00000000-0000-4000-8000-0000000000b2',
      empresa_id: '00000000-0000-4000-8000-0000000000a1',
      antes: { roles: ['trabajador'] },
      despues: { roles: ['trabajador', 'supervisor'] },
      ip: '::ffff:190.12.34.56',
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        accion: 'usuario.cambiar_rol',
        entidad: 'usuario',
        entidad_id: '00000000-0000-4000-8000-0000000000b1',
        usuario_id: '00000000-0000-4000-8000-0000000000b2',
        empresa_id: '00000000-0000-4000-8000-0000000000a1',
        antes: { roles: ['trabajador'] },
        despues: { roles: ['trabajador', 'supervisor'] },
        ip: '190.12.34.56',
      },
    });
  });

  it('sin antes ni después deja esas columnas nulas', () => {
    expect(prepararRegistroAuditoria({ accion: 'login', entidad: 'usuario' })).toEqual({
      accion: 'login',
      entidad: 'usuario',
      entidad_id: null,
      usuario_id: null,
      empresa_id: null,
      ip: null,
    });
  });

  it('rechaza acción o entidad vacías o más largas que la columna', () => {
    expect(() => prepararRegistroAuditoria({ accion: ' ', entidad: 'usuario' })).toThrow(
      RangeError,
    );
    expect(() => prepararRegistroAuditoria({ accion: 'a'.repeat(61), entidad: 'usuario' })).toThrow(
      /1 a 60/,
    );
    expect(() => prepararRegistroAuditoria({ accion: 'login', entidad: 'e'.repeat(41) })).toThrow(
      /1 a 40/,
    );
    expect(() =>
      prepararRegistroAuditoria({ accion: 'a'.repeat(60), entidad: 'e'.repeat(40) }),
    ).not.toThrow();
  });

  it('propaga el error de la base: la acción y su registro se deshacen juntos', async () => {
    const cliente: ClienteAuditoria = {
      registroAuditoria: { create: vi.fn().mockRejectedValue(new Error('sin conexión')) },
    };
    await expect(
      registrarAuditoria(cliente, { accion: 'login', entidad: 'usuario' }),
    ).rejects.toThrow('sin conexión');
  });
});
