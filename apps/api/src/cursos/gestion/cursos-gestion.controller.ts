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
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { IdPipe } from '../../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  CategoriaRespuesta,
  CrearCursoDto,
  CrearLeccionDto,
  CrearModuloDto,
  CrearSubtituloDto,
  CursoGestionRespuesta,
  CursoListaRespuesta,
  EditarCursoDto,
  EditarLeccionDto,
  EditarModuloDto,
  FiltroCursosGestionDto,
  HistorialVersionesRespuesta,
  LeccionEditadaRespuesta,
  ModuloEditadoRespuesta,
  PedirSubidaDto,
  RecursoRespuesta,
  RegistrarScormDto,
  ResultadoEdicionRespuesta,
  SubidaRespuesta,
  SubtituloRespuesta,
} from './cursos-gestion.dto.js';
import { CursosGestionService } from './cursos-gestion.service.js';
import { EstructuraService } from './estructura.service.js';
import { RecursosService } from './recursos.service.js';

const ip = (req: Request): string | null => req.ip ?? null;

/**
 * Escrituras de cursos (07 §4, HU-A03 #67): AE y SA con `curso.gestionar`. El admin_empresa edita
 * los cursos de su empresa; los del catálogo general, solo el superadmin (decisión #21): 403 para
 * los demás, 404 fuera del alcance (RN-SEG-08). Las lecturas del catálogo (`GET /cursos`,
 * `GET /cursos/{id}`) son de HU-T03/T04; el editor lee por `GET /gestion/cursos` (propuesto).
 */
@ApiTags('cursos')
@Controller()
export class CursosGestionController {
  constructor(
    private readonly cursos: CursosGestionService,
    private readonly estructura: EstructuraService,
  ) {}

  // ── Lectura del editor (propuesta de la pregunta de HU-A03) ──

  @Get('gestion/cursos')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Cursos que administra el usuario: los de su empresa en todo estado y los generales publicados (solo lectura). Con catalogo=general (solo SA), los cursos generales en todo estado con su uso (P-139, #260).',
  })
  @ApiOkResponse({ type: [CursoListaRespuesta] })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: catalogo=general sin ser superadmin.' })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroCursosGestionDto) {
    return this.cursos.listar(alcance, filtro);
  }

  @Get('gestion/categorias')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({ summary: 'Categorías para el selector del editor de cursos.' })
  @ApiOkResponse({ type: [CategoriaRespuesta] })
  categorias(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.cursos.categorias(alcance);
  }

  @Get('gestion/cursos/:id')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary: 'Curso con módulos, lecciones, materiales y lo que falta para publicar.',
  })
  @ApiOkResponse({ type: CursoGestionRespuesta })
  detalle(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.cursos.detalle(alcance, id);
  }

  @Get('gestion/cursos/:id/versiones')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      '«Historial de versiones» del editor, de solo lectura: cada versión con su fecha, desde registro_auditoria (T-80 #435; P-178 #433, punto 12; RN-CUR-05). Mismo alcance que GET /gestion/cursos/{id}.',
  })
  @ApiOkResponse({ type: HistorialVersionesRespuesta })
  versiones(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.cursos.versiones(alcance, id);
  }

  // ── Curso ──

  @Post('cursos')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Crea el curso en borrador con su código y su banco de preguntas (RN-CUR-01, RN-CUR-08, RN-BAN-01).',
  })
  @ApiCreatedResponse({ type: CursoGestionRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: título de 5 a 120 o código 2–6 A-Z0-9.',
  })
  @ApiConflictResponse({
    description: 'CONFLICTO: «Ya existe un curso con ese título.» o código repetido.',
  })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearCursoDto,
    @Req() req: Request,
  ) {
    return this.cursos.crear(alcance, dto, ip(req));
  }

  @Patch('cursos/:id')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Edita los datos generales, la portada y la ficha del curso: instructor, «Lo que aprenderás», habilidades y video de presentación (RN-CUR-01, RN-CUR-03, RN-CUR-08, RN-CUR-11). No crea versión (decisión #158). El código solo cambia en borrador.',
  })
  @ApiOkResponse({ type: CursoGestionRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: portada fuera de RN-CUR-03, título, código o ficha fuera de RN-CUR-11.',
  })
  @ApiConflictResponse({
    description: 'CONFLICTO: título o código repetido, o código de un curso publicado.',
  })
  editar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarCursoDto,
    @Req() req: Request,
  ) {
    return this.cursos.editar(alcance, id, dto, ip(req));
  }

  @Delete('cursos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Elimina (borrado lógico) un curso sin matrículas activas (RN-CUR-04; propuesta de P-79, #157).',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description:
      'CONFLICTO: «El curso tiene matrículas activas. Archívalo en lugar de eliminarlo.» o «Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.» (P-139, #260).',
  })
  async eliminar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.cursos.eliminar(alcance, id, ip(req));
  }

  @Post('cursos/:id/publicar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Publica si cumple RN-CUR-02 y RN-BAN-07 y no lleva contenido «[MUESTRA]» donde no se permite (decisión #24).',
  })
  @ApiOkResponse({ type: CursoGestionRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: «Para publicar falta: portada, evaluación final.»; `fields` lista cada faltante.',
  })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: el curso ya está publicado.' })
  publicar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ) {
    return this.cursos.publicar(alcance, id, ip(req));
  }

  @Post('cursos/:id/archivar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Archiva un curso publicado: no admite matrículas nuevas y mantiene las existentes (RN-CUR-04).',
  })
  @ApiOkResponse({ type: CursoGestionRespuesta })
  @ApiConflictResponse({
    description:
      'TRANSICION_INVALIDA: solo se archiva un curso publicado. CONFLICTO: «Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.» (P-139, #260).',
  })
  archivar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ) {
    return this.cursos.archivar(alcance, id, ip(req));
  }

  // ── Módulos ──

  @Post('cursos/:id/modulos')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({ summary: 'Agrega un módulo al final del curso.' })
  @ApiCreatedResponse({ type: ModuloEditadoRespuesta })
  crearModulo(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: CrearModuloDto,
  ) {
    return this.estructura.crearModulo(alcance, id, dto);
  }

  @Patch('modulos/:id')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({ summary: 'Cambia el título o la posición del módulo.' })
  @ApiOkResponse({ type: ModuloEditadoRespuesta })
  editarModulo(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarModuloDto,
  ) {
    return this.estructura.editarModulo(alcance, id, dto);
  }

  @Delete('modulos/:id')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary: 'Elimina el módulo con sus lecciones; en un curso publicado crea versión (RN-CUR-05).',
  })
  @ApiOkResponse({ type: ResultadoEdicionRespuesta })
  @ApiConflictResponse({
    description: 'CONFLICTO: lecciones con avance o notas de quien ya terminó.',
  })
  eliminarModulo(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ) {
    return this.estructura.eliminarModulo(alcance, id, ip(req));
  }

  // ── Lecciones ──

  @Post('modulos/:id/lecciones')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Agrega una lección con su contenido principal y sus materiales (RN-CUR-09); en un curso publicado crea versión (RN-CUR-05).',
  })
  @ApiCreatedResponse({ type: LeccionEditadaRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: texto > 50,000, enlace sin https, archivo de otro tipo.',
  })
  crearLeccion(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: CrearLeccionDto,
    @Req() req: Request,
  ) {
    return this.estructura.crearLeccion(alcance, id, dto, ip(req));
  }

  @Patch('lecciones/:id')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Edita la lección. Si cambia su contenido principal en un curso publicado, crea la versión N+1 (RN-CUR-05; P-80, #158).',
  })
  @ApiOkResponse({ type: LeccionEditadaRespuesta })
  editarLeccion(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarLeccionDto,
    @Req() req: Request,
  ) {
    return this.estructura.editarLeccion(alcance, id, dto, ip(req));
  }

  @Delete('lecciones/:id')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({ summary: 'Elimina la lección; en un curso publicado crea versión (RN-CUR-05).' })
  @ApiOkResponse({ type: ResultadoEdicionRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO: avance o notas de quien ya terminó el curso.' })
  eliminarLeccion(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ) {
    return this.estructura.eliminarLeccion(alcance, id, ip(req));
  }
}

/** Archivos, SCORM y subtítulos de los cursos (07 §4; subtítulos: propuesta de P-81, #159). */
@ApiTags('cursos')
@Controller()
export class RecursosController {
  constructor(private readonly recursos: RecursosService) {}

  @Post('recursos/subidas')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Pide la URL firmada para subir el archivo directo al almacenamiento; luego POST /recursos/{id}/confirmar (RN-CUR-06).',
  })
  @ApiCreatedResponse({ type: SubidaRespuesta })
  @ApiPayloadTooLargeResponse({
    description: 'ARCHIVO_GRANDE: «El archivo supera el máximo de N MB.»',
  })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: tipo de archivo no admitido o portada fuera de RN-CUR-03.',
  })
  pedirSubida(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: PedirSubidaDto) {
    return this.recursos.pedirSubida(alcance, dto);
  }

  @Get('recursos/:id')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary: 'Archivo del curso con el estado de su paquete SCORM (propuesto en HU-A03).',
  })
  @ApiOkResponse({ type: RecursoRespuesta })
  leer(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.recursos.leer(alcance, id);
  }

  @Post('recursos/:id/confirmar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Confirma la subida: revisa el archivo; los videos pasan a transcodificación (RN-CUR-07).',
  })
  @ApiOkResponse({ type: RecursoRespuesta })
  @ApiPayloadTooLargeResponse({ description: 'ARCHIVO_GRANDE: el archivo subido pasa del máximo.' })
  confirmar(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.recursos.confirmar(alcance, id);
  }

  @Post('scorm')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary: 'Registra un ZIP SCORM 1.2 o 2004 subido y lo procesa en cola (RN-CUR-06, RN-CUR-10).',
  })
  @ApiCreatedResponse({ type: RecursoRespuesta })
  registrarScorm(@AlcanceActual() alcance: AlcanceSolicitud, @Body() dto: RegistrarScormDto) {
    return this.recursos.registrarScorm(alcance, dto.recurso_id);
  }

  @Post('recursos/:id/subtitulos')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Agrega los subtítulos WebVTT de un idioma y su transcripción (propuesta de P-81, #159).',
  })
  @ApiCreatedResponse({ type: SubtituloRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO: ya hay subtítulos en ese idioma.' })
  crearSubtitulo(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: CrearSubtituloDto,
  ) {
    return this.recursos.crearSubtitulo(alcance, id, dto);
  }

  @Delete('subtitulos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('curso.gestionar')
  @ApiOperation({ summary: 'Elimina una pista de subtítulos (propuesta de P-81, #159).' })
  @ApiNoContentResponse()
  async eliminarSubtitulo(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
  ) {
    await this.recursos.eliminarSubtitulo(alcance, id);
  }
}
