import { describe, expect, it } from 'vitest';
import { configuracionDePrueba } from '../../test/utilidades.js';
import { AlmacenS3 } from './archivos/almacen-s3.js';
import { AlmacenVercelBlob } from './archivos/almacen-vercel-blob.js';
import { ColasVercel } from './colas/colas-vercel.js';
import { CorreoResend } from './correo/correo-resend.js';
import { crearAlmacenArchivos, crearServicioColas } from './fabricas.js';

// Las implementaciones de Vercel, S3 y Resend no se pueden probar sin cuenta o sin Docker.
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

  it('S3 configurado firma URLs sin conectarse', async () => {
    const almacen = crearAlmacenArchivos(
      configuracionDePrueba({
        ARCHIVOS_DRIVER: 's3',
        S3_BUCKET: 'novit-local',
        S3_ENDPOINT: 'http://127.0.0.1:58333',
        S3_ACCESS_KEY_ID: 'id-prueba',
        S3_SECRET_ACCESS_KEY: 'secreto-prueba',
      }),
    );
    const url = new URL(await almacen.urlFirmada('pruebas/a.txt'));
    expect(url.pathname).toBe('/novit-local/pruebas/a.txt');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
  });

  it('Resend sin API key o sin remitente', () => {
    expect(() => new CorreoResend(undefined, 'x@novit.test')).toThrow(/RESEND_API_KEY/);
    expect(() => new CorreoResend('re_x', undefined)).toThrow(/CORREO_REMITENTE/);
  });
});
