import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  AreaRespuesta,
  CrearAreaDto,
  CrearPuestoDto,
  CrearSedeDto,
  EditarAreaDto,
  EditarPuestoDto,
  EditarSedeDto,
  FiltroEstructuraDto,
  PuestoRespuesta,
  SedeRespuesta,
} from './organizacion.dto.js';
import { OrganizacionService } from './organizacion.service.js';

/** GET: el supervisor y el admin_aseguradora también leen, según su alcance (05 §4, decisión #58). */
const LECTORES = ['supervisor', 'admin_empresa', 'admin_aseguradora', 'superadmin'] as const;

const RespuestasEscritura = () =>
  applyDecorators(
    ApiUnprocessableEntityResponse({
      description: 'VALIDACION: nombre de 2 a 80 caracteres (RN-ORG-04).',
    }),
    ApiConflictResponse({ description: 'CONFLICTO: nombre repetido en la empresa (RN-ORG-04).' }),
  );

/** Estructura de la empresa (07 §2): sedes, áreas y puestos. HU-A02. */
@ApiTags('organización')
@Controller()
export class OrganizacionController {
  constructor(private readonly servicio: OrganizacionService) {}

  // ── Sedes ──
  @Get('sedes')
  @RequiereRol(...LECTORES)
  @ApiOperation({ summary: 'Sedes del alcance; el supervisor ve solo las suyas (RN-SEG-08).' })
  @ApiOkResponse({ type: [SedeRespuesta] })
  listarSedes(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroEstructuraDto) {
    return this.servicio.listarSedes(alcance, filtro.empresa_id);
  }

  @Post('sedes')
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({ summary: 'Crea una sede (RN-ORG-04).' })
  @ApiCreatedResponse({ type: SedeRespuesta })
  @RespuestasEscritura()
  crearSede(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: CrearSedeDto) {
    return this.servicio.crearSede(alcance, dto);
  }

  @Patch('sedes/:id')
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({ summary: 'Edita una sede (RN-ORG-04).' })
  @ApiOkResponse({ type: SedeRespuesta })
  @RespuestasEscritura()
  editarSede(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarSedeDto,
  ) {
    return this.servicio.editarSede(alcance, id, dto);
  }

  @Delete('sedes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({
    summary: 'Elimina (borrado lógico) una sede sin usuarios asignados (RN-ORG-05).',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description: 'CONFLICTO: «Hay N trabajadores en esta sede…» (RN-ORG-05).',
  })
  async eliminarSede(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.servicio.eliminar(alcance, 'sede', id, req.ip ?? null);
  }

  // ── Áreas ──
  @Get('areas')
  @RequiereRol(...LECTORES)
  @ApiOperation({ summary: 'Áreas de la empresa; el supervisor ve todas las de su empresa.' })
  @ApiOkResponse({ type: [AreaRespuesta] })
  listarAreas(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroEstructuraDto) {
    return this.servicio.listarAreas(alcance, filtro.empresa_id);
  }

  @Post('areas')
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({ summary: 'Crea un área (RN-ORG-04).' })
  @ApiCreatedResponse({ type: AreaRespuesta })
  @RespuestasEscritura()
  crearArea(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: CrearAreaDto) {
    return this.servicio.crearArea(alcance, dto);
  }

  @Patch('areas/:id')
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({ summary: 'Edita un área (RN-ORG-04).' })
  @ApiOkResponse({ type: AreaRespuesta })
  @RespuestasEscritura()
  editarArea(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarAreaDto,
  ) {
    return this.servicio.editarArea(alcance, id, dto);
  }

  @Delete('areas/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({ summary: 'Elimina un área sin usuarios asignados (RN-ORG-05).' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'CONFLICTO: usuarios asignados (RN-ORG-05).' })
  async eliminarArea(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.servicio.eliminar(alcance, 'area', id, req.ip ?? null);
  }

  // ── Puestos ──
  @Get('puestos')
  @RequiereRol(...LECTORES)
  @ApiOperation({ summary: 'Puestos de la empresa con su nivel (RN-USR-03).' })
  @ApiOkResponse({ type: [PuestoRespuesta] })
  listarPuestos(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroEstructuraDto) {
    return this.servicio.listarPuestos(alcance, filtro.empresa_id);
  }

  @Post('puestos')
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({ summary: 'Crea un puesto (RN-ORG-04).' })
  @ApiCreatedResponse({ type: PuestoRespuesta })
  @RespuestasEscritura()
  crearPuesto(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: CrearPuestoDto) {
    return this.servicio.crearPuesto(alcance, dto);
  }

  @Patch('puestos/:id')
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({ summary: 'Edita un puesto (RN-ORG-04).' })
  @ApiOkResponse({ type: PuestoRespuesta })
  @RespuestasEscritura()
  editarPuesto(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarPuestoDto,
  ) {
    return this.servicio.editarPuesto(alcance, id, dto);
  }

  @Delete('puestos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('organizacion.gestionar')
  @ApiOperation({ summary: 'Elimina un puesto sin usuarios asignados (RN-ORG-05).' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'CONFLICTO: usuarios asignados (RN-ORG-05).' })
  async eliminarPuesto(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.servicio.eliminar(alcance, 'puesto', id, req.ip ?? null);
  }
}
