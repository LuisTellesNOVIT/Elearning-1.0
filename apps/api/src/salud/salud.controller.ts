import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { Publico } from '../seguridad/decoradores.js';
import { SaludRespuesta } from './salud.dto.js';

export const VERSION_API = '0.0.0';

@ApiTags('salud')
@Publico()
@Controller('salud')
export class SaludController {
  constructor(@Inject(CONFIGURACION) private readonly config: Configuracion) {}

  @Get()
  @ApiOperation({ summary: 'Estado de la API. Público, sin token.' })
  @ApiOkResponse({ type: SaludRespuesta })
  obtener(): SaludRespuesta {
    return {
      estado: 'ok',
      servicio: 'novit-learning-api',
      version: VERSION_API,
      entorno: this.config.APP_ENTORNO,
      fecha: new Date().toISOString(),
    };
  }
}
