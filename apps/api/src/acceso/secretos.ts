import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Configuracion } from '../configuracion/configuracion.js';

/** Secretos del acceso: firma de los JWT y de los códigos 2FA, y cifrado del TOTP (#59). */
export interface SecretosAcceso {
  jwt: string;
  totp: string;
}

export const SECRETOS_ACCESO = Symbol('SECRETOS_ACCESO');

/**
 * En Vercel y en producción la configuración exige los dos secretos. En local y en las pruebas,
 * si faltan, se genera uno por arranque: las sesiones y los TOTP registrados no sobreviven a un
 * reinicio, lo que basta para desarrollar.
 */
export function crearSecretosAcceso(config: Configuracion): SecretosAcceso {
  const faltan = config.JWT_SECRETO === undefined || config.TOTP_CLAVE_CIFRADO === undefined;
  if (faltan) {
    new Logger('Acceso').warn(
      'Sin JWT_SECRETO o TOTP_CLAVE_CIFRADO: se usan secretos temporales hasta el próximo arranque.',
    );
  }
  return {
    jwt: config.JWT_SECRETO ?? randomBytes(32).toString('hex'),
    totp: config.TOTP_CLAVE_CIFRADO ?? randomBytes(32).toString('hex'),
  };
}
