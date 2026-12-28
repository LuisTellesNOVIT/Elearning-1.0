import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, SinMarca } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  AltaMiembroEquipoRespuesta,
  CrearMiembroEquipoDto,
  ListaEquipoRespuesta,
  MiembroEquipoRespuesta,
} from './equipo.dto.js';
import { EquipoService } from './equipo.service.js';
import { InvitacionRespuesta } from './usuarios.dto.js';

const ip = (req: Request): string | null => req.ip ?? null;

/**
 * «Equipo» de la consola (HU-S06 #325, P-157 #321; 07 §3). Solo el superadmin, con la clave
 * `equipo.gestionar` (05 §4); los demás roles reciben 403 SIN_PERMISO (CP-USR-22). Un {id} que no es
 * admin_aseguradora ni superadmin responde 404 NO_ENCONTRADO.
 */
@ApiTags('usuarios')
@SinMarca()
@Controller('consola/usuarios')
export class EquipoController {
  constructor(private readonly servicio: EquipoService) {}

  @Get()
  @RequierePermiso('equipo.gestionar')
  @ApiOperation({
    summary:
      'Admin de aseguradora y superadmin con su rol, aseguradora y estado; sin trabajadores, supervisores ni admins de empresa (RN-SEG-08, RN-USR-08).',
  })
  @ApiOkResponse({ type: ListaEquipoRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.servicio.listar(alcance);
  }

  @Post()
  @RequierePermiso('equipo.gestionar')
  @ApiOperation({
    summary:
      '«+ Agregar»: cuenta invitada sin empresa, con el enlace de 7 días por correo; se activa con POST /auth/activar y el 2FA de su rol (RN-USR-01..05, RN-USR-08, RN-SEG-04, RN-SEG-12).',
  })
  @ApiCreatedResponse({ type: AltaMiembroEquipoRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION por campo (RN-USR-01 a RN-USR-04; el correo es obligatorio). «Elige la aseguradora.» si hay más de una.',
  })
  @ApiConflictResponse({
    description:
      'CONFLICTO: documento o correo ya usado por otra cuenta sin empresa (decisiones #116 y #118). CORREO_LIMITE: el correo ya está en 2 cuentas (#117).',
  })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearMiembroEquipoDto,
    @Req() req: Request,
  ) {
    return this.servicio.crear(alcance, dto, ip(req));
  }

  @Post(':id/desactivar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('equipo.gestionar')
  @ApiOperation({
    summary:
      'Baja lógica: pasa a inactivo y conserva el historial (RN-USR-06). A sí mismo: 403 «No puedes cambiar tu propio acceso.»; al último superadmin activo: 409 CONFLICTO (RN-USR-08).',
  })
  @ApiOkResponse({ type: MiembroEquipoRespuesta })
  @ApiConflictResponse({
    description:
      'CONFLICTO «Debe quedar al menos un superadmin activo.» o TRANSICION_INVALIDA (ya inactivo).',
  })
  desactivar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ) {
    return this.servicio.desactivar(alcance, id, ip(req));
  }

  @Post(':id/reenviar-invitacion')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('equipo.gestionar')
  @ApiOperation({
    summary:
      'Enlace nuevo de 7 días por correo; anula el anterior. Solo a un invitado (409) y uno por hora (429 LIMITE con Retry-After) (RN-USR-05).',
  })
  @ApiOkResponse({ type: InvitacionRespuesta })
  @ApiConflictResponse({
    description: 'CONFLICTO: «Solo se reenvía la invitación a un usuario invitado.»',
  })
  @ApiTooManyRequestsResponse({ description: 'LIMITE, con Retry-After.' })
  reenviar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ) {
    return this.servicio.reenviarInvitacion(alcance, id, ip(req));
  }
}
