import { hkdfSync, randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Configuracion } from '../configuracion/configuracion.js';

/**
 * Secretos del acceso (#59): firma de los JWT, clave HMAC de los códigos 2FA y cifrado del TOTP.
 * La clave de los códigos ya no es la de los JWT (#143, B5): se deriva de JWT_SECRETO con HKDF y
 * una etiqueta propia, así un valor calculado con una nunca sirve con la otra.
 */
export interface SecretosAcceso {
  jwt: string;
  /** HMAC-SHA256 de los códigos 2FA por correo (RN-SEG-05). */
  codigos: string;
  totp: string;
}

export const SECRETOS_ACCESO = Symbol('SECRETOS_ACCESO');

/** Etiqueta HKDF de la clave de los códigos 2FA. Cambiarla invalida los códigos pendientes. */
const ETIQUETA_CODIGOS = 'novit-learning/codigos-2fa/v1';

/** Clave de los códigos 2FA derivada del secreto de los JWT (HKDF-SHA256, 32 bytes). */
export function derivarClaveCodigos(secretoJwt: string): string {
  return Buffer.from(
    hkdfSync('sha256', secretoJwt, Buffer.alloc(0), ETIQUETA_CODIGOS, 32),
  ).toString('hex');
}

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
  const jwt = config.JWT_SECRETO ?? randomBytes(32).toString('hex');
  return {
    jwt,
    codigos: derivarClaveCodigos(jwt),
    totp: config.TOTP_CLAVE_CIFRADO ?? randomBytes(32).toString('hex'),
  };
}
