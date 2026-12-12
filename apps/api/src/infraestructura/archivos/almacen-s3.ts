import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { type AlmacenArchivos, VIGENCIA_URL_SEGUNDOS, validarClave } from './almacen-archivos.js';

export interface OpcionesAlmacenS3 {
  bucket: string | undefined;
  region: string;
  endpoint?: string | undefined;
  accessKeyId?: string | undefined;
  secretAccessKey?: string | undefined;
  forzarRuta: boolean;
}

/**
 * Almacenamiento compatible con S3, para Amazon S3 tras la migración a AWS (#98).
 * Mientras estemos en Vercel se usa Vercel Blob; en local, el disco.
 *
 * Probado el 12/12/2026 contra un S3 compatible (SeaweedFS): guardar, existe, leer, URL firmada
 * y eliminar. Falta probarlo contra Amazon S3.
 */
export class AlmacenS3 implements AlmacenArchivos {
  private readonly cliente: S3Client;
  private readonly bucket: string;

  constructor(opciones: OpcionesAlmacenS3) {
    if (!opciones.bucket) {
      throw new Error('ARCHIVOS_DRIVER=s3 requiere S3_BUCKET.');
    }
    if (Boolean(opciones.accessKeyId) !== Boolean(opciones.secretAccessKey)) {
      throw new Error(
        'S3_ACCESS_KEY_ID y S3_SECRET_ACCESS_KEY van juntos: define ambos o ninguno.',
      );
    }
    this.bucket = opciones.bucket;
    this.cliente = new S3Client({
      region: opciones.region,
      forcePathStyle: opciones.forzarRuta,
      ...(opciones.endpoint ? { endpoint: opciones.endpoint } : {}),
      ...(opciones.accessKeyId && opciones.secretAccessKey
        ? {
            credentials: {
              accessKeyId: opciones.accessKeyId,
              secretAccessKey: opciones.secretAccessKey,
            },
          }
        : {}),
    });
  }

  async guardar(clave: string, contenido: Uint8Array, tipoContenido: string): Promise<void> {
    validarClave(clave);
    await this.cliente.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: clave,
        Body: contenido,
        ContentType: tipoContenido,
      }),
    );
  }

  async leer(clave: string): Promise<Buffer | null> {
    validarClave(clave);
    try {
      const r = await this.cliente.send(new GetObjectCommand({ Bucket: this.bucket, Key: clave }));
      if (!r.Body) return null;
      return Buffer.from(await r.Body.transformToByteArray());
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  async existe(clave: string): Promise<boolean> {
    validarClave(clave);
    try {
      await this.cliente.send(new HeadObjectCommand({ Bucket: this.bucket, Key: clave }));
      return true;
    } catch (error) {
      if (error instanceof NotFound) return false;
      throw error;
    }
  }

  async eliminar(clave: string): Promise<void> {
    validarClave(clave);
    await this.cliente.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: clave }));
  }

  urlFirmada(clave: string, segundos: number = VIGENCIA_URL_SEGUNDOS): Promise<string> {
    validarClave(clave);
    return getSignedUrl(this.cliente, new GetObjectCommand({ Bucket: this.bucket, Key: clave }), {
      expiresIn: segundos,
    });
  }
}
