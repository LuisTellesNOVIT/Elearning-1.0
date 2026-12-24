import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../../auditoria/auditoria.service.js';
import { IdPipe } from '../../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  ActualizarAutomatizacionDto,
  AutomatizacionRespuesta,
  ConsultaEnviosDto,
  CrearAutomatizacionDto,
  FiltroAutomatizacionesDto,
  ListaAutomatizacionesRespuesta,
  ListaEnviosRespuesta,
} from './automatizaciones.dto.js';
import { AutomatizacionesService } from './automatizaciones.service.js';

const SIN_PERMISO =
  'SIN_PERMISO: solo el admin de empresa (su empresa) y el superadmin (automatizacion.gestionar).';
const VALIDACION =
  'VALIDACION: «Indica los días: de 1 a 90.», «Los días van de 1 a 90.», «Los días van de 0 a 90.», «Escribe el nombre de la automatización.», «Elige un mensaje del catálogo de este evento.» o, para el superadmin, «Elige la empresa.».';

/** 07-api-rest.md §12, HU-A08 (#81): automatizaciones de recordatorio (P-112 #211, P-113 #212). */
@ApiTags('automatizaciones')
@Controller('automatizaciones')
export class AutomatizacionesController {
  constructor(private readonly automatizaciones: AutomatizacionesService) {}

  @Get()
  @RequierePermiso('automatizacion.gestionar')
  @ApiOperation({
    summary:
      'Automatizaciones de la empresa, con sus envíos, y el catálogo de mensajes de cada evento con la vista previa en correo y en WhatsApp (P-113). Cada empresa empieza con una por evento (T-135). El superadmin ve todas o filtra por empresa_id.',
  })
  @ApiOkResponse({ type: ListaAutomatizacionesRespuesta })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroAutomatizacionesDto) {
    return this.automatizaciones.listar(alcance, filtro.empresa_id);
  }

  @Post()
  @RequierePermiso('automatizacion.gestionar')
  @ApiOperation({
    summary:
      'Crea una automatización: evento, días (0 a 90; obligatorio de 1 a 90 en curso_por_vencer, certificado_por_vencer e inactividad) y un mensaje del catálogo de ese evento, sin texto propio ni canal: el canal lo decide RN-NOT-01 en cada envío (P-112, P-113). Queda auditada.',
  })
  @ApiCreatedResponse({ type: AutomatizacionRespuesta })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  @ApiUnprocessableEntityResponse({ description: VALIDACION })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearAutomatizacionDto,
    @Req() req: Request,
  ) {
    return this.automatizaciones.crear(alcance, dto, ipDeSolicitud(req));
  }

  @Patch(':id')
  @RequierePermiso('automatizacion.gestionar')
  @ApiOperation({
    summary:
      'Cambia el nombre, los días, el mensaje o activa = false para desactivarla: no hay DELETE (P-112). El evento no cambia. Queda auditada.',
  })
  @ApiOkResponse({ type: AutomatizacionRespuesta })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otra empresa.' })
  @ApiUnprocessableEntityResponse({ description: VALIDACION })
  actualizar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: ActualizarAutomatizacionDto,
    @Req() req: Request,
  ) {
    return this.automatizaciones.actualizar(alcance, id, dto, ipDeSolicitud(req));
  }
}

/** 07-api-rest.md §12, HU-A08 (#81): bitácora de envíos con su estado de entrega (RN-NOT-03). */
@ApiTags('automatizaciones')
@Controller('envios')
export class EnviosController {
  constructor(private readonly automatizaciones: AutomatizacionesService) {}

  @Get()
  @RequierePermiso('automatizacion.gestionar')
  @ApiOperation({
    summary:
      'Bitácora de envíos de la empresa, del más reciente al más antiguo, 50 por página: fecha, destinatario con el correo o el celular enmascarado, plantilla, canal, estado de entrega e intentos (RN-NOT-03). Filtra por automatización, canal y estado. El superadmin ve todas las empresas o una con empresa_id.',
  })
  @ApiOkResponse({ type: ListaEnviosRespuesta })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() consulta: ConsultaEnviosDto) {
    return this.automatizaciones.envios(alcance, consulta);
  }
}
