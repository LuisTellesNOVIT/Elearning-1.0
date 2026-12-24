import type { Configuracion } from '../configuracion/configuracion.js';
import type { AlmacenArchivos } from './archivos/almacen-archivos.js';
import { AlmacenLocal } from './archivos/almacen-local.js';
import { AlmacenS3 } from './archivos/almacen-s3.js';
import { AlmacenVercelBlob } from './archivos/almacen-vercel-blob.js';
import { ColasMemoria } from './colas/colas-memoria.js';
import { ColasVercel } from './colas/colas-vercel.js';
import type { ServicioColas } from './colas/servicio-colas.js';
import { CorreoLocal } from './correo/correo-local.js';
import { CorreoResend } from './correo/correo-resend.js';
import { CorreoConModoPruebas, type LectorConfigCorreo } from './correo/modo-pruebas.js';
import type { ServicioCorreo } from './correo/servicio-correo.js';
import {
  type VerificadorDns,
  VerificadorDnsLocal,
  VerificadorDnsReal,
} from './dns/verificador-dns.js';
import type { ServicioWhatsapp } from './whatsapp/servicio-whatsapp.js';
import { WhatsappDestinoPruebas } from './whatsapp/whatsapp-destino-pruebas.js';
import { WhatsappLocal } from './whatsapp/whatsapp-local.js';
import { WhatsappMeta } from './whatsapp/whatsapp-meta.js';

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

/** Proveedor de correo de la API, sin la redirección de los ambientes que no son producción. */
function crearCorreoBase(config: Configuracion): ServicioCorreo {
  return config.CORREO_DRIVER === 'local'
    ? new CorreoLocal(config.CORREO_LOCAL_DIRECTORIO)
    : new CorreoResend(config.RESEND_API_KEY, config.CORREO_REMITENTE);
}

/**
 * Correo de las alertas al equipo NOVIT (T-61 #380): el mismo proveedor, sin pasar por
 * CORREO_PRUEBAS. Sus destinatarios son los de ALERTAS_CORREO (equipo NOVIT, nunca trabajadores ni
 * clientes) y no llevan datos personales (P-174 #406).
 */
export function crearServicioCorreoAlertas(config: Configuracion): ServicioCorreo {
  return crearCorreoBase(config);
}

/**
 * Correo de la plataforma. RN-NOT-10 (T-135 #562): en todo ambiente, con el modo de pruebas encendido
 * cada correo va solo al buzón de pruebas; se apaga desde la consola, no con APP_ENTORNO. Sin
 * `leerConfig` el modo está siempre encendido.
 */
export function crearServicioCorreo(
  config: Configuracion,
  leerConfig: LectorConfigCorreo = () => Promise.resolve(null),
): ServicioCorreo {
  if (config.CORREO_DRIVER !== 'local' && !config.CORREO_PRUEBAS) {
    throw new Error(
      `Un proveedor de correo real (APP_ENTORNO=${config.APP_ENTORNO}) exige CORREO_PRUEBAS: ` +
        'con el modo de pruebas encendido, todos los correos se redirigen a ese buzón.',
    );
  }
  return new CorreoConModoPruebas(crearCorreoBase(config), config, leerConfig);
}

/** WhatsApp (HU-S04 #75): Meta en los ambientes reales; fuera de producción, al celular de pruebas. */
export function crearServicioWhatsapp(config: Configuracion): ServicioWhatsapp {
  if (config.WHATSAPP_DRIVER === 'local')
    return new WhatsappLocal(config.WHATSAPP_LOCAL_DIRECTORIO);
  const meta = new WhatsappMeta();
  return config.APP_ENTORNO === 'produccion'
    ? meta
    : new WhatsappDestinoPruebas(meta, config.WHATSAPP_PRUEBAS);
}

/** SPF, DKIM y DMARC (RN-INT-05): DNS público o el archivo local. */
export function crearVerificadorDns(config: Configuracion): VerificadorDns {
  return config.DNS_DRIVER === 'real'
    ? new VerificadorDnsReal()
    : new VerificadorDnsLocal(config.DNS_LOCAL_ARCHIVO);
}
