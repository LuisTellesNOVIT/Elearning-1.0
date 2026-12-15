import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, Res } from '@nestjs/common';
import {
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { MENSAJES_RESPUESTA } from '@novit/reglas';
import type { Request, Response } from 'express';
import { ErrorApi } from '../comun/error-api.js';
import { IdPipe } from '../comun/id-pipe.js';
import { LimitePorIp } from '../comun/limite-por-ip.js';
import { AlcanceActual, Publico, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  EncuestaParaResponder,
  EncuestaRespondida,
  ListaEncuestasPendientes,
  ResponderEncuestaDto,
} from './respuestas.dto.js';
import { RespuestasEncuestaService } from './respuestas.service.js';

const VENCIDA = `ENLACE_VENCIDO: «${MENSAJES_RESPUESTA.respondida}» o «${MENSAJES_RESPUESTA.vencida}» (RN-ENC-06, P-148).`;
const INVALIDA = `VALIDACION, un error por campo (RN-ENC-08, P-148): «${MENSAJES_RESPUESTA.faltan}», «${MENSAJES_RESPUESTA.rango.estrellas}», «${MENSAJES_RESPUESTA.rango.caritas}», «${MENSAJES_RESPUESTA.rango.nps}», «${MENSAJES_RESPUESTA.comentario}» o «${MENSAJES_RESPUESTA.ajena}».`;

/** P-148 (#294): 30 peticiones por minuto por IP, como la verificación pública (RN-CER-03). */
export const LIMITE_ENCUESTA_PUBLICA = { maximo: 30, ventanaMs: 60_000 } as const;

/**
 * Encuesta por enlace personal (07 §10, HU-T07 #84; RN-ENC-06). Sin sesión ni contraseña: el token
 * de 256 bits del enlace identifica el envío. Límite por IP y la misma respuesta 404 para un token
 * inexistente que para uno ajeno (P-148 #294).
 */
@ApiTags('encuestas')
@Controller('e')
export class EncuestaPublicaController {
  private readonly limite = new LimitePorIp(
    LIMITE_ENCUESTA_PUBLICA.maximo,
    LIMITE_ENCUESTA_PUBLICA.ventanaMs,
  );

  constructor(private readonly servicio: RespuestasEncuestaService) {}

  @Get(':token')
  @Publico()
  @ApiOperation({
    summary:
      'Abre la encuesta por el enlace personal, sin contraseña (RN-ENC-06): curso, marca de la empresa y preguntas de la versión con la que se creó el envío (P-115). La primera apertura pasa el envío de enviado a abierto (08). Máximo 30 peticiones por minuto por IP (P-148).',
  })
  @ApiOkResponse({ type: EncuestaParaResponder })
  @ApiNotFoundResponse({ description: `NO_ENCONTRADO: «${MENSAJES_RESPUESTA.noEncontrada}»` })
  @ApiGoneResponse({ description: VENCIDA })
  @ApiTooManyRequestsResponse({ description: 'LIMITE, con el encabezado Retry-After.' })
  abrir(
    @Param('token') token: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EncuestaParaResponder> {
    this.admitir(req, res);
    return this.servicio.abrirPorToken(token);
  }

  @Post(':token')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Envía las respuestas por el enlace personal (RN-ENC-06, RN-ENC-08): todas las preguntas en su rango y el comentario opcional hasta 1,000 caracteres. El envío queda respondido con canal_respuesta = enlace; el enlace sirve para una sola respuesta.',
  })
  @ApiOkResponse({ type: EncuestaRespondida })
  @ApiNotFoundResponse({ description: `NO_ENCONTRADO: «${MENSAJES_RESPUESTA.noEncontrada}»` })
  @ApiGoneResponse({ description: VENCIDA })
  @ApiUnprocessableEntityResponse({ description: INVALIDA })
  @ApiTooManyRequestsResponse({ description: 'LIMITE, con el encabezado Retry-After.' })
  responder(
    @Param('token') token: string,
    @Body() dto: ResponderEncuestaDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EncuestaRespondida> {
    this.admitir(req, res);
    return this.servicio.responderPorToken(token, dto);
  }

  private admitir(req: Request, res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    const turno = this.limite.registrar(req.ip ?? req.socket.remoteAddress ?? 'desconocida');
    if (turno.admitida) return;
    res.setHeader('Retry-After', String(turno.esperaSegundos));
    throw new ErrorApi(
      'LIMITE',
      'Demasiadas solicitudes. Inténtalo más tarde.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/**
 * La encuesta dentro de la plataforma (07 §10, HU-T07 #84; P-114 #213, RN-ENC-05): «Responder
 * encuesta del curso (1 min)» al aprobar (decisión #156) y el aviso de Mis certificados. Solo el
 * trabajador y solo lo propio: lo ajeno responde 404 (RN-ENC-11).
 */
@ApiTags('encuestas')
@Controller('me/encuestas')
@RequiereRol('trabajador')
export class MisEncuestasController {
  constructor(private readonly servicio: RespuestasEncuestaService) {}

  @Get('pendientes')
  @ApiOperation({
    summary:
      'Envíos propios no respondidos y no vencidos, también los programados que aún no salieron: {envio_id, curso, expira_en, preguntas} (P-114).',
  })
  @ApiOkResponse({ type: ListaEncuestasPendientes })
  pendientes(@AlcanceActual() alcance: AlcanceSolicitud): Promise<ListaEncuestasPendientes> {
    return this.servicio.pendientes(alcance);
  }

  @Get(':envio_id')
  @ApiOperation({
    summary:
      'Muestra la encuesta del envío propio, con las validaciones de /e/{token}. No cambia el estado (P-148).',
  })
  @ApiOkResponse({ type: EncuestaParaResponder })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otro trabajador.' })
  @ApiGoneResponse({ description: VENCIDA })
  abrir(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('envio_id', IdPipe) envioId: string,
  ): Promise<EncuestaParaResponder> {
    return this.servicio.abrirPropia(alcance, envioId);
  }

  @Post(':envio_id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Responde dentro de la plataforma (canal_respuesta = plataforma, RN-ENC-08). Si responde antes de que salga el correo o el WhatsApp, ya no se envía, ni el recordatorio (P-114).',
  })
  @ApiOkResponse({ type: EncuestaRespondida })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otro trabajador.' })
  @ApiGoneResponse({ description: VENCIDA })
  @ApiUnprocessableEntityResponse({ description: INVALIDA })
  responder(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('envio_id', IdPipe) envioId: string,
    @Body() dto: ResponderEncuestaDto,
  ): Promise<EncuestaRespondida> {
    return this.servicio.responderPropia(alcance, envioId, dto);
  }
}
