import { Logger } from '@nestjs/common';
import type { Configuracion } from '../configuracion/configuracion.js';

/**
 * Captcha del formulario de leads (RN-LEA-01, CP-LEA-08). Va detrás de una interfaz porque NOVIT aún
 * no elige el proveedor (#46; sugerido Cloudflare Turnstile): en local y en CI se usa uno de prueba.
 */
export interface VerificadorCaptcha {
  /** ¿La respuesta del captcha es válida para esta IP? Nunca lanza: ante un error, false. */
  verificar(respuesta: string, ip: string | null): Promise<boolean>;
}

export const VERIFICADOR_CAPTCHA = Symbol('VERIFICADOR_CAPTCHA');

/** Única respuesta que acepta el captcha de prueba (local y CI). */
export const TOKEN_CAPTCHA_PRUEBA = 'prueba-captcha-ok';

export class CaptchaDePrueba implements VerificadorCaptcha {
  verificar(respuesta: string): Promise<boolean> {
    return Promise.resolve(respuesta === TOKEN_CAPTCHA_PRUEBA);
  }
}

const URL_TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Cloudflare Turnstile (siteverify). NO PROBADA CONTRA EL SERVICIO REAL: NOVIT aún no elige el
 * proveedor ni entrega la clave (#46). Sin clave, todo captcha se rechaza.
 */
export class CaptchaTurnstile implements VerificadorCaptcha {
  private readonly registro = new Logger(CaptchaTurnstile.name);

  constructor(
    private readonly secreto: string | undefined,
    private readonly pedir: typeof fetch = fetch,
  ) {}

  async verificar(respuesta: string, ip: string | null): Promise<boolean> {
    if (this.secreto === undefined || respuesta === '' || respuesta.length > 2048) return false;
    const cuerpo = new URLSearchParams({ secret: this.secreto, response: respuesta });
    if (ip !== null) cuerpo.set('remoteip', ip);
    try {
      const r = await this.pedir(URL_TURNSTILE, {
        method: 'POST',
        body: cuerpo,
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) return false;
      const datos = (await r.json()) as { success?: unknown };
      return datos.success === true;
    } catch (error) {
      this.registro.warn(
        `No se pudo verificar el captcha: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}

export function crearVerificadorCaptcha(config: Configuracion): VerificadorCaptcha {
  return config.CAPTCHA_DRIVER === 'turnstile'
    ? new CaptchaTurnstile(config.TURNSTILE_SECRETO)
    : new CaptchaDePrueba();
}
