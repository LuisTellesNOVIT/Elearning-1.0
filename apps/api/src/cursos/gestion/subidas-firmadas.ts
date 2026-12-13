import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import {
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { head } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import type { Configuracion } from '../../configuracion/configuracion.js';
import { validarClave } from '../../infraestructura/archivos/almacen-archivos.js';

/**
 * Subida directa al almacenamiento con URL firmada (HU-A03, #67; 07 §4 `POST /recursos/subidas`).
 * La API nunca recibe el binario: firma la subida y, al confirmar, revisa lo que llegó. Es una
 * interfaz propia de los cursos (no toca `AlmacenArchivos`), con una implementación por driver:
 *
 * - local: PUT a `/v1/archivos-locales/subidas` con firma HMAC (solo desarrollo y pruebas);
 * - s3: URL prefirmada de PutObject (AWS, #98);
 * - vercel: token de cliente de Vercel Blob; el navegador sube con `put()` de `@vercel/blob/client`.
 *   NO PROBADO CONTRA EL SERVICIO REAL, igual que AlmacenVercelBlob.
 */
export interface InstruccionesSubida {
  /** `PUT`: el navegador hace PUT del archivo a `url` con `encabezados`. `vercel-blob`: usa `token`. */
  metodo: 'PUT' | 'vercel-blob';
  url: string | null;
  encabezados: Record<string, string>;
  token: string | null;
  clave: string;
  expira_en: string;
}

export interface SubidasFirmadas {
  firmar(clave: string, mime: string, bytesMax: number): Promise<InstruccionesSubida>;
  /** Tamaño del archivo subido, o `null` si aún no está. */
  tamano(clave: string): Promise<number | null>;
}

export const SUBIDAS_FIRMADAS = Symbol('SUBIDAS_FIRMADAS');

/** La subida debe empezar dentro de este plazo (15 minutos, como las URL de lectura). */
export const VIGENCIA_SUBIDA_SEGUNDOS = 15 * 60;

export const RUTA_SUBIDAS_LOCALES = 'archivos-locales/subidas';

// ── Local ──────────────────────────────────────────────────────────────────

export class SubidasLocales implements SubidasFirmadas {
  private readonly raiz: string;
  private readonly secreto: string;

  constructor(
    directorio: string,
    secreto: string | undefined,
    private readonly ahora: () => number = Date.now,
  ) {
    this.raiz = resolve(directorio);
    this.secreto = secreto ? `subidas:${secreto}` : randomBytes(32).toString('hex');
  }

  firmar(clave: string, mime: string, bytesMax: number): Promise<InstruccionesSubida> {
    validarClave(clave);
    const expira = Math.floor(this.ahora() / 1000) + VIGENCIA_SUBIDA_SEGUNDOS;
    const q = new URLSearchParams({
      clave,
      expira: String(expira),
      max: String(bytesMax),
      tipo: mime,
      firma: this.firma(clave, expira, bytesMax, mime),
    });
    // Ruta relativa: el navegador la llama en el mismo dominio de la web (rewrite /v1 → API).
    return Promise.resolve({
      metodo: 'PUT',
      url: `/v1/${RUTA_SUBIDAS_LOCALES}?${q.toString()}`,
      encabezados: { 'content-type': mime },
      token: null,
      clave,
      expira_en: new Date(expira * 1000).toISOString(),
    });
  }

  /** Verifica firma y vigencia de una subida local. */
  verificar(clave: string, expira: number, bytesMax: number, mime: string, firma: string): boolean {
    if (!Number.isInteger(expira) || expira < Math.floor(this.ahora() / 1000)) return false;
    const esperada = Buffer.from(this.firma(clave, expira, bytesMax, mime));
    const recibida = Buffer.from(firma);
    return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
  }

  async tamano(clave: string): Promise<number | null> {
    validarClave(clave);
    const ruta = resolve(this.raiz, clave);
    if (!ruta.startsWith(this.raiz + sep)) return null;
    try {
      const s = await stat(ruta);
      return s.isFile() ? s.size : null;
    } catch {
      return null;
    }
  }

  private firma(clave: string, expira: number, bytesMax: number, mime: string): string {
    return createHmac('sha256', this.secreto)
      .update(`${clave}\n${expira}\n${bytesMax}\n${mime}`)
      .digest('base64url');
  }
}

// ── S3 ─────────────────────────────────────────────────────────────────────

export class SubidasS3 implements SubidasFirmadas {
  private readonly cliente: S3Client;

  constructor(
    private readonly bucket: string,
    opciones: S3ClientConfig,
  ) {
    this.cliente = new S3Client(opciones);
  }

  async firmar(clave: string, mime: string, bytesMax: number): Promise<InstruccionesSubida> {
    validarClave(clave);
    const url = await getSignedUrl(
      this.cliente,
      new PutObjectCommand({ Bucket: this.bucket, Key: clave, ContentType: mime }),
      { expiresIn: VIGENCIA_SUBIDA_SEGUNDOS },
    );
    return {
      metodo: 'PUT',
      url,
      encabezados: { 'content-type': mime, 'x-tamano-maximo': String(bytesMax) },
      token: null,
      clave,
      expira_en: new Date(Date.now() + VIGENCIA_SUBIDA_SEGUNDOS * 1000).toISOString(),
    };
  }

  async tamano(clave: string): Promise<number | null> {
    validarClave(clave);
    try {
      const r = await this.cliente.send(new HeadObjectCommand({ Bucket: this.bucket, Key: clave }));
      return r.ContentLength ?? null;
    } catch (error) {
      if (error instanceof NotFound) return null;
      throw error;
    }
  }
}

// ── Vercel Blob ────────────────────────────────────────────────────────────

export class SubidasVercelBlob implements SubidasFirmadas {
  constructor(private readonly token: string) {}

  async firmar(clave: string, mime: string, bytesMax: number): Promise<InstruccionesSubida> {
    validarClave(clave);
    const validUntil = Date.now() + VIGENCIA_SUBIDA_SEGUNDOS * 1000;
    const token = await generateClientTokenFromReadWriteToken({
      token: this.token,
      pathname: clave,
      allowedContentTypes: [mime],
      maximumSizeInBytes: bytesMax,
      addRandomSuffix: false,
      allowOverwrite: true,
      validUntil,
    });
    return {
      metodo: 'vercel-blob',
      url: null,
      encabezados: {},
      token,
      clave,
      expira_en: new Date(validUntil).toISOString(),
    };
  }

  async tamano(clave: string): Promise<number | null> {
    validarClave(clave);
    try {
      return (await head(clave, { token: this.token })).size;
    } catch (error) {
      if (error instanceof Error && error.name === 'BlobNotFoundError') return null;
      throw error;
    }
  }
}

export function crearSubidasFirmadas(config: Configuracion): SubidasFirmadas {
  switch (config.ARCHIVOS_DRIVER) {
    case 'local':
      return new SubidasLocales(config.ARCHIVOS_LOCAL_DIRECTORIO, config.ARCHIVOS_LOCAL_SECRETO);
    case 's3':
      if (!config.S3_BUCKET) throw new Error('ARCHIVOS_DRIVER=s3 requiere S3_BUCKET.');
      return new SubidasS3(config.S3_BUCKET, {
        region: config.S3_REGION,
        forcePathStyle: config.S3_FORZAR_RUTA,
        ...(config.S3_ENDPOINT ? { endpoint: config.S3_ENDPOINT } : {}),
        ...(config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY
          ? {
              credentials: {
                accessKeyId: config.S3_ACCESS_KEY_ID,
                secretAccessKey: config.S3_SECRET_ACCESS_KEY,
              },
            }
          : {}),
      });
    case 'vercel':
      if (!config.BLOB_READ_WRITE_TOKEN) {
        throw new Error('ARCHIVOS_DRIVER=vercel requiere BLOB_READ_WRITE_TOKEN.');
      }
      return new SubidasVercelBlob(config.BLOB_READ_WRITE_TOKEN);
  }
}
