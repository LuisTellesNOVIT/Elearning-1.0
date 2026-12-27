import { Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequiereRol, SinMarca } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { CampanaRespuesta, NotificacionRespuesta } from './campana.dto.js';
import { CampanaService } from './campana.service.js';

/** Campana de los tres portales (07 §12; T-24 #193). Los 5 roles, solo lo propio. */
@ApiTags('notificaciones')
@SinMarca()
@Controller('me/notificaciones')
@RequiereRol('trabajador', 'supervisor', 'admin_empresa', 'admin_aseguradora', 'superadmin')
export class CampanaController {
  constructor(private readonly campana: CampanaService) {}

  @Get()
  @ApiOperation({
    summary:
      'Campana: mis notificaciones más recientes y el total de no leídas. Cada persona ve solo las suyas (RN-SEG-08).',
  })
  @ApiOkResponse({ type: CampanaRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud): Promise<CampanaRespuesta> {
    return this.campana.listar(alcance);
  }

  @Patch(':id/leida')
  @ApiOperation({
    summary:
      'Marca como leída una notificación propia. La de otra persona responde 404 NO_ENCONTRADO (decisión #9).',
  })
  @ApiOkResponse({ type: NotificacionRespuesta })
  marcarLeida(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<NotificacionRespuesta> {
    return this.campana.marcarLeida(alcance, id);
  }
}
