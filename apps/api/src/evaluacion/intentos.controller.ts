import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ipDeSolicitud } from '../auditoria/auditoria.service.js';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  EstadoEvaluacionMatricula,
  EvaluacionDeMatriculaRespuesta,
  GuardarRespuestasDto,
  GuardarRespuestasRespuesta,
  IntentoAnuladoRespuesta,
  IntentoRespuesta,
  ListaMatriculadosRespuesta,
  MatriculadosConsultaDto,
  MotivoDto,
} from './intentos.dto.js';
import { IntentosService } from './intentos.service.js';

const NO_ENCONTRADO =
  'NO_ENCONTRADO: no existe o no es tuyo (otro trabajador, otra empresa); no revela que existe (RN-SEG-08).';

/** Rendir la evaluación final (07 §8, HU-T06 #66). */
@ApiTags('evaluación final')
@Controller()
export class IntentosController {
  constructor(private readonly intentos: IntentosService) {}

  @Get('matriculas/:id/evaluacion')
  @RequiereRol('trabajador')
  @ApiOperation({
    summary:
      'Estado de mi evaluación final (propuesta de P-81 #159): si puedo rendir y, si no, por qué (RN-PRO-05, RN-EVA-05 con fecha y hora, RN-EVA-07), intentos usados y restantes, el intento abierto para retomarlo, la mejor nota (RN-EVA-08) y mis intentos. Cierra antes el intento vencido (RN-EVA-06).',
  })
  @ApiOkResponse({ type: EvaluacionDeMatriculaRespuesta })
  @ApiNotFoundResponse({ description: NO_ENCONTRADO })
  estado(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.intentos.estado(alcance, id);
  }

  @Post('matriculas/:id/intentos')
  @RequiereRol('trabajador')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Inicia un intento: sortea cantidad_sorteo preguntas del banco y baraja preguntas y alternativas (salvo V/F), congelando una copia (RN-EVA-02, RN-BAN-06). No trae las correctas.',
  })
  @ApiCreatedResponse({ type: IntentoRespuesta })
  @ApiConflictResponse({
    description:
      'CONFLICTO: «Completa todas las lecciones para rendir la evaluación.» (RN-PRO-05), «Podrás volver a intentarlo el {fecha} a las {hora}.» (RN-EVA-05), un intento ya en curso (RN-EVA-07), ya aprobada, intentos agotados o sin evaluación.',
  })
  @ApiNotFoundResponse({ description: NO_ENCONTRADO })
  iniciar(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.intentos.iniciar(alcance, id);
  }

  @Get('intentos/:id')
  @RequiereRol('trabajador', 'admin_empresa', 'superadmin')
  @ApiOperation({
    summary:
      'Mi intento con sus preguntas en el orden sorteado y mis respuestas guardadas, para retomarlo en otro dispositivo (RN-EVA-07, P-81 #159). Sin las correctas; después de enviar, la nota y, solo si mostrar_respuestas = true, las correctas y la retroalimentación (RN-EVA-09). El admin de la empresa y el superadmin lo consultan tal como se rindió, con las correctas (RN-BAN-06, CP-BAN-13).',
  })
  @ApiOkResponse({ type: IntentoRespuesta })
  @ApiNotFoundResponse({ description: NO_ENCONTRADO })
  ver(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.intentos.ver(alcance, id);
  }

  @Put('intentos/:id/respuestas')
  @RequiereRol('trabajador')
  @ApiOperation({
    summary:
      'Autoguardado de respuestas mientras el intento está en curso. El tiempo lo mide el servidor: vencido, el intento se cierra y califica con lo guardado (RN-EVA-06) y responde 409.',
  })
  @ApiOkResponse({ type: GuardarRespuestasRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: pregunta que no es del intento, alternativa de otra pregunta o más de una marcada en única y verdadero o falso.',
  })
  @ApiConflictResponse({ description: 'CONFLICTO: el intento ya terminó.' })
  @ApiNotFoundResponse({ description: NO_ENCONTRADO })
  guardar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: GuardarRespuestasDto,
  ) {
    return this.intentos.guardarRespuestas(alcance, id, dto);
  }

  @Post('intentos/:id/enviar')
  @RequiereRol('trabajador')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Califica en el servidor: correctas / total × 20 con 1 decimal, múltiple sin puntaje parcial (RN-EVA-03); aprueba con la nota mínima de la matrícula (RN-EVA-04); la mejor nota queda en nota_final (RN-EVA-08). La matrícula pasa a aprobado, o a desaprobado con 3 intentos bajo la mínima (08). Si el tiempo venció, queda expirado con lo guardado (RN-EVA-06).',
  })
  @ApiOkResponse({ type: IntentoRespuesta })
  @ApiConflictResponse({
    description: 'TRANSICION_INVALIDA: el intento ya no está en curso (08).',
  })
  @ApiNotFoundResponse({ description: NO_ENCONTRADO })
  enviar(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.intentos.enviar(alcance, id);
  }

  @Post('matriculas/:id/intento-extra')
  @RequierePermiso('evaluacion.intento_extra')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Habilita un intento extra a una matrícula desaprobada (desaprobado → completado, 08): de uno en uno y sin tope; se rinde de inmediato, sin esperar 24 horas (RN-EVA-05, decisión #22). Motivo obligatorio, auditado (RN-SEG-12).',
  })
  @ApiOkResponse({ type: EstadoEvaluacionMatricula })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: «Escribe el motivo.» en motivo.' })
  @ApiConflictResponse({
    description:
      'TRANSICION_INVALIDA: la matrícula no está desaprobada (por ejemplo, ya tiene un intento extra sin usar).',
  })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: inexistente o de otra empresa.' })
  intentoExtra(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: Request,
    @Param('id', IdPipe) id: string,
    @Body() dto: MotivoDto,
  ) {
    return this.intentos.intentoExtra(alcance, id, dto.motivo, ipDeSolicitud(req));
  }

  @Post('intentos/:id/anular')
  @RequierePermiso('evaluacion.anular_intento')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Anula un intento en curso (en_curso → anulado, 08) con motivo obligatorio; no consume intento y se puede volver a rendir sin esperar (RN-EVA-10, RN-EVA-05). Auditado (RN-SEG-12).',
  })
  @ApiOkResponse({ type: IntentoAnuladoRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: «Escribe el motivo.» en motivo.' })
  @ApiConflictResponse({
    description:
      'TRANSICION_INVALIDA: el intento ya no está en curso (enviado, expirado o anulado).',
  })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: inexistente o de otra empresa.' })
  anular(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: Request,
    @Param('id', IdPipe) id: string,
    @Body() dto: MotivoDto,
  ) {
    return this.intentos.anular(alcance, id, dto.motivo, ipDeSolicitud(req));
  }

  @Get('cursos/:id/matriculas')
  @RequierePermiso('matricula.gestionar')
  @ApiOperation({
    summary:
      'Matriculados del curso (pestaña «Matriculados», propuesta de P-82 #160): estado, avance, intentos, nota y el intento en curso. El admin de empresa ve solo los de su empresa. 50 por página.',
  })
  @ApiOkResponse({ type: ListaMatriculadosRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: curso inexistente o de otra empresa.' })
  matriculados(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Query() consulta: MatriculadosConsultaDto,
  ) {
    return this.intentos.matriculados(alcance, id, consulta.q, consulta.page ?? 1);
  }
}
