import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Logger } from '@nestjs/common';
import { type AlmacenArchivos, VIGENCIA_URL_SEGUNDOS, validarClave } from './almacen-archivos.js';

export interface OpcionesAlmacenLocal {
  directorio: string;
  /** URL pública de la API, para armar las URLs firmadas. */
  urlBase: string;
  /** Secreto HMAC de las URLs firmadas. Si falta, se genera uno por proceso. */
  secreto?: string | undefined;
  /** Reloj inyectable para las pruebas (milisegundos). */
  ahora?: () => number;
}

export const RUTA_ARCHIVOS_LOCALES = 'archivos-locales';

/**
 * Archivos en el disco local, para desarrollo. Las URLs firmadas apuntan a
 * GET /v1/archivos-locales, que verifica la firma HMAC y la expiración.
 */
export class AlmacenLocal implements AlmacenArchivos {
  private readonly raiz: string;
  private readonly secreto: string;
  private readonly ahora: () => number;

  constructor(private readonly opciones: OpcionesAlmacenLocal) {
    this.raiz = resolve(opciones.directorio);
    this.ahora = opciones.ahora ?? Date.now;
    if (opciones.secreto) {
      this.secreto = opciones.secreto;
    } else {
      this.secreto = randomBytes(32).toString('hex');
      new Logger('AlmacenLocal').warn(
        'ARCHIVOS_LOCAL_SECRETO está vacío: se generó uno temporal y las URLs firmadas vencen al reiniciar.',
      );
    }
  }

  async guardar(clave: string, contenido: Uint8Array, tipoContenido: string): Promise<void> {
    const ruta = this.ruta(clave);
    await mkdir(dirname(ruta), { recursive: true });
    await writeFile(ruta, contenido);
    await writeFile(`${ruta}.meta.json`, JSON.stringify({ tipoContenido }));
  }

  async leer(clave: string): Promise<Buffer | null> {
    try {
      return await readFile(this.ruta(clave));
    } catch (error) {
      if (esNoExiste(error)) return null;
      throw error;
    }
  }

  async tipoContenido(clave: string): Promise<string> {
    try {
      const meta = JSON.parse(await readFile(`${this.ruta(clave)}.meta.json`, 'utf8')) as {
        tipoContenido?: string;
      };
      return meta.tipoContenido ?? 'application/octet-stream';
    } catch {
      return 'application/octet-stream';
    }
  }

  async existe(clave: string): Promise<boolean> {
    try {
      return (await stat(this.ruta(clave))).isFile();
    } catch (error) {
      if (esNoExiste(error)) return false;
      throw error;
    }
  }

  async eliminar(clave: string): Promise<void> {
    const ruta = this.ruta(clave);
    await rm(ruta, { force: true });
    await rm(`${ruta}.meta.json`, { force: true });
  }

  urlFirmada(clave: string, segundos: number = VIGENCIA_URL_SEGUNDOS): Promise<string> {
    validarClave(clave);
    const expira = Math.floor(this.ahora() / 1000) + segundos;
    const url = new URL(`v1/${RUTA_ARCHIVOS_LOCALES}`, this.opciones.urlBase.replace(/\/?$/, '/'));
    url.searchParams.set('clave', clave);
    url.searchParams.set('expira', String(expira));
    url.searchParams.set('firma', this.firmar(clave, expira));
    return Promise.resolve(url.toString());
  }

  /** Verifica firma y vigencia de una URL firmada. */
  verificarFirma(clave: string, expira: number, firma: string): boolean {
    if (!Number.isInteger(expira) || expira < Math.floor(this.ahora() / 1000)) return false;
    const esperada = Buffer.from(this.firmar(clave, expira));
    const recibida = Buffer.from(firma);
    return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
  }

  private firmar(clave: string, expira: number): string {
    return createHmac('sha256', this.secreto).update(`${clave}\n${expira}`).digest('base64url');
  }

  private ruta(clave: string): string {
    validarClave(clave);
    const ruta = resolve(this.raiz, clave);
    if (!ruta.startsWith(this.raiz + sep)) {
      throw new Error(`Clave de archivo inválida: «${clave}».`);
    }
    return ruta;
  }
}

function esNoExiste(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
