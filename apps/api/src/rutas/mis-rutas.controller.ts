import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AlcanceActual, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { ListaMisRutasRespuesta } from './mis-rutas.dto.js';
import { MisRutasService } from './mis-rutas.service.js';

/**
 * Mis rutas (07 §5; HU-T11, #85). Solo el rol trabajador, como GET /me/matriculas: un supervisor o
 * admin que se capacita lleva además ese rol (decisión #58); sin él, 403.
 */
@ApiTags('rutas')
@Controller('me/rutas')
@RequiereRol('trabajador')
export class MisRutasController {
  constructor(private readonly servicio: MisRutasService) {}

  @Get()
  @ApiOperation({
    summary:
      'Rutas activas asignadas al trabajador (por puesto, área, sede o a su nombre) con su avance y sus cursos en orden, con el estado visible (RN-CER-07), la fecha límite y el candado «Primero aprueba X» (RN-RUT-04). Las archivadas no aparecen (P-109 #208, P-111 #210). Solo lo propio (RN-SEG-08).',
  })
  @ApiOkResponse({ type: ListaMisRutasRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.servicio.misRutas(alcance);
  }
}
