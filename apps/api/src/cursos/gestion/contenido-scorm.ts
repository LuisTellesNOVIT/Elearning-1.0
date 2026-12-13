import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { extname } from 'node:path';
import { Controller, Get, HttpStatus, Inject, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { normalizarRuta } from '@novit/reglas';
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
 * Archivos de un paquete SCORM (RN-CUR-10, decisión #19). El contenido SCORM busca `window.API`
 * (1.2) o `API_1484_11` (2004) en la ventana que lo abre, así que se sirve desde el mismo origen que
 * el reproductor (`/v1`, en el mismo dominio de la web). Con el almacenamiento privado (Vercel Blob,
 * S3) los archivos no tienen URL pública: esta ruta los entrega.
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

/** Público: la firma de la ruta es la autorización (como las URL firmadas del almacenamiento). */
@ApiExcludeController()
@Publico()
@Controller(RUTA_CONTENIDO_SCORM)
export class ContenidoScormController {
  constructor(
    @Inject(FIRMA_CONTENIDO_SCORM) private readonly firma: FirmaContenidoScorm,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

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
    // Solo dentro del reproductor de la propia web (mismo origen).
    res.setHeader('Content-Security-Policy', `frame-ancestors 'self' ${this.config.WEB_ORIGEN}`);
    res.send(contenido);
  }
}
