import { describe, expect, it } from 'vitest';
import { configuracionDePrueba } from '../../test/utilidades.js';
import { AlmacenS3 } from './archivos/almacen-s3.js';
import { AlmacenVercelBlob } from './archivos/almacen-vercel-blob.js';
import { ColasVercel } from './colas/colas-vercel.js';
import { CorreoResend } from './correo/correo-resend.js';
import { crearAlmacenArchivos, crearServicioColas } from './fabricas.js';

// Las implementaciones de Vercel, S3 y Resend no se pueden probar sin cuenta.
// Estas pruebas aseguran que, mal configuradas, fallan al arrancar con un mensaje claro.
describe('Implementaciones remotas: fallan de forma explícita sin credenciales', () => {
  it('Vercel Queues sin OIDC ni entorno Vercel', () => {
    expect(() => new ColasVercel({})).toThrow(/COLAS_DRIVER=vercel requiere/);
    expect(() => crearServicioColas(configuracionDePrueba({ COLAS_DRIVER: 'vercel' }), {})).toThrow(
      /VERCEL_OIDC_TOKEN/,
    );
  });

  it('Vercel Blob sin BLOB_READ_WRITE_TOKEN', () => {
    expect(() => new AlmacenVercelBlob(undefined)).toThrow(/BLOB_READ_WRITE_TOKEN/);
    expect(() =>
      crearAlmacenArchivos(configuracionDePrueba({ ARCHIVOS_DRIVER: 'vercel' })),
    ).toThrow(/ARCHIVOS_DRIVER=vercel requiere/);
  });

  it('S3 sin bucket o con credenciales incompletas', () => {
    expect(() => crearAlmacenArchivos(configuracionDePrueba({ ARCHIVOS_DRIVER: 's3' }))).toThrow(
      /requiere S3_BUCKET/,
    );
    expect(
      () =>
        new AlmacenS3({
          bucket: 'b',
          region: 'us-east-1',
          accessKeyId: 'solo-id',
          forzarRuta: true,
        }),
    ).toThrow(/van juntos/);
  });

  const almacenS3 = (extra: Record<string, string>) =>
    crearAlmacenArchivos(
      configuracionDePrueba({
        ARCHIVOS_DRIVER: 's3',
        S3_BUCKET: 'novit-local',
        S3_ACCESS_KEY_ID: 'id-prueba',
        S3_SECRET_ACCESS_KEY: 'secreto-prueba',
        ...extra,
      }),
    );

  it('S3 configurado firma URLs de 15 minutos sin conectarse', async () => {
    const url = new URL(await almacenS3({}).urlFirmada('pruebas/a.txt'));
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
  });

  it('S3 usa el estilo de Amazon por defecto y rutas solo con S3_FORZAR_RUTA=true', async () => {
    const amazon = new URL(await almacenS3({}).urlFirmada('pruebas/a.txt'));
    expect(amazon.host).toBe('novit-local.s3.us-east-1.amazonaws.com');
    expect(amazon.pathname).toBe('/pruebas/a.txt');

    const endpoint = { S3_ENDPOINT: 'https://s3.ejemplo.test' };
    const virtual = new URL(await almacenS3(endpoint).urlFirmada('pruebas/a.txt'));
    expect(virtual.host).toBe('novit-local.s3.ejemplo.test');

    const ruta = new URL(
      await almacenS3({ ...endpoint, S3_FORZAR_RUTA: 'true' }).urlFirmada('pruebas/a.txt'),
    );
    expect(ruta.host).toBe('s3.ejemplo.test');
    expect(ruta.pathname).toBe('/novit-local/pruebas/a.txt');
  });

  it('Resend sin API key o sin remitente', () => {
    expect(() => new CorreoResend(undefined, 'x@novit.test')).toThrow(/RESEND_API_KEY/);
    expect(() => new CorreoResend('re_x', undefined)).toThrow(/CORREO_REMITENTE/);
  });
});
