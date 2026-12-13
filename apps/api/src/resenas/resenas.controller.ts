import { Body, Controller, Get, Param, Put, Query, Req } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { IdPipe } from '../comun/id-pipe.js';
import type { Lector } from '../cursos/catalogo/visibilidad.js';
import { AlcanceActual, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud, SolicitudConSesion } from '../seguridad/sesion.js';
import {
  FiltroResenasDto,
  GuardarResenaDto,
  GuardarResenaRespuesta,
  ListaResenasRespuesta,
} from './resenas.dto.js';
import { ResenasService } from './resenas.service.js';

const lector = (alcance: AlcanceSolicitud, req: SolicitudConSesion): Lector => ({
  alcance,
  roles: req.sesion?.roles ?? [],
});

/** Reseñas del curso (07 §6, HU-T04 #64). */
@ApiTags('resenas')
@Controller('cursos/:id')
export class ResenasController {
  constructor(private readonly servicio: ResenasService) {}

  @Put('resena')
  @RequiereRol('trabajador')
  @ApiOperation({
    summary:
      'Crea o edita mi reseña: 1 a 5 estrellas y comentario opcional de hasta 600 caracteres; una por trabajador y curso; no con avance 0 % (RN-PRO-09). Curso que no ve: 404 (RN-SEG-08).',
  })
  @ApiOkResponse({ type: GuardarResenaRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: «Elige de 1 a 5 estrellas.» o «El comentario admite hasta 600 caracteres.» (RN-PRO-09).',
  })
  @ApiConflictResponse({
    description:
      'CONFLICTO: sin matrícula no cerrada o con avance 0 %: «Podrás dejar tu reseña cuando avances en el curso.» (RN-PRO-09, P-90 #174).',
  })
  guardar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: SolicitudConSesion,
    @Param('id', IdPipe) id: string,
    @Body() dto: GuardarResenaDto,
  ) {
    return this.servicio.guardar(lector(alcance, req), id, dto);
  }

  @Get('resenas')
  @RequiereRol('trabajador', 'supervisor', 'admin_empresa', 'superadmin')
  @ApiOperation({
    summary:
      'Reseñas publicadas del curso, paginadas, con nombre y cargo del autor, promedio y distribución; las ocultas no se muestran. Cada empresa ve las de sus trabajadores (RN-SEG-08, P-90 #174).',
  })
  @ApiOkResponse({ type: ListaResenasRespuesta })
  listar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: SolicitudConSesion,
    @Param('id', IdPipe) id: string,
    @Query() filtro: FiltroResenasDto,
  ) {
    return this.servicio.listar(lector(alcance, req), id, filtro);
  }
}
