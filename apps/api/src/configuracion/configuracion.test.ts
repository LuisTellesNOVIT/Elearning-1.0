import { describe, expect, it } from 'vitest';
import { codigosFijosActivos } from '../acceso/criptografia.js';
import { advertenciasConfiguracion, cargarConfiguracion } from './configuracion.js';

describe('Configuración de la API', () => {
  it('usa valores locales por defecto', () => {
    const c = cargarConfiguracion({});
    expect(c.APP_ENTORNO).toBe('local');
    expect(c.puerto).toBe(4000);
    expect(c.COLAS_DRIVER).toBe('local');
    expect(c.ARCHIVOS_DRIVER).toBe('local');
    expect(c.CORREO_DRIVER).toBe('local');
    expect(c.CORREO_PRUEBAS).toBeUndefined();
    // HU-S03: en local y en CI el captcha es el de prueba.
    expect(c.CAPTCHA_DRIVER).toBe('prueba');
  });

  it('CODIGOS_FIJOS=1 se acepta en local y se rechaza en producción', () => {
    expect(() => cargarConfiguracion({ CODIGOS_FIJOS: '1' })).not.toThrow();
    expect(() => cargarConfiguracion({ CODIGOS_FIJOS: '1', APP_ENTORNO: 'produccion' })).toThrow(
      'CODIGOS_FIJOS=1 no se permite en producción.',
    );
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

  it('#139 · calidad M3 (#93): la sesión de pruebas por cabecera ya no existe en ningún entorno', () => {
    for (const APP_ENTORNO of ['local', 'pruebas'] as const) {
      const config = cargarConfiguracion({ APP_ENTORNO, SESION_PRUEBAS: 'habilitada' });
      expect(config).not.toHaveProperty('SESION_PRUEBAS');
    }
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

    it('calidad: en pruebas con CODIGOS_FIJOS=1 el correo puede quedar sin envío, en /tmp', () => {
      const base = { VERCEL: '1', APP_ENTORNO: 'pruebas', ...remotos, CODIGOS_FIJOS: '1' };
      const c = cargarConfiguracion({ ...base, CORREO_DRIVER: 'local' });
      expect(c.CORREO_DRIVER).toBe('local');
      expect(c.CORREO_LOCAL_DIRECTORIO).toBe('/tmp/correos');
      expect(() =>
        cargarConfiguracion({ ...base, APP_ENTORNO: 'produccion', CORREO_DRIVER: 'local' }),
      ).toThrow(/CORREO_DRIVER/);
    });

    it('HU-S03 · RN-LEA-01: el captcha de prueba no se permite en Vercel; por omisión, Turnstile', () => {
      const base = { VERCEL: '1', APP_ENTORNO: 'pruebas', ...remotos };
      expect(() => cargarConfiguracion({ ...base, CAPTCHA_DRIVER: 'prueba' })).toThrow(
        /CAPTCHA_DRIVER: En Vercel CAPTCHA_DRIVER no puede ser «prueba»/,
      );
      expect(cargarConfiguracion(base).CAPTCHA_DRIVER).toBe('turnstile');
    });

    describe('T-52 (#366, calidad B4): despliegue de producción de Vercel con APP_ENTORNO=pruebas', () => {
      // Hoy es el ambiente de calidad de NOVIT (novit-learning.vercel.app): debe seguir arrancando.
      const calidad = {
        VERCEL: '1',
        VERCEL_ENV: 'production',
        APP_ENTORNO: 'pruebas',
        ...remotos,
        CODIGOS_FIJOS: '1',
        CORREO_DRIVER: 'local',
      };

      it('arranca igual que antes: códigos fijos y correo sin envío aceptados', () => {
        const c = cargarConfiguracion(calidad);
        expect(c.VERCEL_ENV).toBe('production');
        expect(c.CODIGOS_FIJOS).toBe('1');
        expect(c.CORREO_DRIVER).toBe('local');
        expect(codigosFijosActivos(calidad)).toBe(true);
      });

      it('advierte en el arranque que los códigos fijos están activos y qué cambiar antes del lanzamiento', () => {
        const advertencias = advertenciasConfiguracion(cargarConfiguracion(calidad));
        expect(advertencias).toEqual([
          'Ambiente de pruebas en el despliegue de producción de Vercel: códigos fijos activos (000000). Antes del lanzamiento real define APP_ENTORNO=produccion y quita CODIGOS_FIJOS.',
          'Ambiente de pruebas en el despliegue de producción de Vercel: los correos no se envían (CORREO_DRIVER=local).',
        ]);
      });

      it('sin códigos fijos ni correo local igual advierte que es un ambiente de pruebas', () => {
        const c = cargarConfiguracion({
          ...calidad,
          CODIGOS_FIJOS: undefined,
          CORREO_DRIVER: 'resend',
        });
        expect(advertenciasConfiguracion(c)).toEqual([
          'Ambiente de pruebas en el despliegue de producción de Vercel (APP_ENTORNO=pruebas). Antes del lanzamiento real define APP_ENTORNO=produccion y quita CODIGOS_FIJOS.',
        ]);
      });

      it('no advierte en una vista previa, en local ni con APP_ENTORNO=produccion', () => {
        expect(
          advertenciasConfiguracion(cargarConfiguracion({ ...calidad, VERCEL_ENV: 'preview' })),
        ).toEqual([]);
        expect(advertenciasConfiguracion(cargarConfiguracion({ CODIGOS_FIJOS: '1' }))).toEqual([]);
        expect(
          advertenciasConfiguracion(
            cargarConfiguracion({
              ...calidad,
              APP_ENTORNO: 'produccion',
              CODIGOS_FIJOS: undefined,
              CORREO_DRIVER: 'resend',
            }),
          ),
        ).toEqual([]);
      });

      it('con APP_ENTORNO=produccion sigue rechazando los códigos fijos y el correo local', () => {
        expect(() => cargarConfiguracion({ ...calidad, APP_ENTORNO: 'produccion' })).toThrow(
          /CODIGOS_FIJOS=1 no se permite en producción[\s\S]*CORREO_DRIVER/,
        );
        expect(codigosFijosActivos({ ...calidad, APP_ENTORNO: 'produccion' })).toBe(false);
      });
    });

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

describe('Proveedor OIDC simulado de la e2e (T-56 #375)', () => {
  const simulado = 'http://localhost:4610';
  const remotos = {
    COLAS_DRIVER: 'vercel',
    ARCHIVOS_DRIVER: 'vercel',
    CORREO_DRIVER: 'resend',
    JWT_SECRETO: 'j'.repeat(32),
    TOTP_CLAVE_CIFRADO: 't'.repeat(32),
  };
  const rechazo = /SSO_OIDC_SIMULADO_URL: SSO_OIDC_SIMULADO_URL solo se permite en la e2e/;

  it('se acepta en local con una URL de localhost', () => {
    expect(cargarConfiguracion({ SSO_OIDC_SIMULADO_URL: simulado }).SSO_OIDC_SIMULADO_URL).toBe(
      simulado,
    );
    expect(
      cargarConfiguracion({ APP_ENTORNO: 'local', SSO_OIDC_SIMULADO_URL: 'http://127.0.0.1:4610' })
        .SSO_OIDC_SIMULADO_URL,
    ).toBe('http://127.0.0.1:4610');
    expect(cargarConfiguracion({}).SSO_OIDC_SIMULADO_URL).toBeUndefined();
  });

  it('nunca en el ambiente de calidad de Vercel (Production con APP_ENTORNO=pruebas)', () => {
    expect(() =>
      cargarConfiguracion({
        VERCEL: '1',
        VERCEL_ENV: 'production',
        APP_ENTORNO: 'pruebas',
        CODIGOS_FIJOS: '1',
        ...remotos,
        SSO_OIDC_SIMULADO_URL: simulado,
      }),
    ).toThrow(rechazo);
  });

  it('nunca en producción, en una vista previa de Vercel ni con APP_ENTORNO=pruebas', () => {
    for (const entorno of [
      { APP_ENTORNO: 'produccion', ...remotos },
      { VERCEL: '1', VERCEL_ENV: 'preview', APP_ENTORNO: 'pruebas', ...remotos },
      { VERCEL: '1', APP_ENTORNO: 'produccion', ...remotos },
      { APP_ENTORNO: 'pruebas' },
    ]) {
      expect(() => cargarConfiguracion({ ...entorno, SSO_OIDC_SIMULADO_URL: simulado })).toThrow(
        rechazo,
      );
    }
  });

  it('solo apunta a localhost por http', () => {
    for (const url of [
      'https://login.simulado.test',
      'http://10.0.0.5:4610',
      'https://localhost',
    ]) {
      expect(() => cargarConfiguracion({ SSO_OIDC_SIMULADO_URL: url })).toThrow(rechazo);
    }
    expect(() => cargarConfiguracion({ SSO_OIDC_SIMULADO_URL: 'no-es-url' })).toThrow(
      /SSO_OIDC_SIMULADO_URL debe ser una URL/,
    );
  });
});
