import { BlobNotFoundError, del, get, head, issueSignedToken, presignUrl, put } from '@vercel/blob';
import { type AlmacenArchivos, VIGENCIA_URL_SEGUNDOS, validarClave } from './almacen-archivos.js';

/**
 * Almacenamiento con Vercel Blob en modo privado, escrito contra la documentación
 * y los tipos oficiales de @vercel/blob.
 *
 * NO PROBADO CONTRA EL SERVICIO REAL: el proyecto aún no tiene cuenta de Vercel.
 * Las URLs firmadas usan `issueSignedToken` + `presignUrl` (operación «get»).
 */
export class AlmacenVercelBlob implements AlmacenArchivos {
  private readonly token: string;

  constructor(token: string | undefined) {
    if (!token) {
      throw new Error(
        'ARCHIVOS_DRIVER=vercel requiere BLOB_READ_WRITE_TOKEN (se crea al conectar un Blob store en Vercel). ' +
          'En local usa ARCHIVOS_DRIVER=local o s3.',
      );
    }
    this.token = token;
  }

  async guardar(clave: string, contenido: Uint8Array, tipoContenido: string): Promise<void> {
    validarClave(clave);
    await put(clave, Buffer.from(contenido), {
      access: 'private',
      contentType: tipoContenido,
      addRandomSuffix: false,
      allowOverwrite: true,
      token: this.token,
    });
  }

  async leer(clave: string): Promise<Buffer | null> {
    validarClave(clave);
    const r = await get(clave, { access: 'private', token: this.token, useCache: false });
    if (r?.statusCode !== 200) return null;
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  }

  async existe(clave: string): Promise<boolean> {
    validarClave(clave);
    try {
      await head(clave, { token: this.token });
      return true;
    } catch (error) {
      // Por clase: el paquete deja `name` en «Error» y comparar el nombre nunca acertaba (T-163).
      if (error instanceof BlobNotFoundError) return false;
      throw error;
    }
  }

  async eliminar(clave: string): Promise<void> {
    validarClave(clave);
    await del(clave, { token: this.token });
  }

  async urlFirmada(clave: string, segundos: number = VIGENCIA_URL_SEGUNDOS): Promise<string> {
    validarClave(clave);
    const validUntil = Date.now() + segundos * 1000;
    const firmado = await issueSignedToken({
      pathname: clave,
      operations: ['get'],
      validUntil,
      token: this.token,
    });
    const { presignedUrl } = await presignUrl(firmado, {
      operation: 'get',
      pathname: clave,
      validUntil,
      access: 'private',
    });
    return presignedUrl;
  }
}
