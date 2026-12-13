import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import {
  type AlcanceSolicitud,
  AlcanceActual,
  noEncontrado,
  RequierePermiso,
} from '../seguridad/index.js';
import { ConexionesSsoService } from './conexiones-sso.service.js';
import {
  ActualizarConexionSsoDto,
  ConexionSsoDto,
  CrearConexionSsoDto,
  ListarConexionesSsoQuery,
} from './sso.dto.js';

/** Un id que no es UUID no existe: 404 igual que uno ajeno (decisión #9). */
const idConexion = new ParseUUIDPipe({ exceptionFactory: () => noEncontrado() });

/**
 * `/sso` (07-api-rest.md, sección 1; decisión #8): conexiones SSO de la empresa. Roles AE y SA
 * con el permiso sso.gestionar (RN-SEG-08); el admin de empresa solo ve y cambia las de su empresa.
 */
@ApiTags('sso')
@RequierePermiso('sso.gestionar')
@Controller('sso')
export class ConexionesSsoController {
  constructor(private readonly servicio: ConexionesSsoService) {}

  @Get()
  @ApiOperation({ summary: 'Lista las conexiones SSO de la empresa (RN-SEG-10, RN-SEG-08).' })
  @ApiOkResponse({ type: ConexionSsoDto, isArray: true })
  listar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() filtro: ListarConexionesSsoQuery,
  ): Promise<ConexionSsoDto[]> {
    return this.servicio.listar(alcance, filtro.empresa_id);
  }

  @Post()
  @ApiOperation({
    summary: 'Crea una conexión SSO: proveedor, dominio permitido y activa (RN-SEG-10).',
  })
  @ApiCreatedResponse({ type: ConexionSsoDto })
  @ApiConflictResponse({ description: 'CONFLICTO: ya existe esa conexión para ese dominio.' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: dominio o proveedor inválidos.' })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearConexionSsoDto,
    @Req() req: Request,
  ): Promise<ConexionSsoDto> {
    return this.servicio.crear(alcance, dto, req.ip);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cambia el proveedor, el dominio permitido o si está activa.' })
  @ApiOkResponse({ type: ConexionSsoDto })
  @ApiConflictResponse({ description: 'CONFLICTO: ya existe esa conexión para ese dominio.' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: dominio o proveedor inválidos.' })
  actualizar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', idConexion) id: string,
    @Body() dto: ActualizarConexionSsoDto,
    @Req() req: Request,
  ): Promise<ConexionSsoDto> {
    return this.servicio.actualizar(alcance, id, dto, req.ip);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Elimina una conexión SSO (queda auditado).' })
  @ApiNoContentResponse({ description: 'Eliminada.' })
  eliminar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', idConexion) id: string,
    @Req() req: Request,
  ): Promise<void> {
    return this.servicio.eliminar(alcance, id, req.ip);
  }
}
