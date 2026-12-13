import { describe, expect, it, vi } from 'vitest';
import {
  CARPETA_PAQUETE,
  COMANDO_MIGRACION,
  ErrorMigracion,
  hostBase,
  migrarDespliegue,
  planificarMigracion,
} from './migracion-despliegue.js';

const PRINCIPAL = 'ep-principal-123.us-east-1.aws.neon.tech';
const RAMA_PR = 'ep-rama-pr-456.us-east-1.aws.neon.tech';
const url = (host: string) => `postgresql://usuario:clave-secreta@${host}/novit?sslmode=require`;

const base = { BASE_DATOS_HOST_PRINCIPAL: PRINCIPAL };

describe('Migraciones en el despliegue de Vercel (#55)', () => {
  it('fuera de Vercel no migra (local y CI)', () => {
    for (const VERCEL_ENV of [undefined, '', 'development']) {
      expect(
        planificarMigracion({ ...base, VERCEL_ENV, DATABASE_URL: url(RAMA_PR) }),
      ).toMatchObject({
        accion: 'omitir',
      });
    }
  });

  it('en una vista previa usa la URL directa de la rama del PR que da la integración de Neon', () => {
    const plan = planificarMigracion({
      ...base,
      VERCEL_ENV: 'preview',
      DATABASE_URL: url('ep-rama-pr-456-pooler.us-east-1.aws.neon.tech'),
      DATABASE_URL_UNPOOLED: url(RAMA_PR),
    });
    expect(plan).toEqual({
      accion: 'aplicar',
      ambiente: 'preview',
      origen: 'DATABASE_URL_UNPOOLED',
      url: url(RAMA_PR),
      host: RAMA_PR,
    });
  });

  it('sin DATABASE_URL_UNPOOLED usa DATABASE_URL si es directa', () => {
    const plan = planificarMigracion({
      ...base,
      VERCEL_ENV: 'production',
      DATABASE_URL: url(PRINCIPAL),
    });
    expect(plan).toMatchObject({ accion: 'aplicar', origen: 'DATABASE_URL', host: PRINCIPAL });
  });

  it('rechaza el pooler de Neon', () => {
    expect(() =>
      planificarMigracion({
        ...base,
        VERCEL_ENV: 'production',
        DATABASE_URL: url('ep-principal-123-pooler.us-east-1.aws.neon.tech'),
      }),
    ).toThrow(/conexión directa/);
  });

  it('nunca migra con el rol de la API: necesita la URL del dueño (#142)', () => {
    const delApi = (host: string) => `postgresql://NOVIT_API:clave-secreta@${host}/novit`;
    // Sin DATABASE_URL_UNPOOLED se caería en DATABASE_URL, que ya es la de la API.
    for (const entorno of [
      { DATABASE_URL: delApi(PRINCIPAL) },
      { DATABASE_URL: url(PRINCIPAL), DATABASE_URL_UNPOOLED: delApi(PRINCIPAL) },
    ]) {
      let error: unknown;
      try {
        planificarMigracion({ ...base, VERCEL_ENV: 'production', ...entorno });
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ErrorMigracion);
      expect((error as Error).message).toMatch(/rol de la API \(novit_api\)/);
      expect((error as Error).message).not.toContain('clave-secreta');
    }
    // Con la URL directa del dueño en DATABASE_URL_UNPOOLED migra aunque la API use novit_api.
    expect(
      planificarMigracion({
        ...base,
        VERCEL_ENV: 'production',
        DATABASE_URL: delApi('ep-principal-123-pooler.us-east-1.aws.neon.tech'),
        DATABASE_URL_UNPOOLED: url(PRINCIPAL),
      }),
    ).toMatchObject({ accion: 'aplicar', origen: 'DATABASE_URL_UNPOOLED', host: PRINCIPAL });
  });

  it('una vista previa no puede migrar la rama principal (sin ramas por PR)', () => {
    expect(() =>
      planificarMigracion({
        ...base,
        VERCEL_ENV: 'preview',
        DATABASE_URL_UNPOOLED: url(PRINCIPAL),
      }),
    ).toThrow(/rama principal de Neon/);
    // También si BASE_DATOS_HOST_PRINCIPAL se copió con «-pooler» o en mayúsculas.
    expect(() =>
      planificarMigracion({
        BASE_DATOS_HOST_PRINCIPAL: 'EP-PRINCIPAL-123-pooler.us-east-1.aws.neon.tech',
        VERCEL_ENV: 'preview',
        DATABASE_URL_UNPOOLED: url(PRINCIPAL),
      }),
    ).toThrow(ErrorMigracion);
  });

  it('producción solo migra la rama principal', () => {
    expect(() =>
      planificarMigracion({
        ...base,
        VERCEL_ENV: 'production',
        DATABASE_URL_UNPOOLED: url(RAMA_PR),
      }),
    ).toThrow(/no es la rama principal/);
  });

  it('exige BASE_DATOS_HOST_PRINCIPAL y una URL válida', () => {
    expect(() =>
      planificarMigracion({ VERCEL_ENV: 'preview', DATABASE_URL_UNPOOLED: url(RAMA_PR) }),
    ).toThrow(/BASE_DATOS_HOST_PRINCIPAL/);
    expect(() => planificarMigracion({ ...base, VERCEL_ENV: 'preview' })).toThrow(
      /Falta DATABASE_URL_UNPOOLED/,
    );
    expect(() =>
      planificarMigracion({ ...base, VERCEL_ENV: 'preview', DATABASE_URL: 'mysql://x@y/z' }),
    ).toThrow(/postgresql/);
  });

  it('hostBase quita «-pooler» y normaliza', () => {
    expect(hostBase('EP-A-1-pooler.us-east-1.aws.neon.tech')).toBe(
      'ep-a-1.us-east-1.aws.neon.tech',
    );
  });

  it('ejecuta solo prisma migrate deploy, sin semilla, con la URL directa y sin registrarla', () => {
    const ejecutar = vi.fn(() => ({ status: 0, error: undefined }));
    const registros: string[] = [];
    const codigo = migrarDespliegue(
      {
        ...base,
        VERCEL_ENV: 'preview',
        DATABASE_URL: url('ep-rama-pr-456-pooler.us-east-1.aws.neon.tech'),
        DATABASE_URL_UNPOOLED: url(RAMA_PR),
      },
      ejecutar,
      (m) => registros.push(m),
    );
    expect(codigo).toBe(0);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(ejecutar).toHaveBeenCalledWith(
      'pnpm',
      ['exec', 'prisma', 'migrate', 'deploy'],
      expect.objectContaining({
        cwd: CARPETA_PAQUETE,
        env: expect.objectContaining({ DATABASE_URL: url(RAMA_PR) }) as unknown,
      }),
    );
    expect(COMANDO_MIGRACION.join(' ')).not.toMatch(/seed|semilla|reset/);
    expect(registros.join('\n')).toContain(RAMA_PR);
    expect(registros.join('\n')).not.toContain('clave-secreta');
  });

  it('falla el build si prisma falla o la configuración es inválida', () => {
    const registrar = vi.fn();
    expect(
      migrarDespliegue(
        { ...base, VERCEL_ENV: 'production', DATABASE_URL: url(PRINCIPAL) },
        () => ({ status: 1, error: undefined }),
        registrar,
      ),
    ).toBe(1);
    const ejecutar = vi.fn(() => ({ status: 0, error: undefined }));
    expect(
      migrarDespliegue(
        { ...base, VERCEL_ENV: 'preview', DATABASE_URL: url(PRINCIPAL) },
        ejecutar,
        registrar,
      ),
    ).toBe(1);
    expect(ejecutar).not.toHaveBeenCalled();
  });

  it('fuera de Vercel termina bien sin ejecutar nada', () => {
    const ejecutar = vi.fn(() => ({ status: 0, error: undefined }));
    expect(migrarDespliegue({ DATABASE_URL: url(RAMA_PR) }, ejecutar, vi.fn())).toBe(0);
    expect(ejecutar).not.toHaveBeenCalled();
  });
});
