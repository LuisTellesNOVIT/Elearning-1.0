import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  CantidadPreguntasDto,
  CantidadPreguntasRespuesta,
  EvaluacionDto,
  EvaluacionRespuesta,
} from './evaluacion.dto.js';
import { EvaluacionService } from './evaluacion.service.js';

/** Evaluación final del curso (07 §8, HU-A05 #69). Roles AE SA, permiso `evaluacion.configurar`. */
@ApiTags('evaluación final')
@Controller('cursos')
export class EvaluacionController {
  constructor(private readonly evaluaciones: EvaluacionService) {}

  @Get(':id/evaluacion')
  @RequierePermiso('evaluacion.configurar')
  @ApiOperation({
    summary:
      'Configuración de la evaluación final del curso, con el banco, sus preguntas y el aviso del sorteo (RN-EVA-01, RN-BAN-07). Sin evaluación, los valores por defecto y configurada: false.',
  })
  @ApiOkResponse({ type: EvaluacionRespuesta })
  @ApiForbiddenResponse({
    description:
      'SIN_PERMISO: el admin de empresa ante un curso del catálogo general (RN-BAN-01, decisión #21).',
  })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: curso inexistente o de otra empresa.' })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.evaluaciones.obtener(alcance, id);
  }

  @Put(':id/evaluacion')
  @RequierePermiso('evaluacion.configurar')
  @ApiOperation({
    summary:
      'Configura sorteo, nota mínima, intentos, espera, tiempo límite y si se muestran las respuestas (RN-EVA-01, RN-EVA-04 a 06, RN-EVA-09, RN-BAN-01). En cursos del catálogo general solo el superadmin.',
  })
  @ApiOkResponse({ type: EvaluacionRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION por campo: sorteo de 5 a 50 y ≤ preguntas del banco, nota de 11.0 a 20.0, 3 intentos, 24 h y tiempo de 5 a 180 min.',
  })
  @ApiConflictResponse({
    description:
      'CONFLICTO: el banco no es el del curso (RN-BAN-01, CP-BAN-10) o el curso aún no tiene banco.',
  })
  @ApiForbiddenResponse({
    description: 'SIN_PERMISO: el admin de empresa ante un curso del catálogo general (CP-BAN-14).',
  })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: curso inexistente o de otra empresa.' })
  guardar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EvaluacionDto,
  ) {
    return this.evaluaciones.guardar(alcance, id, dto);
  }
}

/** Cantidad de preguntas de todos los cursos del catálogo general a la vez (#565). Solo el superadmin. */
@ApiTags('evaluación final')
@Controller('evaluaciones')
export class CantidadPreguntasController {
  constructor(private readonly evaluaciones: EvaluacionService) {}

  @Get('cantidad-preguntas')
  @RequierePermiso('evaluacion.configurar')
  @ApiOperation({
    summary: 'Preguntas por evaluación que usan hoy los cursos del catálogo general (RN-EVA-01).',
  })
  @ApiOkResponse({ type: CantidadPreguntasRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: solo el superadmin.' })
  cantidad(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.evaluaciones.cantidadGeneral(alcance);
  }

  @Put('cantidad-preguntas')
  @RequierePermiso('evaluacion.configurar')
  @ApiOperation({
    summary:
      'Pone 5, 10 o 20 preguntas en todos los cursos del catálogo general (RN-EVA-01). Vale para los próximos intentos. No cambia los cursos cuyo banco no alcanza ni los propios de una empresa.',
  })
  @ApiOkResponse({ type: CantidadPreguntasRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: la cantidad no es 5, 10 ni 20.' })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: solo el superadmin.' })
  cambiarCantidad(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: CantidadPreguntasDto) {
    return this.evaluaciones.cambiarCantidadGeneral(alcance, dto.cantidad_sorteo);
  }
}
