import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../../auditoria/auditoria.service.js';
import { AlcanceActual, RequierePermiso, SinMarca } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  ActualizarModoPruebasDto,
  ActualizarPlantillaCorreoDto,
  ActualizarRolPlantillasDto,
  HistorialPlantillasRespuesta,
  ListaPlantillasCorreoRespuesta,
  ModoPruebasRespuesta,
  PlantillaCorreoRespuesta,
  PruebaPlantillaRespuesta,
} from './plantillas-correo.dto.js';
import { PlantillasCorreoService } from './plantillas-correo.service.js';

const SIN_PERMISO =
  'SIN_PERMISO: solo el admin de empresa, el admin de aseguradora y el superadmin (plantilla.gestionar), cada uno en su alcance.';
const SOLO_NOVIT = 'SIN_PERMISO: solo el superadmin.';
const NO_ENCONTRADO = 'NO_ENCONTRADO: la clave no existe o es de un rol fuera del alcance.';

/** 07-api-rest.md §12, T-135 (#562): plantillas de correo por rol (RN-NOT-08, RN-NOT-09, RN-NOT-10). */
@ApiTags('plantillas-correo')
@Controller('plantillas-correo')
export class PlantillasCorreoController {
  constructor(private readonly plantillas: PlantillasCorreoService) {}

  @Get()
  @RequierePermiso('plantilla.gestionar')
  @ApiOperation({
    summary:
      'Correos del catálogo con su texto, estado y momento vigentes en el alcance de quien consulta, y el modo de pruebas. El superadmin ve los 57; el admin de aseguradora, los de su rol y los de todos; el admin de empresa, los de trabajador, supervisor y admin de empresa y los de todos (RN-NOT-08).',
  })
  @ApiOkResponse({ type: ListaPlantillasCorreoRespuesta })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  listar(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.plantillas.listar(alcance);
  }

  @Patch()
  @RequierePermiso('plantilla.gestionar')
  @ApiOperation({
    summary:
      'Activa o desactiva todos los correos de un rol que no son fijos, en el alcance de quien edita. Los que NOVIT desactivó siguen desactivados. Responde igual que el GET. Queda auditado.',
  })
  @ApiOkResponse({ type: ListaPlantillasCorreoRespuesta })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  @ApiConflictResponse({ description: 'CONFLICTO: todos los correos del rol son fijos.' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: «Elige el rol.».' })
  actualizarRol(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: ActualizarRolPlantillasDto,
    @Req() req: Request,
  ) {
    return this.plantillas.actualizarRol(alcance, dto, ipDeSolicitud(req));
  }

  // Antes de «:clave»: si no, «modo-pruebas» se leería como una clave.
  @Patch('modo-pruebas')
  @RequierePermiso('plantilla.gestionar')
  @ApiOperation({
    summary:
      'Enciende o apaga el modo de pruebas y fija su buzón (RN-NOT-10). Encendido, todo correo va solo a ese buzón, en cualquier ambiente. Solo el superadmin. Queda auditado.',
  })
  @ApiOkResponse({ type: ModoPruebasRespuesta })
  @ApiForbiddenResponse({ description: SOLO_NOVIT })
  @ApiConflictResponse({
    description:
      'CONFLICTO: «El modo de pruebas no se puede apagar: el dominio de correo aún no está verificado.» (sin CORREO_DOMINIO_VERIFICADO=1).',
  })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: «Escribe un correo válido.» o «Escribe el correo de pruebas.».',
  })
  cambiarModo(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: ActualizarModoPruebasDto,
    @Req() req: Request,
  ) {
    return this.plantillas.cambiarModo(alcance, dto, ipDeSolicitud(req));
  }

  @SinMarca()
  @Get('historial')
  @RequierePermiso('plantilla.gestionar')
  @ApiOperation({
    summary:
      'Últimos 50 cambios de las plantillas y del modo de pruebas, de registro_auditoria. Solo el superadmin.',
  })
  @ApiOkResponse({ type: HistorialPlantillasRespuesta })
  @ApiForbiddenResponse({ description: SOLO_NOVIT })
  historial(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.plantillas.historial(alcance);
  }

  @Patch(':clave')
  @RequierePermiso('plantilla.gestionar')
  @ApiOperation({
    summary:
      'Cambia un correo: el texto (asunto, mensaje, botón), solo el superadmin; activa y config, en el alcance de quien edita. En los correos de automatización de una empresa, activa y config se guardan en su automatización. Queda auditado.',
  })
  @ApiOkResponse({ type: PlantillaCorreoRespuesta })
  @ApiForbiddenResponse({ description: `${SIN_PERMISO} El texto, solo el superadmin.` })
  @ApiNotFoundResponse({ description: NO_ENCONTRADO })
  @ApiConflictResponse({
    description:
      'CONFLICTO: «Este correo es de seguridad y acceso: no se puede desactivar.» o «NOVIT desactivó este correo en toda la plataforma.».',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: largo de los textos, una {{variable}} que no es del correo, días (1 a 90), porcentaje (1 a 100) u hora (07:00 a 20:00).',
  })
  actualizar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('clave') clave: string,
    @Body() dto: ActualizarPlantillaCorreoDto,
    @Req() req: Request,
  ) {
    return this.plantillas.actualizar(alcance, clave, dto, ipDeSolicitud(req));
  }

  @Post(':clave/restablecer')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('plantilla.gestionar')
  @ApiOperation({
    summary:
      'Vuelve al texto y al momento originales del catálogo; el estado no cambia. Solo el superadmin. Queda auditado.',
  })
  @ApiOkResponse({ type: PlantillaCorreoRespuesta })
  @ApiForbiddenResponse({ description: SOLO_NOVIT })
  @ApiNotFoundResponse({ description: NO_ENCONTRADO })
  restablecer(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('clave') clave: string,
    @Req() req: Request,
  ) {
    return this.plantillas.restablecer(alcance, clave, ipDeSolicitud(req));
  }

  @Post(':clave/prueba')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('plantilla.gestionar')
  @ApiOperation({
    summary:
      'Envía el correo con datos de ejemplo al buzón de pruebas o, con el modo de pruebas apagado, al correo de quien lo pide. Queda auditado.',
  })
  @ApiOkResponse({ type: PruebaPlantillaRespuesta })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  @ApiNotFoundResponse({ description: NO_ENCONTRADO })
  @ApiConflictResponse({
    description:
      'CONFLICTO: la cuenta no tiene correo o «No se pudo enviar el correo de prueba. Inténtalo otra vez.».',
  })
  probar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('clave') clave: string,
    @Req() req: Request,
  ) {
    return this.plantillas.probar(alcance, clave, ipDeSolicitud(req));
  }
}
