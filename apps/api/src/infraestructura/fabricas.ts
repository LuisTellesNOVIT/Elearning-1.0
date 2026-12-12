import type { Configuracion } from '../configuracion/configuracion.js';
import type { AlmacenArchivos } from './archivos/almacen-archivos.js';
import { AlmacenLocal } from './archivos/almacen-local.js';
import { AlmacenS3 } from './archivos/almacen-s3.js';
import { AlmacenVercelBlob } from './archivos/almacen-vercel-blob.js';
import { ColasMemoria } from './colas/colas-memoria.js';
import { ColasVercel } from './colas/colas-vercel.js';
import type { ServicioColas } from './colas/servicio-colas.js';
import { CorreoDestinoPruebas } from './correo/correo-destino-pruebas.js';
import { CorreoLocal } from './correo/correo-local.js';
import { CorreoResend } from './correo/correo-resend.js';
import type { ServicioCorreo } from './correo/servicio-correo.js';

export function crearServicioColas(
  config: Configuracion,
  entorno: NodeJS.ProcessEnv = process.env,
): ServicioColas {
  switch (config.COLAS_DRIVER) {
    case 'local':
      return new ColasMemoria();
    case 'vercel':
      return new ColasVercel(entorno);
  }
}

export function crearAlmacenArchivos(config: Configuracion): AlmacenArchivos {
  switch (config.ARCHIVOS_DRIVER) {
    case 'local':
      return new AlmacenLocal({
        directorio: config.ARCHIVOS_LOCAL_DIRECTORIO,
        urlBase: config.API_URL_PUBLICA,
        secreto: config.ARCHIVOS_LOCAL_SECRETO,
      });
    case 's3':
      return new AlmacenS3({
        bucket: config.S3_BUCKET,
        region: config.S3_REGION,
        endpoint: config.S3_ENDPOINT,
        accessKeyId: config.S3_ACCESS_KEY_ID,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY,
        forzarRuta: config.S3_FORZAR_RUTA,
      });
    case 'vercel':
      return new AlmacenVercelBlob(config.BLOB_READ_WRITE_TOKEN);
  }
}

export function crearServicioCorreo(config: Configuracion): ServicioCorreo {
  const base: ServicioCorreo =
    config.CORREO_DRIVER === 'local'
      ? new CorreoLocal(config.CORREO_LOCAL_DIRECTORIO)
      : new CorreoResend(config.RESEND_API_KEY, config.CORREO_REMITENTE);

  if (config.APP_ENTORNO === 'produccion') return base;

  if (config.CORREO_PRUEBAS) return new CorreoDestinoPruebas(base, config.CORREO_PRUEBAS);
  if (config.CORREO_DRIVER !== 'local') {
    throw new Error(
      `Fuera de producción (APP_ENTORNO=${config.APP_ENTORNO}) un proveedor de correo real exige ` +
        'CORREO_PRUEBAS: todos los correos se redirigen a ese buzón.',
    );
  }
  return base;
}
