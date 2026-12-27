import { Controller, Get, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Publico } from '../seguridad/decoradores.js';
import { MarcaRespuesta, MarcaResumenRespuesta } from './marcas.dto.js';
import { MarcasService } from './marcas.service.js';

/** Marcas de la página de ingreso (T-172 #625). Públicas, sin token. */
@ApiTags('marcas')
@Publico()
@Controller('marcas')
export class MarcasController {
  constructor(private readonly servicio: MarcasService) {}

  @Get()
  @ApiOperation({ summary: 'Aseguradoras activas, para la página de ingreso (T-172).' })
  @ApiOkResponse({ type: [MarcaResumenRespuesta] })
  listar(): Promise<MarcaResumenRespuesta[]> {
    return this.servicio.listar();
  }

  @Get(':clave')
  @ApiOperation({ summary: 'Una aseguradora activa por su clave (T-172).' })
  @ApiOkResponse({ type: MarcaRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o no está activa.' })
  obtener(@Param('clave') clave: string): Promise<MarcaRespuesta> {
    return this.servicio.obtener(clave);
  }
}
