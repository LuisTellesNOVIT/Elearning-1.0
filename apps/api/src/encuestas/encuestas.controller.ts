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
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../auditoria/auditoria.service.js';
import { ExportacionRespuesta } from '../certificacion/calificaciones/calificaciones.dto.js';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { ConfiguracionEncuestaService } from './configuracion.service.js';
import {
  CategoriaDto,
  CategoriaRespuesta,
  EmpresaEncuestaDto,
  EncuestaGuardadaRespuesta,
  EncuestaRespuesta,
  FiltroResultadosDto,
  GuardarEncuestaDto,
  InformeEncuestaDto,
  ListaCategoriasRespuesta,
  ResultadosRespuesta,
} from './encuestas.dto.js';
import { InformeEncuestaService } from './informe.service.js';
import { ResultadosEncuestaService } from './resultados.service.js';

const SIN_EMPRESA = 'VALIDACION: el superadmin indica empresa_id: «Elige la empresa.».';

/**
 * 07-api-rest.md §10, HU-A11 (#82): configuración (encuesta.configurar: AE y SA), categorías,
 * resultados e informe PDF (encuesta.ver_resultados: AE, AA y SA; RN-REP-01, decisión #58).
 */
@ApiTags('encuestas')
@Controller('encuestas')
export class EncuestasController {
  constructor(
    private readonly configuracion: ConfiguracionEncuestaService,
    private readonly resultados: ResultadosEncuestaService,
    private readonly informe: InformeEncuestaService,
  ) {}

  @Get('actual')
  @RequierePermiso('encuesta.configurar')
  @ApiOperation({
    summary:
      'Encuesta actual de la empresa: preguntas con su categoría, disparadores, canales y recordatorio. Toda empresa empieza con una encuesta inicial inactiva (P-115).',
  })
  @ApiOkResponse({ type: EncuestaRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: solo AE y SA (encuesta.configurar).' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  @ApiUnprocessableEntityResponse({ description: SIN_EMPRESA })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Query() q: EmpresaEncuestaDto) {
    return this.configuracion.obtener(alcance, q.empresa_id);
  }

  @Put('actual')
  @RequierePermiso('encuesta.configurar')
  @ApiOperation({
    summary:
      'Guarda la encuesta (RN-ENC-01, RN-ENC-03, RN-ENC-04, RN-ENC-07). Si ya tiene respuestas no la modifica: crea una versión nueva y deja la anterior inactiva con sus preguntas y respuestas; sin respuestas se edita en el lugar (P-115). Cambiar solo «activa» no crea versión. Queda auditado.',
  })
  @ApiOkResponse({ type: EncuestaGuardadaRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION con un error por campo: «Elige la categoría de evaluación de la pregunta.» (RN-ENC-01), «La pregunta debe tener de 10 a 200 caracteres.», «La encuesta debe tener de 1 a 10 preguntas.» (RN-ENC-03), «Elige al menos un disparador.», «Elige al menos un canal.» o «El recordatorio es a los 2, 3 o 5 días, o ninguno.».',
  })
  guardar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() q: EmpresaEncuestaDto,
    @Body() dto: GuardarEncuestaDto,
    @Req() req: Request,
  ) {
    return this.configuracion.guardar(alcance, q.empresa_id, dto, ipDeSolicitud(req));
  }

  @Get('categorias')
  @RequierePermiso('encuesta.configurar')
  @ApiOperation({
    summary:
      'Categorías de evaluación de la empresa, con las preguntas de la encuesta actual y si alguna versión las usa (RN-ENC-02).',
  })
  @ApiOkResponse({ type: ListaCategoriasRespuesta })
  listarCategorias(@AlcanceActual() alcance: AlcanceSolicitud, @Query() q: EmpresaEncuestaDto) {
    return this.configuracion.listarCategorias(alcance, q.empresa_id);
  }

  @Post('categorias')
  @RequierePermiso('encuesta.configurar')
  @ApiOperation({
    summary: 'Crea una categoría: de 2 a 50 caracteres, única por empresa (RN-ENC-02).',
  })
  @ApiCreatedResponse({ type: CategoriaRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: «La categoría debe tener de 2 a 50 caracteres.».',
  })
  @ApiConflictResponse({
    description: 'CONFLICTO: «Ya existe la categoría «…».», sin mayúsculas ni tildes (CP-ENC-14).',
  })
  crearCategoria(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() q: EmpresaEncuestaDto,
    @Body() dto: CategoriaDto,
    @Req() req: Request,
  ) {
    return this.configuracion.crearCategoria(alcance, q.empresa_id, dto.nombre, ipDeSolicitud(req));
  }

  @Patch('categorias/:id')
  @RequierePermiso('encuesta.configurar')
  @ApiOperation({ summary: 'Cambia el nombre de una categoría (RN-ENC-02).' })
  @ApiOkResponse({ type: CategoriaRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otra empresa.' })
  @ApiConflictResponse({ description: 'CONFLICTO: ya existe otra con ese nombre.' })
  editarCategoria(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: CategoriaDto,
    @Req() req: Request,
  ) {
    return this.configuracion.editarCategoria(alcance, id, dto.nombre, ipDeSolicitud(req));
  }

  @Delete('categorias/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('encuesta.configurar')
  @ApiOperation({
    summary:
      'Elimina una categoría sin preguntas. Si la usa una pregunta de cualquier versión de la encuesta, 409 (RN-ENC-02, P-115).',
  })
  @ApiNoContentResponse({ description: 'Eliminada.' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otra empresa.' })
  @ApiConflictResponse({
    description:
      'CONFLICTO: «La categoría tiene preguntas asignadas: cámbialas de categoría antes de eliminarla.».',
  })
  async eliminarCategoria(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.configuracion.eliminarCategoria(alcance, id, ipDeSolicitud(req));
  }

  @Get('resultados')
  @RequierePermiso('encuesta.ver_resultados')
  @ApiOperation({
    summary:
      'NPS (RN-ENC-10), satisfacción, tasa de respuesta, promedio por categoría (RN-ENC-09), cursos mejor y peor evaluados y comentarios con nombre corto (RN-ENC-11), de todas las versiones; el periodo filtra por respondido_en (P-115). El admin de aseguradora no ve comentarios ni respuestas individuales (decisión #58). Trae el texto de «Enviar por WhatsApp» (wa.me, solo indicadores agregados, P-116). AA y SA consolidan o eligen empresa_id.',
  })
  @ApiOkResponse({ type: ResultadosRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: el trabajador no ve resultados (CP-ENC-13).' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  obtenerResultados(@AlcanceActual() alcance: AlcanceSolicitud, @Query() q: FiltroResultadosDto) {
    return this.resultados.obtener(alcance, q);
  }

  @Post('informe')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('encuesta.ver_resultados')
  @ApiOperation({
    summary:
      'Genera en cola el informe PDF con la marca FeSeguros y «Plataforma operada por NOVIT Learning» (RN-REP-01, CP-ENC-09): crea una exportación informe_encuesta_pdf que se consulta con GET /exportaciones/{id}; vence a las 24 horas. El del admin de aseguradora va sin comentarios. Queda auditado.',
  })
  @ApiAcceptedResponse({ type: ExportacionRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: para AA y SA, «Elige la empresa.».' })
  crearInforme(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: InformeEncuestaDto,
    @Req() req: Request,
  ) {
    return this.informe.crear(alcance, dto, ipDeSolicitud(req));
  }
}
