import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  AccionRespuesta,
  CrearComentarioDto,
  CrearReporteDto,
  ListaReportesRespuesta,
  MejorRespuestaDto,
  PublicacionRespuesta,
  ReporteContenidoRespuesta,
  ResolucionRespuesta,
  ResolverReportesDto,
  VotoDto,
} from './comunidades.dto.js';
import { ModeracionService } from './moderacion.service.js';
import { PublicacionesService } from './publicaciones.service.js';

const TR_SU_AE = ['trabajador', 'supervisor', 'admin_empresa'] as const;

/** Publicaciones y comentarios de las comunidades (07 §11; HU-T09 #87). */
@ApiTags('comunidades')
@Controller()
export class PublicacionesController {
  constructor(
    private readonly publicaciones: PublicacionesService,
    private readonly moderacion: ModeracionService,
  ) {}

  @Delete('publicaciones/:id')
  @RequiereRol(...TR_SU_AE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Elimina una publicación: el autor, el admin y quien modera. Los puntos se mantienen; eliminar lo ya eliminado es 409 TRANSICION_INVALIDA (RN-COM-09, RN-LOG-03, P-142).',
  })
  @ApiNoContentResponse({ description: 'Eliminada.' })
  async eliminarPublicacion(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    await this.publicaciones.eliminarPublicacion(alcance, id);
  }

  @Post('publicaciones/:id/comentarios')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({
    summary:
      'Comenta o responde a un comentario (un nivel). Avisa al autor de la pregunta en la campana (RN-COM-08, RN-COM-03, RN-LOG-03).',
  })
  @ApiCreatedResponse({ type: PublicacionRespuesta })
  comentar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: CrearComentarioDto,
  ): Promise<PublicacionRespuesta> {
    return this.publicaciones.comentar(alcance, id, dto);
  }

  @Delete('comentarios/:id')
  @RequiereRol(...TR_SU_AE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Elimina un comentario, con las reglas de la publicación (RN-COM-09).' })
  @ApiNoContentResponse({ description: 'Eliminado.' })
  async eliminarComentario(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    await this.publicaciones.eliminarComentario(alcance, id);
  }

  @Post('publicaciones/:id/reaccion')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({ summary: 'Marca «útil». No suma puntos (RN-LOG-03).' })
  @ApiCreatedResponse({ type: AccionRespuesta })
  reaccionar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<AccionRespuesta> {
    return this.publicaciones.reaccionar(alcance, id, true);
  }

  @Delete('publicaciones/:id/reaccion')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({ summary: 'Quita «útil».' })
  @ApiOkResponse({ type: AccionRespuesta })
  quitarReaccion(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<AccionRespuesta> {
    return this.publicaciones.reaccionar(alcance, id, false);
  }

  @Post('publicaciones/:id/voto')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({
    summary: 'Vota en una encuesta; se puede cambiar hasta su cierre (RN-COM-04).',
  })
  @ApiCreatedResponse({ type: AccionRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO: la encuesta ya cerró.' })
  votar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: VotoDto,
  ): Promise<AccionRespuesta> {
    return this.publicaciones.votar(alcance, id, dto.opcion);
  }

  @Post('publicaciones/:id/asistencia')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({ summary: '«Asistiré» (RN-COM-05).' })
  @ApiCreatedResponse({ type: AccionRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO «No quedan cupos.» o «El evento ya pasó.».' })
  asistir(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<AccionRespuesta> {
    return this.publicaciones.asistencia(alcance, id, true);
  }

  @Delete('publicaciones/:id/asistencia')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({ summary: 'Retira el «Asistiré» hasta la fecha del evento (RN-COM-05, P-132).' })
  @ApiOkResponse({ type: AccionRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO «El evento ya pasó.».' })
  retirarAsistencia(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<AccionRespuesta> {
    return this.publicaciones.asistencia(alcance, id, false);
  }

  @Post('publicaciones/:id/lectura')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({ summary: '«Leído» de un anuncio; repetido no duplica (RN-COM-06).' })
  @ApiCreatedResponse({ type: AccionRespuesta })
  leer(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<AccionRespuesta> {
    return this.publicaciones.leer(alcance, id);
  }

  @Post('publicaciones/:id/mejor-respuesta')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({
    summary:
      'Elige la mejor respuesta y marca la pregunta resuelta: el autor o quien modera (RN-COM-03, P-158).',
  })
  @ApiCreatedResponse({ type: PublicacionRespuesta })
  mejorRespuesta(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: MejorRespuestaDto,
  ): Promise<PublicacionRespuesta> {
    return this.publicaciones.mejorRespuesta(alcance, id, dto.comentario_id);
  }

  @Post('reportes-contenido')
  @RequiereRol(...TR_SU_AE)
  @ApiOperation({
    summary:
      'Reporta una publicación o un comentario. Con 3 reportes abiertos se oculta (RN-COM-07, P-132).',
  })
  @ApiCreatedResponse({ type: ReporteContenidoRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO «Ya reportaste este contenido.».' })
  reportar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearReporteDto,
  ): Promise<ReporteContenidoRespuesta> {
    return this.publicaciones.reportar(alcance, dto);
  }

  @Get('reportes-contenido')
  @RequierePermiso('comunidad.moderar')
  @ApiOperation({
    summary:
      'Contenido con reportes abiertos de las comunidades que la persona modera (RN-COM-07, decisión #113, P-158).',
  })
  @ApiOkResponse({ type: ListaReportesRespuesta })
  listarReportes(@AlcanceActual() alcance: AlcanceSolicitud): Promise<ListaReportesRespuesta> {
    return this.moderacion.listar(alcance);
  }

  @Patch('reportes-contenido')
  @RequierePermiso('comunidad.moderar')
  @ApiOperation({
    summary:
      'Marca revisados o descartados los reportes abiertos de un contenido. Nadie resuelve los de lo suyo (RN-COM-07, decisión #113).',
  })
  @ApiOkResponse({ type: ResolucionRespuesta })
  resolverReportes(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: ResolverReportesDto,
  ): Promise<ResolucionRespuesta> {
    return this.moderacion.resolver(alcance, dto);
  }
}
