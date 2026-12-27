import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiGoneResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../../auditoria/auditoria.service.js';
import { IdPipe } from '../../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, SoloMarca } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  ConsultaCalificacionesDto,
  ConsultaResumenDto,
  ExportacionDto,
  ExportacionRespuesta,
  ListaCalificacionesRespuesta,
  ResumenCalificacionesRespuesta,
} from './calificaciones.dto.js';
import { CalificacionesService } from './calificaciones.service.js';
import { ExportacionesService } from './exportaciones.service.js';

/** Calificaciones (07 §9, HU-A06 #72): pantalla de lectura y exportación. */
@ApiTags('calificaciones')
@Controller('calificaciones')
export class CalificacionesController {
  constructor(
    private readonly calificaciones: CalificacionesService,
    private readonly exportaciones: ExportacionesService,
  ) {}

  @Get('resumen')
  @RequierePermiso('calificacion.ver')
  @ApiOperation({
    summary:
      'KPIs, distribución de notas y aprobación por curso y sede, con los mismos filtros de la lista (RN-CER-07, P-107). Supervisor: su sede; admin de aseguradora y superadmin: su alcance o la empresa indicada (P-99).',
  })
  @ApiOkResponse({ type: ResumenCalificacionesRespuesta })
  resumen(@AlcanceActual() alcance: AlcanceSolicitud, @Query() consulta: ConsultaResumenDto) {
    return this.calificaciones.resumen(alcance, consulta);
  }

  @Get()
  @RequierePermiso('calificacion.ver')
  @ApiOperation({
    summary:
      'Lista por trabajador o detalle plano, una fila por trabajador y curso (RN-CER-07, P-96). Filtros q, curso_id, sede_id, estado (incluye requieren_accion), vista y page. Primero los que requieren acción; 50 por página.',
  })
  @ApiOkResponse({ type: ListaCalificacionesRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() consulta: ConsultaCalificacionesDto) {
    return this.calificaciones.listar(alcance, consulta);
  }

  @SoloMarca()
  @Post('exportaciones')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('calificacion.exportar')
  @ApiOperation({
    summary:
      'Genera en cola el Excel de todas las calificaciones o el CSV de lo filtrado (RN-CER-08). Más de 5,000 filas: «Te enviaremos el archivo por correo» (RN-CER-09). Queda auditada (RN-SEG-12). El supervisor no exporta (403).',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'UUID; repetirlo devuelve la misma exportación (DF §10).',
  })
  @ApiAcceptedResponse({ type: ExportacionRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: tipo inválido o, para AA y SA, «Elige la empresa.» (P-99).',
  })
  @ApiConflictResponse({
    description: 'CONFLICTO: la Idempotency-Key ya se usó en otra exportación.',
  })
  exportar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: ExportacionDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() req: Request,
  ) {
    return this.exportaciones.crear(alcance, dto, clave, ipDeSolicitud(req));
  }
}

/**
 * Exportaciones (07 §9): estado y URL firmada. La reutiliza HU-A10 (#74) para el PDF y el Excel del
 * reporte de avance: calificacion.exportar y reporte.exportar los tienen los mismos roles (AE AA SA).
 */
@ApiTags('calificaciones')
@Controller('exportaciones')
export class ExportacionesController {
  constructor(private readonly exportaciones: ExportacionesService) {}

  @Get(':id')
  @RequierePermiso('calificacion.exportar')
  @ApiOperation({
    summary:
      'Estado de la exportación y, si está lista, su URL firmada de 15 minutos. El archivo vence a las 24 horas. Solo la ve quien la pidió.',
  })
  @ApiOkResponse({ type: ExportacionRespuesta })
  @ApiGoneResponse({ description: 'ENLACE_VENCIDO: pasaron las 24 horas del archivo.' })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.exportaciones.obtener(alcance, id);
  }
}
