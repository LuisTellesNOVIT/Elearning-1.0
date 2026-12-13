import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ROLES } from '@novit/reglas';
import { IdPipe } from '../../comun/id-pipe.js';
import { AlcanceActual, RequiereRol } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud, SolicitudConSesion } from '../../seguridad/sesion.js';
import {
  CursoDetalleRespuesta,
  FiltroCatalogoDto,
  ListaCatalogoRespuesta,
} from './catalogo.dto.js';
import { CatalogoService } from './catalogo.service.js';
import type { Lector } from './visibilidad.js';

const lector = (alcance: AlcanceSolicitud, req: SolicitudConSesion): Lector => ({
  alcance,
  roles: req.sesion?.roles ?? [],
});

/** Lecturas de cursos (07 §4) para los 5 roles: TR SU AE AA SA (HU-T03 #63, HU-T04 #64). */
@ApiTags('cursos')
@Controller('cursos')
@RequiereRol(...ROLES)
export class CatalogoController {
  constructor(private readonly servicio: CatalogoService) {}

  @Get()
  @ApiOperation({
    summary:
      'Catálogo visible para el usuario: general + propios de su empresa, solo publicados, con búsqueda y filtro por categoría (RN-SEG-08, RN-PRO-10, RN-CUR-04).',
  })
  @ApiOkResponse({ type: ListaCatalogoRespuesta })
  listar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: SolicitudConSesion,
    @Query() filtro: FiltroCatalogoDto,
  ) {
    return this.servicio.listar(lector(alcance, req), filtro);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Detalle con módulos, lecciones y mi matrícula; un borrador, un archivado sin matrícula o un curso de otra empresa responde 404 (RN-SEG-08, RN-CUR-04, RN-RUT-04).',
  })
  @ApiOkResponse({ type: CursoDetalleRespuesta })
  obtener(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: SolicitudConSesion,
    @Param('id', IdPipe) id: string,
  ) {
    return this.servicio.obtener(lector(alcance, req), id);
  }
}
