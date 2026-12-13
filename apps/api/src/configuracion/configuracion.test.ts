import { describe, expect, it } from 'vitest';
import { cargarConfiguracion } from './configuracion.js';

describe('Configuración de la API', () => {
  it('usa valores locales por defecto', () => {
    const c = cargarConfiguracion({});
    expect(c.APP_ENTORNO).toBe('local');
    expect(c.puerto).toBe(4000);
    expect(c.COLAS_DRIVER).toBe('local');
    expect(c.ARCHIVOS_DRIVER).toBe('local');
    expect(c.CORREO_DRIVER).toBe('local');
    expect(c.CORREO_PRUEBAS).toBeUndefined();
  });

  it('PORT (Vercel) tiene prioridad sobre API_PUERTO', () => {
    expect(cargarConfiguracion({ PORT: '8080', API_PUERTO: '4000' }).puerto).toBe(8080);
  });

  it('CORREO_PRUEBAS vacío equivale a no definido y se normaliza a minúsculas', () => {
    expect(cargarConfiguracion({ CORREO_PRUEBAS: '' }).CORREO_PRUEBAS).toBeUndefined();
    expect(cargarConfiguracion({ CORREO_PRUEBAS: 'Buzon@Novit.test' }).CORREO_PRUEBAS).toBe(
      'buzon@novit.test',
    );
  });

  it('rechaza un CORREO_PRUEBAS inválido con mensaje en español', () => {
    expect(() => cargarConfiguracion({ CORREO_PRUEBAS: 'no-es-correo' })).toThrow(
      /CORREO_PRUEBAS debe ser un correo válido/,
    );
  });

  it('la sesión de pruebas está deshabilitada por defecto y nunca se permite en producción ni en Vercel (#60)', () => {
    expect(cargarConfiguracion({}).SESION_PRUEBAS).toBe('deshabilitada');
    expect(cargarConfiguracion({ SESION_PRUEBAS: 'habilitada' }).SESION_PRUEBAS).toBe('habilitada');
    expect(() =>
      cargarConfiguracion({
        APP_ENTORNO: 'produccion',
        SESION_PRUEBAS: 'habilitada',
        COLAS_DRIVER: 'vercel',
        ARCHIVOS_DRIVER: 'vercel',
        CORREO_DRIVER: 'resend',
      }),
    ).toThrow(/SESION_PRUEBAS: La sesión de pruebas solo se permite en local/);
    expect(() =>
      cargarConfiguracion({
        VERCEL: '1',
        APP_ENTORNO: 'pruebas',
        SESION_PRUEBAS: 'habilitada',
        COLAS_DRIVER: 'vercel',
        ARCHIVOS_DRIVER: 'vercel',
        CORREO_DRIVER: 'resend',
      }),
    ).toThrow(/SESION_PRUEBAS/);
  });

  it('en producción no permite drivers locales', () => {
    expect(() => cargarConfiguracion({ APP_ENTORNO: 'produccion' })).toThrow(
      /En producción COLAS_DRIVER no puede ser «local»/,
    );
  });

  describe('en Vercel', () => {
    const remotos = {
      COLAS_DRIVER: 'vercel',
      ARCHIVOS_DRIVER: 'vercel',
      CORREO_DRIVER: 'resend',
      JWT_SECRETO: 'j'.repeat(32),
      TOTP_CLAVE_CIFRADO: 't'.repeat(32),
    };

    it.each(['JWT_SECRETO', 'TOTP_CLAVE_CIFRADO'])('exige %s (RN-SEG-09, #59)', (variable) => {
      const base = { VERCEL: '1', APP_ENTORNO: 'pruebas', ...remotos };
      expect(() => cargarConfiguracion({ ...base, [variable]: undefined })).toThrow(
        new RegExp(`- ${variable}: En Vercel ${variable} es obligatorio`),
      );
      expect(() => cargarConfiguracion({ ...base, [variable]: 'corto' })).toThrow(
        new RegExp(`${variable} debe tener al menos 32 caracteres`),
      );
    });

    it('exige APP_ENTORNO explícito', () => {
      expect(() => cargarConfiguracion({ VERCEL: '1', ...remotos })).toThrow(
        /APP_ENTORNO: En Vercel define APP_ENTORNO como «pruebas» o «produccion»/,
      );
    });

    it('rechaza APP_ENTORNO=local', () => {
      expect(() => cargarConfiguracion({ VERCEL: '1', APP_ENTORNO: 'local', ...remotos })).toThrow(
        /APP_ENTORNO: En Vercel define APP_ENTORNO/,
      );
    });

    it.each(['COLAS_DRIVER', 'ARCHIVOS_DRIVER', 'CORREO_DRIVER'])(
      'rechaza %s local en pruebas, por valor o por omisión',
      (variable) => {
        const base = { VERCEL: '1', APP_ENTORNO: 'pruebas', ...remotos };
        const mensaje = new RegExp(`- ${variable}: En Vercel ${variable} no puede ser «local»`);
        expect(() => cargarConfiguracion({ ...base, [variable]: 'local' })).toThrow(mensaje);
        expect(() => cargarConfiguracion({ ...base, [variable]: undefined })).toThrow(mensaje);
      },
    );

    it.each(['pruebas', 'produccion'])('acepta %s con servicios remotos', (entorno) => {
      const c = cargarConfiguracion({ VERCEL: '1', APP_ENTORNO: entorno, ...remotos });
      expect(c.APP_ENTORNO).toBe(entorno);
    });
  });
});

describe('Configuración del SSO y del cifrado (#61)', () => {
  it('RN-INT-02: SECRETOS_CLAVE_CIFRADO debe ser una clave de 32 bytes en base64', () => {
    const clave = Buffer.alloc(32, 7).toString('base64');
    expect(cargarConfiguracion({ SECRETOS_CLAVE_CIFRADO: clave }).SECRETOS_CLAVE_CIFRADO).toBe(
      clave,
    );
    expect(cargarConfiguracion({ SECRETOS_CLAVE_CIFRADO: '' }).SECRETOS_CLAVE_CIFRADO).toBe(
      undefined,
    );
    expect(() => cargarConfiguracion({ SECRETOS_CLAVE_CIFRADO: 'corta' })).toThrow(
      /SECRETOS_CLAVE_CIFRADO debe ser una clave de 32 bytes en base64/,
    );
  });

  it('las credenciales del SSO y la base de datos son opcionales', () => {
    const c = cargarConfiguracion({});
    expect(c.DATABASE_URL).toBeUndefined();
    expect(c.SSO_MICROSOFT_CLIENT_ID).toBeUndefined();
    expect(c.SSO_GOOGLE_CLIENT_SECRET).toBeUndefined();
  });
});
