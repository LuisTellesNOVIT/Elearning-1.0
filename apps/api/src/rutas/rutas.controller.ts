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
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../auditoria/auditoria.service.js';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  AsignacionRespuesta,
  AsignarRutaDto,
  CrearRutaDto,
  EditarRutaDto,
  ListaAsignacionesRespuesta,
  ListaRutasRespuesta,
  RutaRespuesta,
} from './rutas.dto.js';
import { RutasService } from './rutas.service.js';

const VALIDACION_CURSOS =
  'VALIDACION: sin cursos, con más de 30 o con un curso repetido (RN-RUT-01); un curso no publicado; o un prerrequisito que no es un curso anterior de la ruta: «El prerrequisito debe ser un curso anterior de la ruta.» (RN-RUT-04, P-109 #208).';

/**
 * Rutas de aprendizaje, lado admin (07 §5; HU-A07, #80). Todas con ruta.gestionar: el admin de
 * empresa en la suya y el superadmin en todas. El supervisor y el trabajador reciben 403.
 */
@ApiTags('rutas')
@Controller('rutas')
@RequierePermiso('ruta.gestionar')
export class RutasController {
  constructor(private readonly servicio: RutasService) {}

  @Get()
  @ApiOperation({
    summary:
      'Rutas de la empresa (el superadmin ve todas), primero las activas, con sus cursos en orden, la duración y cuántas asignaciones tienen.',
  })
  @ApiOkResponse({ type: ListaRutasRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.servicio.listar(alcance);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Crea la ruta en borrador (08) con de 1 a 30 cursos sin repetir, del catálogo general o propios y publicados, en orden y con su prerrequisito (RN-RUT-01, RN-RUT-04).',
  })
  @ApiCreatedResponse({ type: RutaRespuesta })
  @ApiUnprocessableEntityResponse({ description: VALIDACION_CURSOS })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearRutaDto,
    @Req() req: Request,
  ) {
    return this.servicio.crear(alcance, dto, ipDeSolicitud(req));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ruta con sus cursos en orden y sus prerrequisitos.' })
  @ApiOkResponse({ type: RutaRespuesta })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.servicio.obtener(alcance, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Edita nombre, descripción, cursos y estado. Estados (08, P-111 #210): borrador → activa (con 1 a 30 cursos), activa → archivada y archivada → activa; no se borra una ruta: se archiva. Agregar un curso a una ruta activa matricula en él, en cola, a quienes la tienen asignada; quitarlo o cambiar el orden no cierra matrículas. Activar una archivada vuelve a matricular.',
  })
  @ApiOkResponse({ type: RutaRespuesta })
  @ApiUnprocessableEntityResponse({ description: VALIDACION_CURSOS })
  @ApiConflictResponse({
    description: 'TRANSICION_INVALIDA: el cambio de estado no está en 08 (P-111, #210).',
  })
  editar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarRutaDto,
    @Req() req: Request,
  ) {
    return this.servicio.editar(alcance, id, dto, ipDeSolicitud(req));
  }

  @Get(':id/asignaciones')
  @ApiOperation({
    summary:
      'Asignaciones de la ruta con tipo, destino, plazo y cuántas matrículas creó y omitió, con el motivo (P-111 #210, P-143 #276).',
  })
  @ApiOkResponse({ type: ListaAsignacionesRespuesta })
  asignaciones(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.servicio.asignaciones(alcance, id);
  }

  @Post(':id/asignaciones')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Asigna la ruta activa a un puesto, área, sede o trabajador de su empresa y matricula en cola a los trabajadores no inactivos que coinciden, también a los que lleguen después, con origen ruta, sin duplicar (RN-PRO-01) ni matricular en un curso aprobado y vigente (RN-RUT-03). Con plazo_dias fija matricula.fecha_limite (RN-RUT-02, P-110 #209). Responde con proceso en_cola.',
  })
  @ApiCreatedResponse({ type: AsignacionRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: tipo, objetivo_id o plazo_dias inválidos.',
  })
  @ApiConflictResponse({
    description:
      'CONFLICTO: la ruta está en borrador o archivada: «Activa la ruta antes de asignarla.» (P-111 #210); o ya está asignada a ese destino (P-143 #276).',
  })
  asignar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: AsignarRutaDto,
    @Req() req: Request,
  ) {
    return this.servicio.asignar(alcance, id, dto, ipDeSolicitud(req));
  }

  @Delete(':id/asignaciones/:asignacionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Quita la asignación: deja de matricular a quienes lleguen después y no cierra matrículas (P-111, #210).',
  })
  @ApiNoContentResponse({ description: 'Asignación quitada.' })
  async quitarAsignacion(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Param('asignacionId', IdPipe) asignacionId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.servicio.quitarAsignacion(alcance, id, asignacionId, ipDeSolicitud(req));
  }
}
