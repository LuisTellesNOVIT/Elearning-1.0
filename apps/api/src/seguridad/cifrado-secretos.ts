import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Configuracion } from '../configuracion/configuracion.js';

/**
 * Cifrado de secretos en reposo (RN-INT-02, RN-SEG-11, #61): AES-256-GCM con la clave de
 * SECRETOS_CLAVE_CIFRADO. Lo usan el estado del SSO y, desde HU-S04 (#75), las claves de las
 * integraciones (`integracion.secretos_cifrados`). Nunca se guarda un secreto en claro.
 *
 * Formato: versión (1 byte) · IV (12) · etiqueta GCM (16) · texto cifrado. El `contexto` se
 * autentica como dato adicional: un valor cifrado para un fin no se descifra con otro.
 */
const VERSION = 1;
const LARGO_IV = 12;
const LARGO_ETIQUETA = 16;
const LARGO_CLAVE = 32;

export const CIFRADO_SECRETOS = Symbol('CIFRADO_SECRETOS');

/** El valor no se pudo descifrar: clave distinta, contexto distinto o datos alterados. */
export class ErrorDescifrado extends Error {
  constructor() {
    super('No se pudo descifrar el secreto.');
  }
}

export class CifradoSecretos {
  private constructor(private readonly clave: Buffer) {}

  /** Clave de 32 bytes en base64 (SECRETOS_CLAVE_CIFRADO). */
  static desdeClave(claveBase64: string): CifradoSecretos {
    const clave = Buffer.from(claveBase64, 'base64');
    if (clave.length !== LARGO_CLAVE) {
      throw new Error('SECRETOS_CLAVE_CIFRADO debe ser una clave de 32 bytes en base64.');
    }
    return new CifradoSecretos(clave);
  }

  /** Clave aleatoria del proceso. Solo para desarrollo local: lo cifrado se pierde al reiniciar. */
  static temporal(): CifradoSecretos {
    return new CifradoSecretos(randomBytes(LARGO_CLAVE));
  }

  cifrar(valor: string | Buffer, contexto: string): Buffer {
    const iv = randomBytes(LARGO_IV);
    const cifrador = createCipheriv('aes-256-gcm', this.clave, iv);
    cifrador.setAAD(Buffer.from(contexto, 'utf8'));
    const datos = Buffer.concat([cifrador.update(valor), cifrador.final()]);
    return Buffer.concat([Buffer.from([VERSION]), iv, cifrador.getAuthTag(), datos]);
  }

  descifrar(cifrado: Uint8Array, contexto: string): Buffer {
    const bytes = Buffer.from(cifrado);
    if (bytes.length < 1 + LARGO_IV + LARGO_ETIQUETA || bytes[0] !== VERSION) {
      throw new ErrorDescifrado();
    }
    const iv = bytes.subarray(1, 1 + LARGO_IV);
    const etiqueta = bytes.subarray(1 + LARGO_IV, 1 + LARGO_IV + LARGO_ETIQUETA);
    const datos = bytes.subarray(1 + LARGO_IV + LARGO_ETIQUETA);
    try {
      const descifrador = createDecipheriv('aes-256-gcm', this.clave, iv);
      descifrador.setAAD(Buffer.from(contexto, 'utf8'));
      descifrador.setAuthTag(etiqueta);
      return Buffer.concat([descifrador.update(datos), descifrador.final()]);
    } catch {
      throw new ErrorDescifrado();
    }
  }

  cifrarJson(valor: unknown, contexto: string): Buffer {
    return this.cifrar(JSON.stringify(valor), contexto);
  }

  descifrarJson(cifrado: Uint8Array, contexto: string): unknown {
    return JSON.parse(this.descifrar(cifrado, contexto).toString('utf8'));
  }
}

/**
 * Con SECRETOS_CLAVE_CIFRADO usa esa clave. Sin ella, en local usa una clave temporal; fuera de
 * local no hay cifrado (null) y lo que lo necesita, como el SSO, queda no disponible: nunca se
 * guarda un secreto sin cifrar ni con una clave que se pierde.
 */
export function crearCifradoSecretos(config: Configuracion): CifradoSecretos | null {
  if (config.SECRETOS_CLAVE_CIFRADO !== undefined) {
    return CifradoSecretos.desdeClave(config.SECRETOS_CLAVE_CIFRADO);
  }
  if (config.APP_ENTORNO === 'local' && config.VERCEL === undefined) {
    new Logger('Cifrado').warn(
      'Sin SECRETOS_CLAVE_CIFRADO: se usa una clave temporal (solo desarrollo local).',
    );
    return CifradoSecretos.temporal();
  }
  return null;
}
