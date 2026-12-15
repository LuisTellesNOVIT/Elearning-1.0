import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { LIMITES_PANEL } from '@novit/reglas';
import type { Response } from 'express';
import { ipDeSolicitud } from '../../auditoria/auditoria.service.js';
import { IdPipe } from '../../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud, SolicitudConSesion } from '../../seguridad/sesion.js';
import {
  AsistenteDto,
  CharlaRespuesta,
  CierreCharlaRespuesta,
  CrearCharlaDto,
  FiltroCharlasDto,
} from './charlas.dto.js';
import { CharlasService } from './charlas.service.js';

const archivo = (res: Response, contenido: Buffer, tipo: string, nombre: string) => {
  res.setHeader('Cache-Control', 'private, no-store');
  return new StreamableFile(contenido, {
    type: tipo,
    disposition: `attachment; filename="${nombre}"`,
    length: contenido.length,
  });
};

/**
 * Modo charla (07 §14; RN-ACT-12, P-119 #218; HU-A14 #78). El supervisor, en su sede; el admin de
 * empresa, en toda la empresa (decisión #58).
 */
@ApiTags('activación')
@Controller('charlas')
export class CharlasController {
  constructor(private readonly charlas: CharlasService) {}

  @Post()
  @RequierePermiso('charla.gestionar')
  @ApiOperation({
    summary:
      'Crea una charla abierta: curso, sede, fecha, duración 5–240 min, tipo, tema y capacitador; asistentes opcionales de la planilla (RN-ACT-12, decisión #40).',
  })
  @ApiCreatedResponse({ type: CharlaRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION, o un documento fuera de la planilla: «No está en tu planilla SCTR. Pídele que solicite acceso desde el QR.»',
  })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearCharlaDto,
    @Req() req: SolicitudConSesion,
  ) {
    return this.charlas.crear(alcance, dto, ipDeSolicitud(req));
  }

  @Get()
  @RequierePermiso('charla.gestionar')
  @ApiOperation({ summary: 'Charlas del alcance, más recientes primero (hasta 100).' })
  @ApiOkResponse({ type: [CharlaRespuesta] })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() q: FiltroCharlasDto) {
    return this.charlas.listar(alcance, q.estado);
  }

  @Get(':id')
  @RequierePermiso('charla.gestionar')
  @ApiOperation({ summary: 'Detalle de la charla con sus asistentes.' })
  @ApiOkResponse({ type: CharlaRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: fuera del alcance.' })
  detalle(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.charlas.detalle(alcance, id);
  }

  @Post(':id/asistentes')
  @RequierePermiso('charla.gestionar')
  @ApiOperation({
    summary: 'Registra a un asistente por documento (RN-ACT-12). Solo en una charla abierta.',
  })
  @ApiCreatedResponse({ type: CharlaRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'Fuera de la planilla (RN-ACT-12, CP-ACT-13).' })
  @ApiConflictResponse({
    description: 'CONFLICTO: ya registrado. TRANSICION_INVALIDA: charla cerrada o anulada.',
  })
  @ApiNotFoundResponse({
    description: 'NO_ENCONTRADO: charla o trabajador fuera del alcance (CP-ACT-29).',
  })
  agregar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: AsistenteDto,
  ) {
    return this.charlas.agregar(alcance, id, dto);
  }

  @Delete(':id/asistentes')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('charla.gestionar')
  @ApiOperation({
    summary: 'Quita a un asistente (por tipo y número de documento) de una charla abierta.',
  })
  @ApiNoContentResponse({ description: 'Quitado.' })
  async quitar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Query() dto: AsistenteDto,
  ): Promise<void> {
    await this.charlas.quitar(alcance, id, dto);
  }

  @Post(':id/cerrar')
  @RequierePermiso('charla.gestionar')
  @ApiOperation({
    summary:
      'Cierra la charla (al menos un asistente): la asistencia pasa al registro de capacitaciones y cuenta en el % de activación al instante; puede otorgar el sello en el momento (RN-ACT-13, RN-ACT-14, CP-ACT-14). No emite certificado.',
  })
  @ApiOkResponse({ type: CierreCharlaRespuesta })
  @ApiUnprocessableEntityResponse({ description: '«Agrega al menos un asistente.»' })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: ya cerrada o anulada.' })
  cerrar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: SolicitudConSesion,
  ) {
    return this.charlas.cerrar(alcance, id, ipDeSolicitud(req));
  }

  @Post(':id/anular')
  @RequierePermiso('charla.gestionar')
  @ApiOperation({ summary: 'Anula una charla abierta (08 · charla).' })
  @ApiOkResponse({ type: CharlaRespuesta })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: ya cerrada o anulada.' })
  anular(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: SolicitudConSesion,
  ) {
    return this.charlas.anular(alcance, id, ipDeSolicitud(req));
  }

  @Get(':id/lista-asistencia')
  @RequierePermiso('charla.gestionar')
  @ApiOperation({
    summary: '«Imprimir lista de asistencia»: hoja PDF para firmar (RN-ACT-12, P-119).',
  })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'El PDF.' })
  async listaAsistencia(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const r = await this.charlas.listaAsistencia(alcance, id);
    return archivo(res, r.contenido, 'application/pdf', r.nombre);
  }

  @Post(':id/lista-firmada')
  @RequierePermiso('charla.gestionar')
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: { fileSize: LIMITES_PANEL.listaFirmadaBytes + 1, files: 1 },
    }),
  )
  @ApiOperation({
    summary:
      'Adjunta la lista firmada escaneada (PDF, JPG o PNG, hasta 10 MB, por su contenido real). Reemplaza la anterior. No es obligatoria para cerrar (P-119).',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['archivo'],
      properties: { archivo: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: CharlaRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: el archivo no es PDF, JPG ni PNG.' })
  @ApiPayloadTooLargeResponse({
    description: 'ARCHIVO_GRANDE: más de 10 MB (en Vercel, más de 4,5 MB hasta #98; P-150).',
  })
  adjuntar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @UploadedFile() archivoSubido: { buffer: Buffer; size: number } | undefined,
    @Req() req: SolicitudConSesion,
  ) {
    return this.charlas.adjuntarLista(alcance, id, archivoSubido, ipDeSolicitud(req));
  }

  @Get(':id/lista-firmada')
  @RequierePermiso('charla.gestionar')
  @ApiOperation({ summary: 'Descarga la lista firmada de la charla.' })
  @ApiProduces('application/pdf', 'image/jpeg', 'image/png')
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: la charla no tiene lista firmada.' })
  async descargar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const r = await this.charlas.descargarLista(alcance, id);
    return archivo(res, r.contenido, r.tipo, r.nombre);
  }
}
