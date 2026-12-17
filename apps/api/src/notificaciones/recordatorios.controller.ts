import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../auditoria/auditoria.service.js';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { CrearRecordatoriosDto, RecordatoriosRespuesta } from './recordatorios.dto.js';
import { RecordatoriosService } from './recordatorios.service.js';

/** 07-api-rest.md §12, T-79 (#434): recordatorio manual (RN-NOT-07; P-178 #433, P-180 #443). */
@ApiTags('notificaciones')
@Controller('recordatorios')
export class RecordatoriosController {
  constructor(private readonly recordatorios: RecordatoriosService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('automatizacion.gestionar')
  @ApiOperation({
    summary:
      'Envía a los trabajadores elegidos el recordatorio fijo del catálogo (recordatorio_manual), sin texto libre, por el canal de RN-NOT-01; de 21:00 a 07:00 espera a las 07:00 (RN-NOT-02). Solo a usuarios activos con matrícula pendiente, nunca a quien no activó su cuenta; uno al día de Lima por trabajador; cada envío queda auditado (usuario.recordatorio). AE (su empresa) y SA.',
  })
  @ApiAcceptedResponse({ type: RecordatoriosRespuesta })
  @ApiForbiddenResponse({
    description:
      'SIN_PERMISO: solo el admin de empresa y el superadmin (automatizacion.gestionar).',
  })
  @ApiNotFoundResponse({
    description: 'NO_ENCONTRADO: algún usuario no existe o es de otra empresa; no se envía nada.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: «Elige al menos un trabajador.» o «Puedes enviar hasta 500 recordatorios a la vez.».',
  })
  enviar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearRecordatoriosDto,
    @Req() req: Request,
  ): Promise<RecordatoriosRespuesta> {
    return this.recordatorios.enviar(alcance, dto.usuario_ids, ipDeSolicitud(req));
  }
}
