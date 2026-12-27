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
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../auditoria/auditoria.service.js';
import { ExportacionRespuesta } from '../certificacion/calificaciones/calificaciones.dto.js';
import { IdPipe } from '../comun/id-pipe.js';
import { CifrasPrivadasRespuesta } from '../privacidad/privacidad.dto.js';
import { AlcanceActual, RequierePermiso, SoloMarca } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { ExportacionesReporteService } from './exportaciones-reporte.service.js';
import { ProgramadosService } from './programados.service.js';
import {
  CrearProgramadoDto,
  ExportarReporteDto,
  FiltroProgramadosDto,
  FiltroReporteDto,
  ListaProgramadosRespuesta,
  ProgramadoRespuesta,
  ReporteAvanceRespuesta,
  ReporteCertificadosRespuesta,
  ReporteCursosRespuesta,
} from './reporte-avance.dto.js';
import { ReporteAvanceService } from './reporte-avance.service.js';
import { ReporteCursosService } from './reporte-cursos.service.js';

/**
 * 07-api-rest.md §13, HU-A10 (#74): reporte de avance (RN-REP-01, RN-REP-03, RN-REP-04), su PDF y
 * su Excel en el servidor (P-101 #199) y los envíos programados (RN-REP-02, P-102 #200).
 */
@ApiTags('reportes')
@Controller('reportes')
export class ReportesController {
  constructor(
    private readonly avance: ReporteAvanceService,
    private readonly cursos: ReporteCursosService,
    private readonly exportaciones: ExportacionesReporteService,
    private readonly programados: ProgramadosService,
  ) {}

  @Get('avance')
  @RequierePermiso('reporte.ver')
  @ApiOperation({
    summary:
      'Datos del reporte de avance (P-100): indicadores, cumplimiento por área, ranking de sedes, cursos críticos y detalle por trabajador, con la misma función de RN-REP-04 que el Tablero. El supervisor ve su sede; AA y SA consolidan sus empresas o una con empresa_id (P-99). La vista imprimible del portal usa estos datos.',
  })
  @ApiOkResponse({ type: ReporteAvanceRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: el trabajador no ve el reporte (RN-REP-01).' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroReporteDto) {
    return this.avance.obtener(alcance, filtro.empresa_id);
  }

  @Get('cursos')
  @RequierePermiso('reporte.ver')
  @ApiOperation({
    summary:
      'Pestaña «Por curso» (T-83, P-178): avance de RN-REP-04 y aprobación de RN-CER-07 de cada curso con matrículas no cerradas, en el alcance del reporte de avance. Solo lectura.',
  })
  @ApiOkResponse({ type: ReporteCursosRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: el trabajador no ve el reporte (RN-REP-01).' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  porCurso(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroReporteDto) {
    return this.cursos.porCurso(alcance, filtro.empresa_id);
  }

  @Get('cursos-privados')
  @RequierePermiso('reporte.ver')
  @ApiOperation({
    summary:
      'Cantidades de los cursos que no muestran personas (RN-SEG-15): los sensibles, para el gestor y el asesor de un plan de salud; todos, para una empresa cliente. Con menos de 5 personas, «Menos de 5 personas». A los demás les responde nivel «detalle» y sin cursos.',
  })
  @ApiOkResponse({ type: CifrasPrivadasRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: sin reporte.ver.' })
  cursosPrivados(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.cursos.privados(alcance);
  }

  @Get('certificados')
  @RequierePermiso('reporte.ver')
  @ApiOperation({
    summary:
      'Pestaña «Certificados y vencimientos» (T-83, P-178): certificados vigentes, por vencer y vencidos, y los que vencen en el mes en curso y los 11 siguientes, en el alcance del reporte de avance. Solo lectura.',
  })
  @ApiOkResponse({ type: ReporteCertificadosRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: el trabajador no ve el reporte (RN-REP-01).' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  certificados(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroReporteDto) {
    return this.cursos.certificados(alcance, filtro.empresa_id);
  }

  @SoloMarca()
  @Post('avance/pdf')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('reporte.exportar')
  @ApiOperation({
    summary:
      'Genera en cola el PDF del reporte con el diseño de la vista imprimible, la marca FeSeguros y «Plataforma operada por NOVIT Learning» (RN-REP-03): crea una exportación reporte_avance_pdf que se consulta con GET /exportaciones/{id}; vence a las 24 horas. Queda auditada (RN-SEG-12). El supervisor no exporta (403).',
  })
  @ApiAcceptedResponse({ type: ExportacionRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: para AA y SA, «Elige la empresa.».' })
  pdf(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: ExportarReporteDto,
    @Req() req: Request,
  ) {
    return this.exportaciones.crear(
      alcance,
      'reporte_avance_pdf',
      dto.empresa_id,
      ipDeSolicitud(req),
    );
  }

  @SoloMarca()
  @Post('avance/excel')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('reporte.exportar')
  @ApiOperation({
    summary:
      'Genera en cola el Excel del reporte con las hojas «Indicadores» y «Trabajadores» (P-101): crea una exportación reporte_avance_xlsx que se consulta con GET /exportaciones/{id}; vence a las 24 horas. Queda auditada (RN-SEG-12). El supervisor no exporta (403).',
  })
  @ApiAcceptedResponse({ type: ExportacionRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: para AA y SA, «Elige la empresa.».' })
  excel(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: ExportarReporteDto,
    @Req() req: Request,
  ) {
    return this.exportaciones.crear(
      alcance,
      'reporte_avance_xlsx',
      dto.empresa_id,
      ipDeSolicitud(req),
    );
  }

  @Get('programados')
  @RequierePermiso('reporte.programar')
  @ApiOperation({
    summary:
      'Envíos programados de la empresa (RN-REP-02), con la próxima ejecución y el estado de la última. El superadmin puede filtrar por empresa_id.',
  })
  @ApiOkResponse({ type: ListaProgramadosRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroProgramadosDto) {
    return this.programados.listar(alcance, filtro.empresa_id);
  }

  @Post('programados')
  @RequierePermiso('reporte.programar')
  @ApiOperation({
    summary:
      'Programa el envío del reporte de avance (P-102): semanal (lunes 08:00) o mensual (día 1, 08:00), hora de Lima; un canal, de 1 a 10 correos o de 1 a 10 celulares de usuarios que aceptaron WhatsApp; PDF, Excel o ambos. Sin PATCH: se elimina y se crea otra. El superadmin indica empresa_id.',
  })
  @ApiCreatedResponse({ type: ProgramadoRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: «Agrega al menos un destinatario.», «Puedes agregar hasta 10 destinatarios.», «{valor} no es un correo válido.», «{celular} no aceptó recibir WhatsApp de la plataforma.», «Por ahora solo se programa el reporte de avance.» o «Elige la empresa.».',
  })
  @ApiConflictResponse({ description: 'CONFLICTO: «WhatsApp no está activo en la plataforma.».' })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearProgramadoDto,
    @Req() req: Request,
  ) {
    return this.programados.crear(alcance, dto, ipDeSolicitud(req));
  }

  @Delete('programados/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('reporte.programar')
  @ApiOperation({ summary: 'Elimina un envío programado; queda auditado.' })
  @ApiNoContentResponse({ description: 'Eliminado.' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otra empresa.' })
  async eliminar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.programados.eliminar(alcance, id, ipDeSolicitud(req));
  }
}
