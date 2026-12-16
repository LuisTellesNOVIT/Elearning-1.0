import { Controller, Get } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AlcanceActual, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { LogrosRespuesta, RendimientoRespuesta } from './logros.dto.js';
import { LogrosService } from './logros.service.js';
import { RendimientoService } from './rendimiento.service.js';

/**
 * Logros y Mi rendimiento del trabajador (07 §6, HU-T10 #88). Solo el rol trabajador y solo lo
 * propio (RN-LOG-08): no hay parámetro de usuario, y un `usuario_id` en la consulta se ignora
 * (CP-LOG-07). Sin el rol, 403 SIN_PERMISO.
 */
@ApiTags('logros')
@Controller('me')
@RequiereRol('trabajador')
export class LogrosController {
  constructor(
    private readonly logros: LogrosService,
    private readonly rendimiento: RendimientoService,
  ) {}

  @Get('logros')
  @ApiOperation({
    summary:
      'Logros propios: puntos, nivel y puntos para el siguiente, racha en semanas, las 9 insignias con su fecha y los últimos 20 movimientos (RN-LOG-01 a RN-LOG-08, P-133 #254).',
  })
  @ApiOkResponse({ type: LogrosRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: sin el rol trabajador (RN-LOG-08).' })
  misLogros(@AlcanceActual() alcance: AlcanceSolicitud): Promise<LogrosRespuesta> {
    return this.logros.misLogros(alcance);
  }

  @Get('rendimiento')
  @ApiOperation({
    summary:
      'Mi rendimiento del año en curso (hora de Lima): avance general, promedio de notas, horas, certificados vigentes y por vencer, evolución de notas, notas por curso y horas por mes (RN-EVA-08, RN-CER-04, P-134 #255).',
  })
  @ApiOkResponse({ type: RendimientoRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: sin el rol trabajador (RN-SEG-08).' })
  miRendimiento(@AlcanceActual() alcance: AlcanceSolicitud): Promise<RendimientoRespuesta> {
    return this.rendimiento.miRendimiento(alcance);
  }
}
