import { Controller, Get, HttpStatus, Inject, Query, Res } from '@nestjs/common';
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
    res.send(contenido);
  }
}
