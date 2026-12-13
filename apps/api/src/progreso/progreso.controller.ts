import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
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
import { IdPipe } from '../comun/id-pipe.js';
import type { Lector } from '../cursos/catalogo/visibilidad.js';
import { AlcanceActual, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud, SolicitudConSesion } from '../seguridad/sesion.js';
import { NotasService } from './notas.service.js';
import {
  CrearNotaDto,
  GuardarProgresoDto,
  GuardarProgresoRespuesta,
  ListaNotasRespuesta,
  NotaRespuesta,
  ReproducirRespuesta,
} from './progreso.dto.js';
import { ProgresoService } from './progreso.service.js';
import { ReproductorService } from './reproductor.service.js';

const lector = (alcance: AlcanceSolicitud, req: SolicitudConSesion): Lector => ({
  alcance,
  roles: req.sesion?.roles ?? [],
});

/** Reproductor de lecciones (07 §4, HU-T05 #65). */
@ApiTags('reproductor')
@Controller('lecciones/:id')
export class LeccionesController {
  constructor(
    private readonly reproductor: ReproductorService,
    private readonly notas: NotasService,
  ) {}

  @Get('reproducir')
  @RequiereRol('trabajador', 'supervisor', 'admin_empresa', 'superadmin')
  @ApiOperation({
    summary:
      'Lo que necesita el reproductor según el tipo de lección: URL firmada del video y sus subtítulos (la lista HLS de RN-CUR-07 espera a #161), del PDF o la presentación, o del punto de entrada SCORM en el mismo origen con su estado guardado (RN-CUR-10); el texto o el enlace; los materiales; mi progreso y la lección anterior y siguiente (propuesta de P-81 #159). El trabajador solo abre lecciones de cursos en los que está matriculado; lo demás, 404 (RN-SEG-08). Las URL vencen a los 15 minutos.',
  })
  @ApiOkResponse({ type: ReproducirRespuesta })
  reproducir(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: SolicitudConSesion,
    @Param('id', IdPipe) id: string,
  ) {
    return this.reproductor.reproducir(lector(alcance, req), id);
  }

  @Get('notas')
  @RequiereRol('trabajador')
  @ApiOperation({
    summary:
      'Mis notas de la lección: las ancladas a un segundo del video y las generales. Privadas: solo las ve su autor (RN-PRO-08).',
  })
  @ApiOkResponse({ type: ListaNotasRespuesta })
  listarNotas(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: SolicitudConSesion,
    @Param('id', IdPipe) id: string,
  ) {
    return this.notas.listar(lector(alcance, req), id);
  }

  @Post('notas')
  @RequiereRol('trabajador')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Guarda una nota personal de hasta 1,000 caracteres, anclada a un segundo del video o general (RN-PRO-08).',
  })
  @ApiCreatedResponse({ type: NotaRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: «La nota admite hasta 1,000 caracteres.», «Escribe tu nota.» o «El minuto de la nota no es válido.» (RN-PRO-08).',
  })
  crearNota(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: SolicitudConSesion,
    @Param('id', IdPipe) id: string,
    @Body() dto: CrearNotaDto,
  ) {
    return this.notas.crear(lector(alcance, req), id, dto);
  }

  @Delete('notas/:notaId')
  @RequiereRol('trabajador')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Borra una nota propia. La de otra persona responde 404 (RN-PRO-08, RN-SEG-08).',
  })
  @ApiNoContentResponse({ description: 'Nota borrada.' })
  async borrarNota(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: SolicitudConSesion,
    @Param('id', IdPipe) id: string,
    @Param('notaId', IdPipe) notaId: string,
  ): Promise<void> {
    await this.notas.eliminar(lector(alcance, req), id, notaId);
  }
}

/** Avance por lección (07 §6, HU-T05 #65). */
@ApiTags('matricula')
@Controller('matriculas/:id/lecciones/:leccionId')
export class ProgresoController {
  constructor(private readonly servicio: ProgresoService) {}

  @Put('progreso')
  @RequiereRol('trabajador')
  @ApiOperation({
    summary:
      'Guarda mi avance en la lección: posición y % visto del video, llegada al final (PDF, presentación, texto), apertura del enlace y «Marcar como completada», y el estado SCORM (scorm_ejecucion; el puntaje solo como dato). Idempotente: gana el valor mayor y nada retrocede (RN-PRO-06). Completa la lección según su tipo (RN-PRO-02), recalcula avance_pct (RN-PRO-03) y pasa la matrícula a en_curso o completado (08). Matrícula de otro: 404 (RN-SEG-08).',
  })
  @ApiOkResponse({ type: GuardarProgresoRespuesta })
  @ApiConflictResponse({
    description:
      'CONFLICTO: «Abre el enlace antes de marcar la lección como completada.» o «Marcar como completada» en una lección que no es de enlace (RN-PRO-02, decisión #18).',
  })
  guardar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Param('leccionId', IdPipe) leccionId: string,
    @Body() dto: GuardarProgresoDto,
  ) {
    return this.servicio.guardar(alcance, id, leccionId, dto);
  }
}
