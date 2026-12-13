import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { FiltroTableroDto, TableroRespuesta } from './tablero.dto.js';
import { TableroService } from './tablero.service.js';

/** 07-api-rest.md §13: GET /tablero (SU AE AA SA, permiso tablero.ver). HU-A01 (#71). */
@ApiTags('reportes')
@Controller('tablero')
export class TableroController {
  constructor(private readonly servicio: TableroService) {}

  @Get()
  @RequierePermiso('tablero.ver')
  @ApiOperation({
    summary:
      'Indicadores del tablero (RN-REP-04, decisión #30): cumplimiento, trabajadores al día, vencidos y por vencer, avance por sede y cursos críticos, según el alcance (RN-SEG-08): el supervisor su sede, el admin de empresa su empresa, el admin de aseguradora sus empresas y el superadmin todas (consolidado o una con empresa_id, P-99).',
  })
  @ApiOkResponse({ type: TableroRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: empresa_id no es un identificador.' })
  obtener(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() filtro: FiltroTableroDto,
  ): Promise<TableroRespuesta> {
    return this.servicio.tablero(alcance, filtro.empresa_id);
  }
}
