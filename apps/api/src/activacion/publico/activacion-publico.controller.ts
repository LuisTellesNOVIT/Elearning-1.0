import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { MENSAJES_ACTIVACION } from '@novit/reglas';
import type { Request, Response } from 'express';
import type { ContextoSolicitud } from '../../acceso/acceso.service.js';
import { COOKIE_DISPOSITIVO, leerCookie, ponerRefresh } from '../../acceso/cookies.js';
import { sha256, tokenAleatorio } from '../../acceso/criptografia.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { Publico } from '../../seguridad/decoradores.js';
import {
  ActivacionCompletaRespuesta,
  BusquedaRespuesta,
  CodigoDto,
  CorreoDto,
  CorreoRespuesta,
  CorreoSolicitudDto,
  DocumentoDto,
  EnlaceAprobadoRespuesta,
  EnlacePublicoRespuesta,
  IdentidadDto,
  IdentidadRespuesta,
  MensajePublico,
  PinDto,
  RecuperarPinDto,
  RestablecerPinDto,
  SolicitudCreadaRespuesta,
  SolicitudDto,
  VerificacionRespuesta,
} from './activacion-publico.dto.js';
import { ActivacionPublicoService } from './activacion-publico.service.js';
import { RecuperacionPinService } from './recuperacion-pin.service.js';
import {
  borrarSesion,
  firmarSesion,
  leerCookieSesion,
  leerEquipo,
  leerSesion,
  ponerEquipo,
  ponerSesion,
} from './sesion-activacion.js';

function contextoDe(req: Request): ContextoSolicitud {
  const agente = req.headers['user-agent'];
  return {
    ip: req.ip ?? null,
    userAgent: typeof agente === 'string' ? agente : null,
    dispositivo: leerCookie(req, COOKIE_DISPOSITIVO),
  };
}

/** RN-ACT-03: IP y dispositivo. Sin la cookie del dispositivo, la huella del navegador. */
export function claveDeDispositivo(req: Request): string {
  const equipo = leerEquipo(req);
  const agente = req.headers['user-agent'];
  const huella = equipo ?? `ua:${sha256(typeof agente === 'string' ? agente : '').slice(0, 16)}`;
  return `${req.ip ?? 'sin-ip'}|${huella}`;
}

const BLOQUEADA = `ACTIVACION_BLOQUEADA: «${MENSAJES_ACTIVACION.activacionBloqueada}» (RN-ACT-04).`;
const FUERA_DE_ORDEN =
  'TRANSICION_INVALIDA: el paso no sigue a 08 · activacion.paso, o falta la cookie httpOnly ' +
  '`novit_activacion` que deja el paso 3 (identidad) o el enlace del aprobado.';

/** Activación por DNI sin token (07 §14; HU-T14 #77). */
@ApiTags('activacion-publica')
@Controller('public/activacion')
export class ActivacionPublicoController {
  constructor(
    private readonly servicio: ActivacionPublicoService,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  private sesion(req: Request) {
    return leerSesion(this.servicio.secretoSesion, leerCookieSesion(req));
  }

  @Get('enlace/:token')
  @Publico()
  @ApiOperation({
    summary:
      'Valida el enlace personal del aprobado por solicitud y lleva al paso del PIN (RN-ACT-10, ' +
      'RN-SEG-13, decisión #111).',
  })
  @ApiOkResponse({ type: EnlaceAprobadoRespuesta })
  @ApiGoneResponse({
    description: `ENLACE_VENCIDO: «${MENSAJES_ACTIVACION.enlaceAprobadoVencido}»`,
  })
  async enlaceAprobado(
    @Param('token') token: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EnlaceAprobadoRespuesta> {
    const r = await this.servicio.enlaceDeAprobado(token);
    ponerSesion(res, this.config, firmarSesion(this.servicio.secretoSesion, r.sesion));
    res.setHeader('Cache-Control', 'no-store');
    return r.respuesta;
  }

  @Get(':codigo')
  @Publico()
  @ApiOperation({
    summary:
      'Datos del enlace: empresa, póliza vigente, marca del portal, logo de la empresa y sedes ' +
      '(RN-ACT-02, P-117 #216). o= es el canal de origen (RN-ACT-08).',
  })
  @ApiQuery({ name: 'o', required: false, description: 'qr_constancia, enlace_empresa o afiche.' })
  @ApiOkResponse({ type: EnlacePublicoRespuesta })
  @ApiNotFoundResponse({ description: `NO_ENCONTRADO: «${MENSAJES_ACTIVACION.enlaceNoExiste}»` })
  @ApiGoneResponse({
    description: `ENLACE_VENCIDO: «${MENSAJES_ACTIVACION.polizaNoVigente}» (hueco entre pólizas).`,
  })
  async enlace(
    @Param('codigo') codigo: string,
    @Query('o') o: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EnlacePublicoRespuesta> {
    if (leerEquipo(req) === null) ponerEquipo(res, this.config, tokenAleatorio().slice(0, 32));
    res.setHeader('Cache-Control', 'no-store');
    return this.servicio.enlace(codigo, o);
  }

  @Post(':codigo/buscar')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Busca el documento en la planilla vigente, en tiempo constante (RN-ACT-03, decisiones #36, ' +
      '#39 y #111). desafio_id solo con «encontrado».',
  })
  @ApiQuery({ name: 'o', required: false, description: 'Canal de origen (RN-ACT-08).' })
  @ApiOkResponse({ type: BusquedaRespuesta })
  @ApiTooManyRequestsResponse({
    description: `LIMITE: «${MENSAJES_ACTIVACION.demasiadasBusquedas}», con Retry-After.`,
  })
  @ApiGoneResponse({ description: 'ENLACE_VENCIDO (RN-ACT-02).' })
  async buscar(
    @Param('codigo') codigo: string,
    @Query('o') o: string | undefined,
    @Body() dto: DocumentoDto,
    @Req() req: Request,
  ): Promise<BusquedaRespuesta> {
    this.servicio.registrarBusqueda(claveDeDispositivo(req));
    return this.servicio.buscar(codigo, dto.tipo_documento, dto.nro_documento, o, contextoDe(req));
  }

  @Post(':codigo/reenviar-enlace')
  @Publico()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Reenvía al aprobado por solicitud un enlace nuevo de 7 días; siempre 202 en tiempo ' +
      'constante (RN-ACT-03, RN-SEG-13, decisión #111).',
  })
  @ApiAcceptedResponse({ type: MensajePublico })
  @ApiTooManyRequestsResponse({
    description: `LIMITE: «${MENSAJES_ACTIVACION.limiteEnlaces}», con Retry-After.`,
  })
  async reenviarEnlace(
    @Param('codigo') codigo: string,
    @Body() dto: DocumentoDto,
  ): Promise<MensajePublico> {
    await this.servicio.reenviarEnlace(codigo, dto.tipo_documento, dto.nro_documento);
    return { mensaje: MENSAJES_ACTIVACION.enlaceReenviado };
  }

  @Post(':codigo/solicitudes/correo')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Envía el código para verificar el correo de la solicitud de acceso (RN-ACT-05, RN-ACT-06, ' +
      'RN-ACT-09, P-124 #224). 10 pedidos cada 10 minutos por IP y dispositivo (RN-ACT-03, P-151 ' +
      '#307), además del límite por documento.',
  })
  @ApiOkResponse({ type: VerificacionRespuesta })
  @ApiConflictResponse({ description: `CORREO_LIMITE: «${MENSAJES_ACTIVACION.correoLimite}»` })
  @ApiTooManyRequestsResponse({
    description:
      `LIMITE: «${MENSAJES_ACTIVACION.limiteCodigos}» (por documento) o ` +
      `«${MENSAJES_ACTIVACION.demasiadasBusquedas}» (por IP y dispositivo), con Retry-After.`,
  })
  async correoSolicitud(
    @Param('codigo') codigo: string,
    @Body() dto: CorreoSolicitudDto,
    @Req() req: Request,
  ): Promise<VerificacionRespuesta> {
    this.servicio.registrarSolicitudCorreo(claveDeDispositivo(req));
    return this.servicio.correoSolicitud(codigo, dto.tipo_documento, dto.nro_documento, dto.correo);
  }

  @Post(':codigo/solicitudes')
  @Publico()
  @ApiOperation({
    summary:
      'Valida el código y crea la solicitud de acceso pendiente (RN-ACT-09, P-124 #224, ' +
      'decisiones #39 y #58).',
  })
  @ApiCreatedResponse({ type: SolicitudCreadaRespuesta })
  @ApiUnauthorizedResponse({
    description: `NO_AUTENTICADO: «${MENSAJES_ACTIVACION.codigoIncorrecto}»`,
  })
  @ApiConflictResponse({
    description: `CONFLICTO: «${MENSAJES_ACTIVACION.solicitudDuplicada}» o CORREO_LIMITE.`,
  })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION' })
  async solicitud(
    @Param('codigo') codigo: string,
    @Body() dto: SolicitudDto,
  ): Promise<SolicitudCreadaRespuesta> {
    return this.servicio.crearSolicitud(codigo, dto);
  }

  @Post(':desafio_id/identidad')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Valida el segundo apellido y avanza al paso del correo (RN-ACT-04). Deja la cookie httpOnly ' +
      'de la activación que piden los pasos siguientes.',
  })
  @ApiOkResponse({ type: IdentidadRespuesta })
  @ApiUnauthorizedResponse({ description: '«El apellido no coincide. Te quedan N intentos.»' })
  @ApiResponse({ status: HttpStatus.LOCKED, description: BLOQUEADA })
  @ApiConflictResponse({ description: FUERA_DE_ORDEN })
  async identidad(
    @Param('desafio_id') desafioId: string,
    @Body() dto: IdentidadDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<IdentidadRespuesta> {
    const r = await this.servicio.identidad(desafioId, dto.segundo_apellido);
    ponerSesion(res, this.config, firmarSesion(this.servicio.secretoSesion, r.sesion));
    return r.respuesta;
  }

  @Post(':desafio_id/no-soy-yo')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Detiene la activación y alerta al admin de la empresa (RN-ACT-04). Sin la cookie de la ' +
      'activación; 10 cada 10 minutos por IP y dispositivo (RN-ACT-03, P-153 #312). Mientras sigue ' +
      'bloqueada responde 409 y no repite la alerta.',
  })
  @ApiOkResponse({ type: MensajePublico })
  @ApiConflictResponse({ description: FUERA_DE_ORDEN })
  @ApiTooManyRequestsResponse({
    description: `LIMITE: «${MENSAJES_ACTIVACION.demasiadasBusquedas}», con Retry-After.`,
  })
  async noSoyYo(
    @Param('desafio_id') desafioId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MensajePublico> {
    this.servicio.registrarNoSoyYo(claveDeDispositivo(req));
    await this.servicio.noSoyYo(desafioId);
    borrarSesion(res, this.config);
    return { mensaje: MENSAJES_ACTIVACION.noSoyYo };
  }

  @Post(':desafio_id/correo')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Revisa el límite de 2 cuentas por correo y envía el código de 6 dígitos, solo por correo ' +
      '(RN-ACT-05, RN-ACT-06).',
  })
  @ApiOkResponse({ type: CorreoRespuesta })
  @ApiConflictResponse({
    description: `CORREO_LIMITE: «${MENSAJES_ACTIVACION.correoLimite}» / ${FUERA_DE_ORDEN}`,
  })
  @ApiTooManyRequestsResponse({ description: `LIMITE: «${MENSAJES_ACTIVACION.limiteCodigos}»` })
  @ApiResponse({ status: HttpStatus.LOCKED, description: BLOQUEADA })
  async correo(
    @Param('desafio_id') desafioId: string,
    @Body() dto: CorreoDto,
    @Req() req: Request,
  ): Promise<CorreoRespuesta> {
    return this.servicio.correo(desafioId, dto.correo, this.sesion(req));
  }

  @Post(':desafio_id/codigo')
  @Publico()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Valida el código de 6 dígitos y avanza al PIN (RN-ACT-06).' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({
    description: `NO_AUTENTICADO: «${MENSAJES_ACTIVACION.codigoIncorrecto}»`,
  })
  @ApiConflictResponse({ description: FUERA_DE_ORDEN })
  async codigo(
    @Param('desafio_id') desafioId: string,
    @Body() dto: CodigoDto,
    @Req() req: Request,
  ): Promise<void> {
    await this.servicio.codigo(desafioId, dto.codigo, this.sesion(req));
  }

  @Post(':desafio_id/pin')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Crea el PIN, activa la cuenta, abre la sesión y devuelve el primer curso (RN-ACT-07, ' +
      'RN-ACT-08, P-123 #222).',
  })
  @ApiOkResponse({ type: ActivacionCompletaRespuesta })
  @ApiUnprocessableEntityResponse({
    description: `VALIDACION: «${MENSAJES_ACTIVACION.privacidadObligatoria}» o PIN trivial.`,
  })
  @ApiConflictResponse({ description: `CORREO_LIMITE / ${FUERA_DE_ORDEN}` })
  @ApiGoneResponse({ description: 'ENLACE_VENCIDO: el enlace del aprobado se usó o venció.' })
  async pin(
    @Param('desafio_id') desafioId: string,
    @Body() dto: PinDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ActivacionCompletaRespuesta> {
    const r = await this.servicio.pin(
      desafioId,
      dto.pin,
      dto.acepta_privacidad,
      this.sesion(req),
      contextoDe(req),
    );
    borrarSesion(res, this.config);
    if (r.login.refresh !== undefined) ponerRefresh(res, this.config, r.login.refresh);
    return Object.assign(r.login.cuerpo, { primer_curso: r.primer });
  }
}

/** «Olvidé mi PIN» (07 §1; RN-ACT-07, P-123 #222). */
@ApiTags('auth')
@Controller('auth/pin')
export class RecuperacionPinController {
  constructor(private readonly servicio: RecuperacionPinService) {}

  @Post('recuperar')
  @Publico()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Envía un código al correo verificado; siempre 202 en tiempo constante. Nunca WhatsApp.',
  })
  @ApiAcceptedResponse({ type: MensajePublico })
  @ApiTooManyRequestsResponse({ description: `LIMITE: «${MENSAJES_ACTIVACION.limiteCodigos}»` })
  async recuperar(@Body() dto: RecuperarPinDto): Promise<MensajePublico> {
    await this.servicio.recuperar(dto.tipo_documento, dto.nro_documento, dto.marca);
    return { mensaje: MENSAJES_ACTIVACION.codigoPinEnviado };
  }

  @Post('restablecer')
  @Publico()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Valida el código y el PIN nuevo, desbloquea la cuenta (RN-SEG-03) y cierra las sesiones.',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({
    description: `NO_AUTENTICADO: «${MENSAJES_ACTIVACION.codigoIncorrecto}»`,
  })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: PIN que no cumple RN-ACT-07.' })
  async restablecer(@Body() dto: RestablecerPinDto): Promise<void> {
    await this.servicio.restablecer(dto.tipo_documento, dto.nro_documento, dto.codigo, dto.pin);
  }
}
