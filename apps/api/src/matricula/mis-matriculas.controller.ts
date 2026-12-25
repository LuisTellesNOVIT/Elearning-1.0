import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { AlcanceActual, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  AutoinscripcionDto,
  ListaMatriculasRespuesta,
  MatriculaRespuesta,
  ReinicioDto,
  ReinicioRespuesta,
} from './matricula.dto.js';
import { MatriculaService } from './matricula.service.js';
import { ReinicioPruebaService } from './reinicio-prueba.service.js';

/**
 * Matrículas propias del trabajador (07 §6, HU-T03 #63). Solo el rol trabajador: un supervisor o
 * admin que se capacita lleva además ese rol (CP-SEG-22, decisión #58); sin él, 403.
 */
@ApiTags('matricula')
@Controller('me/matriculas')
@RequiereRol('trabajador')
export class MisMatriculasController {
  constructor(
    private readonly servicio: MatriculaService,
    private readonly reinicio: ReinicioPruebaService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Mis cursos con avance entero y estado visible; no muestra las cerradas (RN-PRO-03, RN-CER-07, decisiones #10 y #29).',
  })
  @ApiOkResponse({ type: ListaMatriculasRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.servicio.misMatriculas(alcance);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Autoinscripción en un curso publicado, visible para su empresa y no obligatorio; origen autoinscripcion (RN-PRO-10, decisión #20).',
  })
  @ApiCreatedResponse({ type: MatriculaRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: curso_id no es un identificador.' })
  @ApiConflictResponse({
    description:
      'CONFLICTO: ya tiene una matrícula abierta (RN-PRO-01), lo aprobó y sigue vigente (RN-RUT-03), el curso está archivado (RN-CUR-04) o es obligatorio (RN-PRO-10, #154).',
  })
  inscribirme(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: AutoinscripcionDto) {
    return this.servicio.autoinscribir(alcance, dto.curso_id);
  }

  @Post('reinicio')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      '«Volver a empezar (solo pruebas)»: cierra mi matrícula del curso, revoca su certificado y abre una nueva en 0 % o, con conservar_avance, con sus lecciones hechas. No existe en producción (RN-PRO-11).',
  })
  @ApiCreatedResponse({ type: ReinicioRespuesta })
  @ApiNotFoundResponse({
    description: 'NO_ENCONTRADO: en producción, sin matrícula del curso o curso no visible.',
  })
  reiniciar(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: ReinicioDto) {
    return this.reinicio.reiniciar(alcance, dto.curso_id, dto.conservar_avance);
  }
}
