import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { extname } from 'node:path';
import { Controller, Get, HttpStatus, Inject, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { codigoEntornoScorm, normalizarRuta, SANDBOX_CONTENIDO_SCORM } from '@novit/reglas';
import type { Response } from 'express';
import { ErrorApi } from '../../comun/error-api.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
  VIGENCIA_URL_SEGUNDOS,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { Publico } from '../../seguridad/decoradores.js';

/**
 * Archivos de un paquete SCORM (RN-CUR-10, decisión #19). Con el almacenamiento privado (Vercel
 * Blob, S3) los archivos no tienen URL pública: esta ruta los entrega, bajo `/v1` (el dominio de la
 * web).
 *
 * El paquete lo escribe quien sube el curso: cada respuesta lleva la CSP `sandbox` sin
 * `allow-same-origin` (T-19 #184, hallazgo A1 de #94, RN-SEG-08), así que el contenido corre en un
 * origen opaco, abierto en el reproductor o como página suelta: no lee cookies ni llama a `/v1` con
 * la sesión de quien lo abre. Como ya no alcanza `window.parent.API`, cada página HTML lleva al
 * inicio el entorno SCORM (`codigoEntornoScorm`, en `@novit/reglas`), que habla con el reproductor
 * por `postMessage`.
 *
 * La firma va en la ruta (no en la consulta) para que los enlaces relativos del paquete
 * (`img/logo.png`, `../css/estilo.css`) la conserven. Vence a los 15 minutos, como toda URL firmada
 * (03 §1); el reproductor (HU-T05) pide una nueva al abrir la lección.
 */
export const RUTA_CONTENIDO_SCORM = 'scorm-contenido';

/** Carpeta del almacenamiento con los archivos descomprimidos de un paquete. */
export const carpetaPaquete = (paqueteId: string): string => `scorm/${paqueteId}`;

/**
 * Clave del almacenamiento de un archivo del paquete. Las rutas del ZIP pueden traer espacios,
 * tildes u otros caracteres que las claves no admiten: cada segmento se codifica como URL y el «%»
 * pasa a «_» (el «_» y el «~» originales también se codifican, así la conversión no choca).
 */
export function claveArchivoPaquete(paqueteId: string, ruta: string): string {
  const segmentos = normalizarRuta(ruta)
    .split('/')
    .map((s) => encodeURIComponent(s).replace(/_/g, '%5F').replace(/~/g, '%7E').replace(/%/g, '_'));
  return `${carpetaPaquete(paqueteId)}/${segmentos.join('/')}`;
}

const TIPOS: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.xsd': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.vtt': 'text/vtt',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.swf': 'application/x-shockwave-flash',
};

/** Ruta del entorno SCORM que se inyecta en cada página HTML del paquete. */
export const ARCHIVO_ENTORNO_SCORM = 'entorno.js';

const CODIGO_ENTORNO = codigoEntornoScorm();
/** La versión en la URL renueva la caché al cambiar el entorno. */
const SRC_ENTORNO = `/v1/${RUTA_CONTENIDO_SCORM}/${ARCHIVO_ENTORNO_SCORM}?v=${createHash('sha256')
  .update(CODIGO_ENTORNO)
  .digest('hex')
  .slice(0, 12)}`;

/** Cabecera CSP de todo archivo del paquete: aislado y solo dentro de la web. */
export function cspContenidoScorm(webOrigen: string): string {
  return `sandbox ${SANDBOX_CONTENIDO_SCORM}; frame-ancestors 'self' ${webOrigen}`;
}

const esHtml = (ruta: string) => /\.html?$/i.test(ruta);

/**
 * Agrega `<script src>` del entorno SCORM al inicio de una página: tras `<head>`, o tras `<html>`,
 * o tras el `<!doctype>`, o al principio. Trabaja byte a byte (latin1), así no altera la
 * codificación de la página.
 */
export function inyectarEntornoScorm(html: Uint8Array, src = SRC_ENTORNO): Buffer {
  const texto = Buffer.from(html).toString('latin1');
  const etiqueta = `<script src="${src}"></script>`;
  const sinComentarios = texto.replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length));
  const ancla =
    /<head(?:\s[^>]*)?>/i.exec(sinComentarios) ??
    /<html(?:\s[^>]*)?>/i.exec(sinComentarios) ??
    /^\s*<!doctype[^>]*>/i.exec(sinComentarios);
  const i = ancla === null ? 0 : ancla.index + ancla[0].length;
  return Buffer.from(texto.slice(0, i) + etiqueta + texto.slice(i), 'latin1');
}

export function tipoDeArchivo(ruta: string): string {
  return TIPOS[extname(ruta).toLowerCase()] ?? 'application/octet-stream';
}

export class FirmaContenidoScorm {
  private readonly secreto: string;

  constructor(
    secreto: string | undefined,
    private readonly ahora: () => number = Date.now,
  ) {
    this.secreto = secreto ? `scorm:${secreto}` : randomBytes(32).toString('hex');
  }

  /** URL relativa (mismo origen) del archivo `ruta` del paquete. */
  url(paqueteId: string, ruta: string, segundos = VIGENCIA_URL_SEGUNDOS): string {
    const expira = Math.floor(this.ahora() / 1000) + segundos;
    const camino = normalizarRuta(ruta).split('/').map(encodeURIComponent).join('/');
    return `/v1/${RUTA_CONTENIDO_SCORM}/${paqueteId}/${expira}/${this.firma(paqueteId, expira)}/${camino}`;
  }

  verificar(paqueteId: string, expira: number, firma: string): boolean {
    if (!Number.isInteger(expira) || expira < Math.floor(this.ahora() / 1000)) return false;
    const esperada = Buffer.from(this.firma(paqueteId, expira));
    const recibida = Buffer.from(firma);
    return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
  }

  private firma(paqueteId: string, expira: number): string {
    return createHmac('sha256', this.secreto).update(`${paqueteId}\n${expira}`).digest('base64url');
  }
}

export const FIRMA_CONTENIDO_SCORM = Symbol('FIRMA_CONTENIDO_SCORM');

export function crearFirmaContenidoScorm(config: Configuracion): FirmaContenidoScorm {
  return new FirmaContenidoScorm(config.JWT_SECRETO ?? config.ARCHIVOS_LOCAL_SECRETO);
}

const vencido = () =>
  new ErrorApi('ENLACE_VENCIDO', 'El enlace del contenido venció o no es válido.', HttpStatus.GONE);

/**
 * Público: la firma de la ruta es la autorización (como las URL firmadas del almacenamiento). Los
 * archivos admiten CORS sin credenciales (`*`): los pide el propio contenido desde su origen opaco
 * (módulos, fuentes, `fetch` de sus JSON), y la firma ya es pública para quien tiene la URL.
 */
@ApiExcludeController()
@Publico()
@Controller(RUTA_CONTENIDO_SCORM)
export class ContenidoScormController {
  constructor(
    @Inject(FIRMA_CONTENIDO_SCORM) private readonly firma: FirmaContenidoScorm,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** Entorno SCORM del contenido aislado: igual para todos, sin datos de nadie. */
  @Get(ARCHIVO_ENTORNO_SCORM)
  entorno(@Res() res: Response): void {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(CODIGO_ENTORNO);
  }

  @Get(':paquete/:expira/:firma/*ruta')
  async entregar(
    @Param('paquete') paquete: string,
    @Param('expira') expira: string,
    @Param('firma') firma: string,
    @Param('ruta') ruta: string[] | string,
    @Res() res: Response,
  ): Promise<void> {
    if (
      !/^[0-9a-f-]{36}$/i.test(paquete) ||
      !this.firma.verificar(paquete, Number(expira), firma)
    ) {
      throw vencido();
    }
    const camino = normalizarRuta(Array.isArray(ruta) ? ruta.join('/') : ruta);
    if (camino === '')
      throw new ErrorApi('NO_ENCONTRADO', 'El recurso no existe.', HttpStatus.NOT_FOUND);
    const contenido = await this.almacen.leer(claveArchivoPaquete(paquete.toLowerCase(), camino));
    if (contenido === null) {
      throw new ErrorApi('NO_ENCONTRADO', 'El recurso no existe.', HttpStatus.NOT_FOUND);
    }
    res.setHeader('Content-Type', tipoDeArchivo(camino));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Aislado (origen opaco) y solo dentro de la propia web. Va en todo archivo, no solo en el HTML:
    // un SVG o un XML abierto como página también puede ejecutar código.
    res.setHeader('Content-Security-Policy', cspContenidoScorm(this.config.WEB_ORIGEN));
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.removeHeader('Access-Control-Allow-Credentials');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.send(esHtml(camino) ? inyectarEntornoScorm(contenido) : contenido);
  }
}
