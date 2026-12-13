import { Controller, HttpCode, HttpStatus, Inject, Put, Query, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { mensajeArchivoGrande } from '@novit/reglas';
import type { Request } from 'express';
import { ErrorApi } from '../../comun/error-api.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { Publico } from '../../seguridad/decoradores.js';
import { RUTA_SUBIDAS_LOCALES, SUBIDAS_FIRMADAS, SubidasLocales } from './subidas-firmadas.js';

const MB = 1024 * 1024;

/**
 * Recibe las subidas firmadas del almacenamiento local (solo ARCHIVOS_DRIVER=local, desarrollo y
 * pruebas). Hace lo que en Vercel Blob o S3 hace el propio almacenamiento: acepta el PUT si la
 * firma es válida y no pasa del tamaño firmado. No forma parte del contrato de la API.
 */
@ApiExcludeController()
@Publico()
@Controller(RUTA_SUBIDAS_LOCALES)
export class SubidasLocalesController {
  constructor(
    @Inject(SUBIDAS_FIRMADAS) private readonly subidas: SubidasLocales,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
  ) {}

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  async recibir(
    @Query('clave') clave: string | undefined,
    @Query('expira') expira: string | undefined,
    @Query('max') max: string | undefined,
    @Query('tipo') tipo: string | undefined,
    @Query('firma') firma: string | undefined,
    @Req() req: Request,
  ): Promise<void> {
    const bytesMax = Number(max);
    const valida =
      clave !== undefined &&
      tipo !== undefined &&
      firma !== undefined &&
      Number.isSafeInteger(bytesMax) &&
      this.subidas.verificar(clave, Number(expira), bytesMax, tipo, firma);
    if (!valida) {
      throw new ErrorApi(
        'ENLACE_VENCIDO',
        'El enlace de subida venció o no es válido.',
        HttpStatus.GONE,
      );
    }
    const partes: Buffer[] = [];
    let total = 0;
    for await (const parte of req as AsyncIterable<Buffer>) {
      total += parte.length;
      if (total > bytesMax) {
        throw new ErrorApi(
          'ARCHIVO_GRANDE',
          mensajeArchivoGrande(Math.round(bytesMax / MB)),
          HttpStatus.PAYLOAD_TOO_LARGE,
        );
      }
      partes.push(parte);
    }
    await this.almacen.guardar(clave, Buffer.concat(partes), tipo);
  }
}
