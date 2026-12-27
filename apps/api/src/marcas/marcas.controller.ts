import { Controller, Get, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdPipe } from '../comun/id-pipe.js';
import { Publico, RequiereRol, SinMarca } from '../seguridad/decoradores.js';
import { MarcaDeRegistroRespuesta, MarcaRespuesta, MarcaResumenRespuesta } from './marcas.dto.js';
import { MarcasService } from './marcas.service.js';

/** Marcas de la página de ingreso (T-172 #625): públicas, salvo la compañía de un registro. */
@ApiTags('marcas')
@Controller('marcas')
export class MarcasController {
  constructor(private readonly servicio: MarcasService) {}

  @Publico()
  @Get()
  @ApiOperation({ summary: 'Aseguradoras activas, para la página de ingreso (T-172).' })
  @ApiOkResponse({ type: [MarcaResumenRespuesta] })
  listar(): Promise<MarcaResumenRespuesta[]> {
    return this.servicio.listar();
  }

  /** T-173 (#626): un enlace a un registro de otra compañía cambia a esa, sin mezclarlas. */
  @Get('registro/:id')
  @SinMarca()
  @RequiereRol('superadmin')
  @ApiOperation({
    summary:
      'Compañía a la que pertenece un registro de la consola (empresa, usuario, curso, certificado, ruta o lead). Solo el superadmin; nula si es de todas.',
  })
  @ApiOkResponse({ type: MarcaDeRegistroRespuesta })
  deRegistro(@Param('id', IdPipe) id: string): Promise<MarcaDeRegistroRespuesta> {
    return this.servicio.deRegistro(id);
  }

  @Publico()
  @Get(':clave')
  @ApiOperation({ summary: 'Una aseguradora activa por su clave (T-172).' })
  @ApiOkResponse({ type: MarcaRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o no está activa.' })
  obtener(@Param('clave') clave: string): Promise<MarcaRespuesta> {
    return this.servicio.obtener(clave);
  }
}
