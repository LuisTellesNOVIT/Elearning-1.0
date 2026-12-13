import { Controller, Get } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AlcanceActual, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { InicioRespuesta } from './inicio.dto.js';
import { InicioService } from './inicio.service.js';

/**
 * Resumen de Inicio del trabajador (HU-T02, #62). Solo el rol trabajador, como GET /me/matriculas:
 * un supervisor o admin que se capacita lleva además ese rol (decisión #58).
 */
@ApiTags('inicio')
@Controller('me/inicio')
@RequiereRol('trabajador')
export class InicioController {
  constructor(private readonly servicio: InicioService) {}

  @Get()
  @ApiOperation({
    summary:
      'Inicio de la etapa 1 (#155): cursos obligatorios pendientes por fecha límite (#154) y la matrícula en_curso con actividad más reciente con la lección para «Reanudar». Solo lo propio (RN-SEG-08).',
  })
  @ApiOkResponse({ type: InicioRespuesta })
  @ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO: sin sesión.' })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: no tiene el rol trabajador.' })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud): Promise<InicioRespuesta> {
    return this.servicio.inicio(alcance);
  }
}
