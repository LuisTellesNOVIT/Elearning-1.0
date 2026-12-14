import { Body, Controller, Get, Param, Patch, Req } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { ConfigurarEmpresaDto, EmpresaConfiguracionRespuesta } from './empresas.dto.js';
import { EmpresasService } from './empresas.service.js';

/** Empresas (07 §2): detalle y personalización (HU-A13, #83). */
@ApiTags('organización')
@Controller('empresas')
export class EmpresasController {
  constructor(private readonly servicio: EmpresasService) {}

  @Get(':id')
  @RequierePermiso('empresa.ver')
  @ApiOperation({
    summary:
      'Datos y configuración de la empresa: nota mínima, vigencia, días de alerta, nombre visible y URL firmada del logo (15 minutos). AE su empresa, AA las de su aseguradora, SA todas. Los indicadores de cumplimiento llegan con HU-S01.',
  })
  @ApiOkResponse({ type: EmpresaConfiguracionRespuesta })
  leer(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.servicio.leer(alcance, id);
  }

  @Patch(':id')
  @RequierePermiso('empresa.configurar')
  @ApiOperation({
    summary:
      'Personalización (RN-ORG-06, RN-ORG-07): nota mínima, vigencia, días de alerta, nombre visible del portal y logo (clave del archivo subido con POST /recursos/subidas; null lo quita). No cambia colores, logo ni nombre de la aseguradora. Queda auditado (P-117, #216).',
  })
  @ApiOkResponse({ type: EmpresaConfiguracionRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: parámetros fuera de rango (RN-ORG-06), nombre de más de 60 caracteres, logo inválido o un campo no permitido (RN-ORG-07).',
  })
  configurar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: ConfigurarEmpresaDto,
    @Req() req: Request,
  ) {
    return this.servicio.configurar(alcance, id, dto, req.ip ?? null);
  }
}
