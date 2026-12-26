import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { MENSAJES_REPASO } from '@novit/reglas';
import type { Request } from 'express';
import { ipDeSolicitud } from '../auditoria/auditoria.service.js';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { ConfiguracionRepasoService } from './configuracion-repaso.service.js';
import { MisRepasosService } from './mis-repasos.service.js';
import {
  ConfigRepasoRespuesta,
  GuardarConfigRepasoDto,
  RepasoRespuesta,
  ResponderRepasoDto,
  ResultadosRepasoRespuesta,
} from './repasos.dto.js';
import { ResultadosRepasoService } from './resultados-repaso.service.js';

const NO_CONFIGURA =
  'SIN_PERMISO: solo el admin de empresa, el admin de aseguradora y el superadmin (empresa.configurar).';

/** 07-api-rest.md §8, T-160 (#601): configuración y resultados del repaso. */
@ApiTags('repasos')
@Controller('repasos')
export class RepasosController {
  constructor(
    private readonly configuracion: ConfiguracionRepasoService,
    private readonly resultados: ResultadosRepasoService,
  ) {}

  @Get('configuracion')
  @RequierePermiso('empresa.configurar')
  @ApiOperation({
    summary:
      'Configuración vigente del repaso y de quién es (RN-RPS-01): la aseguradora y NOVIT ven la general; la empresa, la suya o la general. Incluye los cursos que se pueden elegir.',
  })
  @ApiOkResponse({ type: ConfigRepasoRespuesta })
  @ApiForbiddenResponse({ description: NO_CONFIGURA })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud): Promise<ConfigRepasoRespuesta> {
    return this.configuracion.obtener(alcance);
  }

  @Put('configuracion')
  @RequierePermiso('empresa.configurar')
  @ApiOperation({
    summary:
      'Guarda la configuración general o la de la empresa (RN-RPS-02). Vale para los repasos que aún no se crean. Queda auditado.',
  })
  @ApiOkResponse({ type: ConfigRepasoRespuesta })
  @ApiForbiddenResponse({ description: NO_CONFIGURA })
  @ApiUnprocessableEntityResponse({
    description: `VALIDACION: «${MENSAJES_REPASO.dias}», «${MENSAJES_REPASO.diasRepetidos}», «${MENSAJES_REPASO.preguntas}», «${MENSAJES_REPASO.plazo}» o «${MENSAJES_REPASO.cursos}».`,
  })
  guardar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: GuardarConfigRepasoDto,
    @Req() req: Request,
  ): Promise<ConfigRepasoRespuesta> {
    return this.configuracion.guardar(alcance, dto, ipDeSolicitud(req));
  }

  @Delete('configuracion')
  @RequierePermiso('empresa.configurar')
  @ApiOperation({
    summary: 'La empresa quita la suya y vuelve a la general (RN-RPS-01). Queda auditado.',
  })
  @ApiOkResponse({ type: ConfigRepasoRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: solo el admin de empresa.' })
  usarGeneral(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: Request,
  ): Promise<ConfigRepasoRespuesta> {
    return this.configuracion.usarGeneral(alcance, ipDeSolicitud(req));
  }

  @Get('resultados')
  @RequierePermiso('reporte.ver')
  @ApiOperation({
    summary:
      'Repasos de los últimos 90 días en el alcance de quien consulta: cuántos respondieron, aciertos por curso y las preguntas que más se fallan (RN-RPS-07). El supervisor, solo de sus sedes.',
  })
  @ApiOkResponse({ type: ResultadosRepasoRespuesta })
  verResultados(@AlcanceActual() alcance: AlcanceSolicitud): Promise<ResultadosRepasoRespuesta> {
    return this.resultados.obtener(alcance);
  }
}

/** 07-api-rest.md §8, T-160 (#601): el repaso del trabajador. Lo ajeno responde 404. */
@ApiTags('repasos')
@Controller('me/repasos')
@RequiereRol('trabajador')
export class MisRepasosController {
  constructor(private readonly servicio: MisRepasosService) {}

  @Get(':id')
  @ApiOperation({
    summary:
      'El repaso propio con sus preguntas. La corrección viene solo en las ya respondidas (RN-RPS-05).',
  })
  @ApiOkResponse({ type: RepasoRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otra persona.' })
  abrir(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<RepasoRespuesta> {
    return this.servicio.abrir(alcance, id);
  }

  @Post(':id/respuestas')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Responde una pregunta y devuelve el repaso con su corrección (RN-RPS-05). Con la última queda respondido. No cambia la nota, el certificado ni los puntos (RN-RPS-06).',
  })
  @ApiOkResponse({ type: RepasoRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otra persona.' })
  @ApiConflictResponse({ description: `CONFLICTO: «${MENSAJES_REPASO.yaRespondida}»` })
  @ApiGoneResponse({ description: `ENLACE_VENCIDO: «${MENSAJES_REPASO.cerrado}»` })
  @ApiUnprocessableEntityResponse({ description: `VALIDACION: «${MENSAJES_REPASO.sinMarcar}»` })
  responder(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: ResponderRepasoDto,
  ): Promise<RepasoRespuesta> {
    return this.servicio.responder(alcance, id, dto);
  }
}
