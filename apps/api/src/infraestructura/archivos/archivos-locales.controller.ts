import { Controller, Get, Headers, HttpStatus, Inject, Query, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { ErrorApi } from '../../comun/error-api.js';
import { Publico } from '../../seguridad/decoradores.js';
import { ALMACEN_ARCHIVOS } from './almacen-archivos.js';
import { AlmacenLocal, RUTA_ARCHIVOS_LOCALES } from './almacen-local.js';

/**
 * Sirve los archivos del almacenamiento local mediante URLs firmadas.
 * Solo se registra con ARCHIVOS_DRIVER=local; no forma parte del contrato de la API.
 */
/** Público: la firma de la URL es la autorización. */
@ApiExcludeController()
@Publico()
@Controller(RUTA_ARCHIVOS_LOCALES)
export class ArchivosLocalesController {
  constructor(@Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenLocal) {}

  @Get()
  async descargar(
    @Query('clave') clave: string | undefined,
    @Query('expira') expira: string | undefined,
    @Query('firma') firma: string | undefined,
    @Headers('range') rangoCabecera: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const vigente =
      clave !== undefined &&
      firma !== undefined &&
      this.almacen.verificarFirma(clave, Number(expira), firma);
    if (!vigente) {
      throw new ErrorApi(
        'ENLACE_VENCIDO',
        'El enlace del archivo venció o no es válido.',
        HttpStatus.GONE,
      );
    }
    const contenido = await this.almacen.leer(clave);
    if (!contenido) {
      throw new ErrorApi('NO_ENCONTRADO', 'El archivo no existe.', HttpStatus.NOT_FOUND);
    }
    res.setHeader('Content-Type', await this.almacen.tipoContenido(clave));
    res.setHeader('Cache-Control', 'private, no-store');
    // Rangos de bytes, como Vercel Blob y S3: el reproductor de video los pide para retroceder y
    // retomar la lección en un punto (HU-T05, #65).
    res.setHeader('Accept-Ranges', 'bytes');
    const rango = rangoPedido(rangoCabecera, contenido.length);
    if (rango === 'invalido') {
      res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
      res.setHeader('Content-Range', `bytes */${contenido.length}`);
      res.end();
      return;
    }
    if (rango !== null) {
      res.status(HttpStatus.PARTIAL_CONTENT);
      res.setHeader('Content-Range', `bytes ${rango.desde}-${rango.hasta}/${contenido.length}`);
      res.send(contenido.subarray(rango.desde, rango.hasta + 1));
      return;
    }
    res.send(contenido);
  }
}

/** Un solo rango «bytes=a-b», «bytes=a-» o «bytes=-n»; otro formato se ignora (archivo completo). */
export function rangoPedido(
  cabecera: string | undefined,
  largo: number,
): { desde: number; hasta: number } | 'invalido' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecera?.trim() ?? '');
  if (m === null) return null;
  const [, a = '', b = ''] = m;
  if (a === '' && b === '') return null;
  let desde: number;
  let hasta: number;
  if (a === '') {
    desde = Math.max(0, largo - Number(b));
    hasta = largo - 1;
  } else {
    desde = Number(a);
    hasta = b === '' ? largo - 1 : Math.min(Number(b), largo - 1);
  }
  if (desde >= largo || desde > hasta) return 'invalido';
  return { desde, hasta };
}
