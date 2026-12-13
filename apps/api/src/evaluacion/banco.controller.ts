import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  BancoRespuesta,
  ConfirmarImportacionDto,
  FiltroPreguntasDto,
  ImportacionBancoRespuesta,
  ListaPreguntasRespuesta,
  PreguntaDto,
  PreguntaRespuesta,
} from './banco.dto.js';
import { BancoService } from './banco.service.js';
import { ImportacionesBancoService } from './importaciones-banco.service.js';
import { NOMBRE_PLANTILLA_BANCO, plantillaOficial, TIPO_XLSX } from './plantilla-banco.js';

/**
 * 10 MB: el tope de multer. RN-BAN-08 admite hasta 5 MB y responde 422 entre 5 y 10 MB; más grande,
 * 413 ARCHIVO_GRANDE.
 */
const TAMANO_MAXIMO_SUBIDA = 10 * 1024 * 1024;

const ip = (req: Request): string | null => req.ip ?? null;

function descarga(res: Response, contenido: Buffer, nombre: string): StreamableFile {
  res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  return new StreamableFile(contenido, { type: TIPO_XLSX, length: contenido.length });
}

/** Banco de preguntas (07 §7, HU-A04 #68). */
@ApiTags('banco de preguntas')
@Controller('bancos')
export class BancosController {
  constructor(
    private readonly bancos: BancoService,
    private readonly importaciones: ImportacionesBancoService,
  ) {}

  @Get()
  @RequierePermiso('banco.gestionar')
  @ApiOperation({
    summary:
      'Bancos por curso con número de preguntas, evaluaciones que los usan y aviso del sorteo (RN-BAN-01, RN-BAN-07). El admin de empresa no ve los del catálogo general.',
  })
  @ApiOkResponse({ type: [BancoRespuesta] })
  listar(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.bancos.listar(alcance);
  }

  @Get('plantilla.xlsx')
  @RequierePermiso('banco.importar')
  @ApiOperation({ summary: 'Descarga la plantilla oficial de importación (RN-BAN-08, CP-BAN-04).' })
  @ApiProduces(TIPO_XLSX)
  @ApiOkResponse({ description: 'plantilla-banco-preguntas.xlsx' })
  plantilla(@Res({ passthrough: true }) res: Response): StreamableFile {
    return descarga(res, plantillaOficial(), NOMBRE_PLANTILLA_BANCO);
  }

  @Get(':id/preguntas')
  @RequierePermiso('banco.gestionar')
  @ApiOperation({
    summary: 'Preguntas vigentes del banco con filtros tipo, dificultad y búsqueda (q).',
  })
  @ApiOkResponse({ type: ListaPreguntasRespuesta })
  preguntas(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Query() filtro: FiltroPreguntasDto,
  ) {
    return this.bancos.preguntas(alcance, id, filtro);
  }

  @Post(':id/preguntas')
  @RequierePermiso('banco.gestionar')
  @ApiOperation({ summary: 'Crea una pregunta manual (RN-BAN-01 a RN-BAN-05).' })
  @ApiCreatedResponse({ type: PreguntaRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION por campo: largos, alternativas, correctas y dificultad (RN-BAN-02 a 04).',
  })
  @ApiConflictResponse({
    description: 'CONFLICTO «Esta pregunta ya existe en el banco.» (RN-BAN-05).',
  })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: PreguntaDto,
  ) {
    return this.bancos.crear(alcance, id, dto);
  }

  @Post(':id/importaciones')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('banco.importar')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: TAMANO_MAXIMO_SUBIDA, files: 1 } }),
  )
  @ApiOperation({
    summary:
      'Sube el .xlsx con la plantilla oficial (hasta 500 filas y 5 MB); devuelve la importación «validando» y valida las filas en cola (RN-BAN-08 a RN-BAN-10, RN-BAN-01).',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'UUID; repetirlo devuelve la misma importación (P-88, #169).',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['archivo'],
      properties: { archivo: { type: 'string', format: 'binary' } },
    },
  })
  @ApiAcceptedResponse({ type: ImportacionBancoRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: «El archivo no usa la plantilla oficial. Descárgala de nuevo.» (la importación queda fallida), más de 500 filas, sin filas o más de 5 MB.',
  })
  @ApiPayloadTooLargeResponse({ description: 'ARCHIVO_GRANDE (más de 10 MB).' })
  importar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @UploadedFile() archivo: { originalname: string; buffer: Buffer; size: number } | undefined,
    @Headers('idempotency-key') clave: string | undefined,
  ) {
    return this.importaciones.iniciar(alcance, id, archivo, clave);
  }
}

@ApiTags('banco de preguntas')
@Controller('preguntas')
export class PreguntasController {
  constructor(private readonly bancos: BancoService) {}

  @Patch(':id')
  @RequierePermiso('banco.gestionar')
  @ApiOperation({
    summary:
      'Edita la pregunta; lo que no llega conserva su valor. No altera intentos rendidos (RN-BAN-06, RN-BAN-01 a 05).',
  })
  @ApiOkResponse({ type: PreguntaRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO «Esta pregunta ya existe en el banco.»' })
  editar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: PreguntaDto,
  ) {
    return this.bancos.editar(alcance, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('banco.gestionar')
  @ApiOperation({ summary: 'Borrado lógico, auditado (RN-BAN-06, RN-BAN-01).' })
  @ApiNoContentResponse({ description: 'Eliminada.' })
  async eliminar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.bancos.eliminar(alcance, id, ip(req));
  }
}

@ApiTags('banco de preguntas')
@Controller('importaciones')
export class ImportacionesBancoController {
  constructor(private readonly importaciones: ImportacionesBancoService) {}

  @Get(':id')
  @RequierePermiso('banco.importar')
  @ApiOperation({
    summary: 'Vista previa: totales y filas con estado y errores (RN-BAN-09, RN-BAN-10).',
  })
  @ApiOkResponse({ type: ImportacionBancoRespuesta })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.importaciones.obtener(alcance, id);
  }

  @Post(':id/confirmar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('banco.importar')
  @ApiOperation({
    summary:
      'Importa las filas válidas; las repetidas se omiten o reemplazan (RN-BAN-09). lista → importada.',
  })
  @ApiOkResponse({ type: ImportacionBancoRespuesta })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: la importación no está «lista».' })
  confirmar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: ConfirmarImportacionDto,
    @Req() req: Request,
  ) {
    return this.importaciones.confirmar(alcance, id, dto.politica_repetidas ?? 'omitir', ip(req));
  }

  @Post(':id/cancelar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('banco.importar')
  @ApiOperation({ summary: 'Cancela la vista previa: lista → cancelada (#159).' })
  @ApiOkResponse({ type: ImportacionBancoRespuesta })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: la importación no está «lista».' })
  cancelar(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.importaciones.cancelar(alcance, id);
  }

  @Get(':id/errores.xlsx')
  @RequierePermiso('banco.importar')
  @ApiOperation({ summary: 'Excel con las filas con error y la columna «Error» (RN-BAN-11).' })
  @ApiProduces(TIPO_XLSX)
  @ApiOkResponse({ description: 'errores-importacion.xlsx' })
  async errores(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return descarga(
      res,
      await this.importaciones.excelErrores(alcance, id),
      'filas-con-error.xlsx',
    );
  }
}
