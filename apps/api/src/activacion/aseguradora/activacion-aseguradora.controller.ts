import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ipDeSolicitud } from '../../auditoria/auditoria.service.js';
import { IdPipe } from '../../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  ActivacionAseguradoraRespuesta,
  DescartarInclusionDto,
  EnviarInclusionesDto,
  FiltroActivacionAseguradoraDto,
  InclusionDescartadaRespuesta,
  KitReenviadoRespuesta,
} from './activacion-aseguradora.dto.js';
import { ActivacionAseguradoraService } from './activacion-aseguradora.service.js';
import { TIPO_XLSX } from './cotizacion-inclusiones.js';

/**
 * 07-api-rest.md §14 · Activación por empresa (HU-S05 #79): AA y SA con el permiso
 * `activacion.aseguradora` (05 §4, P-120 #219). El admin_aseguradora ve solo sus empresas y el
 * superadmin todas (RN-SEG-08, decisión #58); lo de otra aseguradora responde 404.
 */
@ApiTags('activación')
@Controller('aseguradora')
export class ActivacionAseguradoraController {
  constructor(private readonly servicio: ActivacionAseguradoraService) {}

  @Get('activacion')
  @RequierePermiso('activacion.aseguradora')
  @ApiOperation({
    summary:
      'Activación por empresa: indicadores, % por empresa (RN-ACT-13), sello, fuera de planilla (RN-ACT-11) y «sin arranque» (RN-ACT-15, decisión #41). Solo empresas con póliza vigente; filtro estado (P-149 #295).',
  })
  @ApiOkResponse({ type: ActivacionAseguradoraRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: estado no es un filtro válido.' })
  resumen(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() filtro: FiltroActivacionAseguradoraDto,
  ): Promise<ActivacionAseguradoraRespuesta> {
    return this.servicio.resumen(alcance, filtro.estado);
  }

  @Post('inclusiones/enviar-emifast')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('activacion.aseguradora')
  @ApiOperation({
    summary:
      'Mientras no haya API de Emifast, genera el Excel de las inclusiones seleccionadas (RUC, póliza, documento, nombres, apellidos, cargo, sede y fecha de aprobación) y las marca enviada_emifast, con la fecha y quién las envió en la auditoría (RN-ACT-11, P-120 #219, P-149 #295).',
  })
  @ApiProduces(TIPO_XLSX)
  @ApiOkResponse({ description: 'inclusiones-emifast-AAAA-MM-DD.xlsx' })
  @ApiConflictResponse({
    description:
      'TRANSICION_INVALIDA: alguna inclusión ya no está pendiente (08 · Inclusión SCTR); no se marca ninguna.',
  })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: ids vacío, repetido o inválido.' })
  async enviarEmifast(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() cuerpo: EnviarInclusionesDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { archivo } = await this.servicio.enviarEmifast(alcance, cuerpo.ids, ipDeSolicitud(req));
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(archivo.contenido, {
      type: archivo.tipo,
      disposition: `attachment; filename="${archivo.nombre}"`,
      length: archivo.contenido.length,
    });
  }

  @Post('inclusiones/:id/descartar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('activacion.aseguradora')
  @ApiOperation({
    summary:
      'Descarta una inclusión pendiente o enviada a Emifast, con motivo de 3 a 200 caracteres que queda en la auditoría. Si el documento llega después en una planilla, se concilia igual a incluido (RN-ACT-11, P-120 #219, P-149 #295).',
  })
  @ApiOkResponse({ type: InclusionDescartadaRespuesta })
  @ApiConflictResponse({
    description: 'TRANSICION_INVALIDA: la inclusión ya está incluida o descartada.',
  })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION «Escribe el motivo del descarte (3 a 200 caracteres).»',
  })
  descartar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() cuerpo: DescartarInclusionDto,
    @Req() req: Request,
  ): Promise<InclusionDescartadaRespuesta> {
    return this.servicio.descartar(alcance, id, cuerpo.motivo, ipDeSolicitud(req));
  }

  @Post('empresas/:empresa_id/kit')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('activacion.aseguradora')
  @ApiOperation({
    summary:
      '«Reenviar kit»: reenvía por correo el Kit de arranque (afiche y QR) a los admin de la empresa; nunca por WhatsApp. Un doble clic dentro de 10 minutos no duplica el correo (RN-ACT-16, P-149 #295).',
  })
  @ApiAcceptedResponse({ type: KitReenviadoRespuesta })
  @ApiConflictResponse({
    description:
      'CONFLICTO: «La empresa aún no tiene enlace de activación.» o «La empresa no tiene un admin con correo. Nombra uno desde Clientes.»',
  })
  reenviarKit(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('empresa_id', IdPipe) empresaId: string,
    @Req() req: Request,
  ): Promise<KitReenviadoRespuesta> {
    return this.servicio.reenviarKit(alcance, empresaId, ipDeSolicitud(req));
  }
}
