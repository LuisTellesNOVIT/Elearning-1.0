import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../../auditoria/auditoria.service.js';
import { IdPipe } from '../../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  CargaPlanillaRespuesta,
  ConfirmarPlanillaDto,
  RevisarPlanillaDto,
  RevisionPlanillaRespuesta,
} from './planilla-excel.dto.js';
import { type ArchivoSubido, PlanillaExcelService } from './planilla-excel.service.js';

/** Vercel no acepta cuerpos de más de 4.5 MB; 5,000 filas pesan menos de 1 MB. */
const TAMANO_MAXIMO = 4 * 1024 * 1024;
const recibirArchivo = () =>
  UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: TAMANO_MAXIMO, files: 1 } }));

const cuerpo = (conConfirmacion: boolean) =>
  ApiBody({
    schema: {
      type: 'object',
      required: ['archivo', ...(conConfirmacion ? ['confirmacion_id'] : [])],
      properties: {
        archivo: { type: 'string', format: 'binary' },
        aseguradora_id: {
          type: 'string',
          format: 'uuid',
          description: 'Solo superadmin, si hay más de una aseguradora activa.',
        },
        ...(conConfirmacion ? { confirmacion_id: { type: 'string', format: 'uuid' } } : {}),
      },
    },
  });

const invalido = () =>
  ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: no es la plantilla, está vacía, pasa de 5,000 usuarios, el cliente tiene errores o falta elegir la aseguradora. No se guarda nada.',
  });
const choque = () =>
  ApiConflictResponse({
    description: 'CONFLICTO: el RUC es de otra aseguradora o la póliza SCTR es de otra empresa.',
  });

/**
 * Consola › Activación › «Cargar por Excel» (T-167 #614, RN-INT-21): el cliente y sus usuarios en un
 * .xlsx, cuando Emifast no funcione. AA (solo su aseguradora, la de su sesión) y SA.
 */
@ApiTags('activación')
@Controller('aseguradora/planilla-excel')
export class PlanillaExcelController {
  constructor(private readonly servicio: PlanillaExcelService) {}

  @Post('revision')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('activacion.aseguradora')
  @recibirArchivo()
  @ApiConsumes('multipart/form-data')
  @cuerpo(false)
  @ApiOperation({
    summary:
      'Revisa el Excel sin guardar ni enviar nada: cliente nuevo o existente, póliza, usuarios nuevos, que se actualizan y con error (RN-INT-21).',
  })
  @ApiOkResponse({ type: RevisionPlanillaRespuesta })
  @invalido()
  @choque()
  @ApiPayloadTooLargeResponse({ description: 'ARCHIVO_GRANDE' })
  revisar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @UploadedFile() archivo: ArchivoSubido,
    @Body() dto: RevisarPlanillaDto,
  ): Promise<RevisionPlanillaRespuesta> {
    return this.servicio.revisar(alcance, archivo, dto.aseguradora_id);
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('activacion.aseguradora')
  @recibirArchivo()
  @ApiConsumes('multipart/form-data')
  @cuerpo(true)
  @ApiOperation({
    summary:
      'Confirma la carga: el cliente y sus usuarios siguen el mismo camino que un envío de Emifast, en lotes de hasta 1,000. Repetir el confirmacion_id no duplica nada (RN-INT-21, RN-INT-10, RN-INT-11).',
  })
  @ApiAcceptedResponse({ type: CargaPlanillaRespuesta })
  @invalido()
  @choque()
  @ApiPayloadTooLargeResponse({ description: 'ARCHIVO_GRANDE' })
  confirmar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @UploadedFile() archivo: ArchivoSubido,
    @Body() dto: ConfirmarPlanillaDto,
    @Req() req: Request,
  ): Promise<CargaPlanillaRespuesta> {
    return this.servicio.confirmar(alcance, archivo, dto, ipDeSolicitud(req));
  }

  @Get(':id')
  @RequierePermiso('activacion.aseguradora')
  @ApiOperation({
    summary: 'Avance y resultado de la carga, con el Excel de errores (enlace de 15 min).',
  })
  @ApiOkResponse({ type: CargaPlanillaRespuesta })
  obtener(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<CargaPlanillaRespuesta> {
    return this.servicio.obtener(alcance, id);
  }
}
