import {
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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  ComunidadRespuesta,
  CrearComunidadDto,
  CrearPublicacionDto,
  EditarComunidadDto,
  FeedRespuesta,
  FiltroComunidadesDto,
  FiltroPublicacionesDto,
  FiltroRankingDto,
  ImagenRespuesta,
  ListaComunidadesRespuesta,
  ListaMiembrosRespuesta,
  PublicacionRespuesta,
  RankingRespuesta,
  UsuarioComunidadDto,
} from './comunidades.dto.js';
import { ComunidadesService } from './comunidades.service.js';
import { PublicacionesService } from './publicaciones.service.js';

/** Tope de transporte de la subida; el de RN-COM-01 (5 MB, 422) lo aplica la regla. */
const TOPE_SUBIDA_BYTES = 25 * 1024 * 1024;

/**
 * Comunidades (07 §11; HU-T09 #87). TR SU AE para leer y participar; solo el admin_empresa
 * (comunidad.gestionar) crea, edita, archiva y asigna miembros y moderadores (RN-COM-09).
 */
@ApiTags('comunidades')
@Controller('comunidades')
export class ComunidadesController {
  constructor(
    private readonly comunidades: ComunidadesService,
    private readonly publicaciones: PublicacionesService,
  ) {}

  @Get()
  @RequiereRol('trabajador', 'supervisor', 'admin_empresa')
  @ApiOperation({
    summary:
      'Comunidades de la persona. Las archivadas no aparecen para TR y SU; el AE las ve con estado=archivada (decisión #112). El supervisor ve además las de tipo sede de sus sedes (P-158) (RN-COM-09).',
  })
  @ApiOkResponse({ type: ListaComunidadesRespuesta })
  listar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() filtro: FiltroComunidadesDto,
  ): Promise<ListaComunidadesRespuesta> {
    return this.comunidades.listar(alcance, filtro);
  }

  @Get('ranking')
  @RequiereRol('trabajador', 'supervisor', 'admin_empresa')
  @ApiOperation({
    summary:
      'Ranking de colaboradores de la empresa: los 10 usuarios activos con más puntos de comunidad en los últimos 30 días (RN-COM-10, RN-SEG-08, P-132).',
  })
  @ApiOkResponse({ type: RankingRespuesta })
  ranking(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() filtro: FiltroRankingDto,
  ): Promise<RankingRespuesta> {
    return this.comunidades.ranking(alcance, filtro.empresa_id);
  }

  @Post()
  @RequierePermiso('comunidad.gestionar')
  @ApiOperation({
    summary:
      'Crea una comunidad de tema, sede o curso y arma sus miembros (RN-COM-09, decisión #44, P-132).',
  })
  @ApiCreatedResponse({ type: ComunidadRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: tipo sede sin sede_id o tipo curso sin curso_id (RN-COM-09).',
  })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearComunidadDto,
  ): Promise<ComunidadRespuesta> {
    return this.comunidades.crear(alcance, dto);
  }

  @Patch(':id')
  @RequierePermiso('comunidad.gestionar')
  @ApiOperation({
    summary:
      'Edita la comunidad o la reactiva con estado = activa (decisión #112). Una archivada no se edita.',
  })
  @ApiOkResponse({ type: ComunidadRespuesta })
  @ApiConflictResponse({
    description:
      'CONFLICTO «Esta comunidad está archivada.» o TRANSICION_INVALIDA al reactivar una activa (08).',
  })
  editar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarComunidadDto,
  ): Promise<ComunidadRespuesta> {
    return this.comunidades.editar(alcance, id, dto);
  }

  @Delete(':id')
  @RequierePermiso('comunidad.gestionar')
  @ApiOperation({
    summary: 'Archiva la comunidad (estado = archivada, archivada_en; decisión #112).',
  })
  @ApiOkResponse({ type: ComunidadRespuesta })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: ya estaba archivada (08).' })
  archivar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<ComunidadRespuesta> {
    return this.comunidades.archivar(alcance, id);
  }

  @Get(':id/miembros')
  @RequierePermiso('comunidad.gestionar')
  @ApiOperation({ summary: 'Miembros de la comunidad (RN-COM-09).' })
  @ApiOkResponse({ type: ListaMiembrosRespuesta })
  miembros(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<ListaMiembrosRespuesta> {
    return this.comunidades.miembros(alcance, id, false);
  }

  @Post(':id/miembros')
  @RequierePermiso('comunidad.gestionar')
  @ApiOperation({
    summary:
      'Agrega un miembro a una comunidad cerrada de tipo tema; las demás se arman solas (decisión #44).',
  })
  @ApiCreatedResponse({ type: ListaMiembrosRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO: la comunidad arma sus miembros sola.' })
  agregarMiembro(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: UsuarioComunidadDto,
  ): Promise<ListaMiembrosRespuesta> {
    return this.comunidades.agregarMiembro(alcance, id, dto.usuario_id);
  }

  @Delete(':id/miembros/:usuarioId')
  @RequierePermiso('comunidad.gestionar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Quita un miembro de una comunidad cerrada de tipo tema.' })
  @ApiNoContentResponse({ description: 'Quitado.' })
  async quitarMiembro(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Param('usuarioId', IdPipe) usuarioId: string,
  ): Promise<void> {
    await this.comunidades.quitarMiembro(alcance, id, usuarioId);
  }

  @Get(':id/moderadores')
  @RequierePermiso('comunidad.gestionar')
  @ApiOperation({ summary: 'Moderadores de la comunidad (decisión #44).' })
  @ApiOkResponse({ type: ListaMiembrosRespuesta })
  moderadores(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ): Promise<ListaMiembrosRespuesta> {
    return this.comunidades.miembros(alcance, id, true);
  }

  @Post(':id/moderadores')
  @RequierePermiso('comunidad.gestionar')
  @ApiOperation({ summary: 'Nombra moderador a un miembro (decisiones #44 y #113).' })
  @ApiCreatedResponse({ type: ListaMiembrosRespuesta })
  nombrarModerador(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: UsuarioComunidadDto,
  ): Promise<ListaMiembrosRespuesta> {
    return this.comunidades.nombrarModerador(alcance, id, dto.usuario_id);
  }

  @Delete(':id/moderadores/:usuarioId')
  @RequierePermiso('comunidad.gestionar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Quita el rol de moderador; sigue como miembro.' })
  @ApiNoContentResponse({ description: 'Quitado.' })
  async quitarModerador(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Param('usuarioId', IdPipe) usuarioId: string,
  ): Promise<void> {
    await this.comunidades.quitarModerador(alcance, id, usuarioId);
  }

  @Post(':id/imagenes')
  @RequiereRol('trabajador', 'supervisor', 'admin_empresa')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: TOPE_SUBIDA_BYTES, files: 1 } }),
  )
  @ApiOperation({
    summary:
      'Sube la imagen de una publicación (JPG o PNG de hasta 5 MB por su contenido real) y devuelve su imagen_key. Solo quien participa en una comunidad activa (RN-COM-01, P-132).',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['archivo'],
      properties: { archivo: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: ImagenRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION «La imagen debe ser JPG o PNG de hasta 5 MB.» (manda sobre el 413).',
  })
  subirImagen(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @UploadedFile() archivo: { buffer: Buffer } | undefined,
  ): Promise<ImagenRespuesta> {
    return this.comunidades.subirImagen(alcance, id, archivo);
  }

  @Get(':id/publicaciones')
  @RequiereRol('trabajador', 'supervisor', 'admin_empresa')
  @ApiOperation({
    summary:
      'Feed de la comunidad con los filtros tipo y sin_responder. Lo oculto por moderación solo lo ve su autor (RN-COM-07, RN-COM-09).',
  })
  @ApiOkResponse({ type: FeedRespuesta })
  feed(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Query() filtro: FiltroPublicacionesDto,
  ): Promise<FeedRespuesta> {
    return this.publicaciones.feed(alcance, id, filtro);
  }

  @Post(':id/publicaciones')
  @RequiereRol('trabajador', 'supervisor', 'admin_empresa')
  @ApiOperation({
    summary:
      'Publica una pregunta, anuncio, encuesta, evento o práctica. Anuncios y eventos, solo el admin y quien modera (RN-COM-01, RN-COM-02, RN-COM-04, RN-COM-05, RN-LOG-03).',
  })
  @ApiCreatedResponse({ type: PublicacionRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: límites de RN-COM-01, 04 y 05.' })
  @ApiConflictResponse({
    description: 'CONFLICTO «Esta comunidad está archivada.» (decisión #112).',
  })
  publicar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: CrearPublicacionDto,
  ): Promise<PublicacionRespuesta> {
    return this.publicaciones.publicar(alcance, id, dto);
  }
}
