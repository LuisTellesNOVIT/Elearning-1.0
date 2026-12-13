import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { MatricularDto, ResultadoMatriculaRespuesta } from './matricula.dto.js';
import { MatriculaService } from './matricula.service.js';

/**
 * Matrícula por la empresa (07 §6; T-26, #233; propuesta de P-82, #160): el botón «Matricular
 * trabajadores» de la pestaña Matriculados. Admin de empresa (los suyos) y superadmin.
 */
@ApiTags('matricula')
@Controller('matriculas')
export class MatriculasController {
  constructor(private readonly servicio: MatriculaService) {}

  @Post()
  @RequierePermiso('matricula.gestionar')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Matricula de 1 a 1,000 trabajadores en un curso publicado con origen admin, en no_iniciado y con la nota mínima copiada (RN-EVA-04). Matricula al resto y responde cuántas se crearon y a quiénes se omitió, con el nombre y el motivo; con una sola persona, el motivo es un 409 (RN-PRO-01, RN-RUT-03, decisión #104).',
  })
  @ApiCreatedResponse({ type: ResultadoMatriculaRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: curso_id o usuario_ids no son identificadores, usuario_ids vacío o con más de 1,000, o fecha_limite inválida.',
  })
  @ApiConflictResponse({
    description:
      'CONFLICTO: el curso no está publicado o está archivado (RN-CUR-04); con una sola persona, ya tiene una matrícula abierta (RN-PRO-01), lo aprobó y sigue vigente (RN-RUT-03), está de baja (RN-USR-06) o no tiene el rol trabajador.',
  })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: sin matricula.gestionar.' })
  @ApiNotFoundResponse({
    description:
      'NO_ENCONTRADO: el curso o algún trabajador no existe o está fuera del alcance (otra empresa).',
  })
  matricular(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: MatricularDto) {
    return this.servicio.matricular(alcance, dto);
  }
}
