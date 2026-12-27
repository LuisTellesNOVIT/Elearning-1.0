import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiConsumes,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  MENSAJE_CORREO_DUPLICADO,
  MENSAJE_FOTO_INVALIDA,
  MENSAJE_PIN_TRIVIAL,
  MENSAJES_ACCESO,
  MENSAJES_ACTIVACION,
} from '@novit/reglas';
import type { Request, Response } from 'express';
import { ErrorApi } from '../comun/error-api.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import {
  AlcanceActual,
  PermiteCambioPendiente,
  Publico,
  RequiereRol,
  SinMarca,
} from '../seguridad/decoradores.js';
import type { AlcanceSolicitud, SolicitudConSesion } from '../seguridad/sesion.js';
import {
  ActivarInvitacionDto,
  CambiarPasswordDto,
  LoginDto,
  LoginRespuesta,
  MensajeRespuesta,
  PerfilRespuesta,
  RecuperarDto,
  Reenviar2faDto,
  Reenviar2faRespuesta,
  RestablecerDto,
  TokensRespuesta,
  Verificar2faDto,
  Verificar2faRespuesta,
} from './acceso.dto.js';
import {
  AccesoService,
  type ContextoSolicitud,
  type ResultadoConCookies,
} from './acceso.service.js';
import {
  borrarRefresh,
  COOKIE_DISPOSITIVO,
  COOKIE_REFRESH,
  leerCookie,
  ponerDispositivo,
  ponerRefresh,
} from './cookies.js';
import {
  CambiarPinDto,
  CambioCorreoPedidoRespuesta,
  ConfirmarCorreoDto,
  EditarPerfilDto,
  FotoPerfilRespuesta,
} from './perfil.dto.js';
import { MENSAJE_PIN_ACTUAL_INCORRECTO, PerfilService } from './perfil.service.js';

/**
 * Tope de multer para POST /me/foto: mayor que 5 MB para que una foto un poco más grande reciba el
 * 422 VALIDACION de P-185 y no un 413 (como POST /comunidades/{id}/imagenes).
 */
const TOPE_SUBIDA_FOTO_BYTES = 25 * 1024 * 1024;

const TODOS = [
  'trabajador',
  'supervisor',
  'admin_empresa',
  'admin_aseguradora',
  'superadmin',
] as const;

function contextoDe(req: Request): ContextoSolicitud {
  const agente = req.headers['user-agent'];
  return {
    ip: req.ip ?? null,
    userAgent: typeof agente === 'string' ? agente : null,
    dispositivo: leerCookie(req, COOKIE_DISPOSITIVO),
  };
}

/** Autenticación y 2FA (07-api-rest.md, sección 1; HU-T01, #59). */
@ApiTags('auth')
@Controller('auth')
export class AccesoController {
  constructor(
    private readonly acceso: AccesoService,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  private responder<T>(res: Response, r: ResultadoConCookies<T>): T {
    if (r.refresh !== undefined) ponerRefresh(res, this.config, r.refresh);
    if (r.dispositivo !== undefined) ponerDispositivo(res, this.config, r.dispositivo);
    return r.cuerpo;
  }

  @Post('login')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Login con correo o documento y contraseña o PIN (RN-SEG-01 a RN-SEG-04). Responde tokens, ' +
      'el desafío 2FA o el selector de empresa (decisiones #4 y #116).',
  })
  @ApiOkResponse({ type: LoginRespuesta })
  @ApiUnauthorizedResponse({
    description: `NO_AUTENTICADO: «${MENSAJES_ACCESO.credencialesInvalidas}»`,
  })
  @ApiForbiddenResponse({
    description:
      `SIN_PERMISO: «${MENSAJES_ACCESO.empresaSuspendida}» (RN-ORG-03). La clave es correcta, ` +
      'pero solo coincide en cuentas de empresas suspendidas (#143, pregunta #146).',
  })
  @ApiResponse({
    status: HttpStatus.LOCKED,
    description: `BLOQUEADO: «${MENSAJES_ACCESO.bloqueado}»`,
  })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginRespuesta> {
    return this.responder(res, await this.acceso.login(dto, contextoDe(req)));
  }

  @Post('2fa/verificar')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Valida el código 2FA; opción recordar_dispositivo (RN-SEG-05 a RN-SEG-07).',
  })
  @ApiOkResponse({ type: Verificar2faRespuesta })
  @ApiUnauthorizedResponse({
    description:
      '«El código venció. Te enviamos uno nuevo.» o «Código incorrecto. Te quedan N intentos.»',
  })
  async verificar(
    @Body() dto: Verificar2faDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Verificar2faRespuesta> {
    return this.responder(res, await this.acceso.verificar2fa(dto, contextoDe(req)));
  }

  @Post('2fa/reenviar')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reenvía el código 2FA: 1 cada 60 segundos (RN-SEG-06).' })
  @ApiOkResponse({ type: Reenviar2faRespuesta })
  @ApiTooManyRequestsResponse({ description: 'LIMITE, con el encabezado Retry-After.' })
  async reenviar(
    @Body() dto: Reenviar2faDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Reenviar2faRespuesta> {
    const r = await this.acceso.reenviar2fa(dto.desafio_id);
    if (r.esperaSegundos !== undefined) {
      res.setHeader('Retry-After', String(r.esperaSegundos));
      throw new ErrorApi(
        'LIMITE',
        'Demasiadas solicitudes. Inténtalo más tarde.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return { desafio_id: r.desafio_id };
  }

  @Post('refresh')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rota el refresh token de la cookie httpOnly (RN-SEG-09).' })
  @ApiOkResponse({ type: TokensRespuesta })
  @ApiUnauthorizedResponse({
    description:
      'NO_AUTENTICADO: el refresh no existe, venció o se revocó. Reusar uno ya rotado revoca ' +
      'todas las sesiones, salvo dentro del margen de gracia de 30 s (#143, B3).',
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TokensRespuesta> {
    try {
      return this.responder(
        res,
        await this.acceso.refresh(leerCookie(req, COOKIE_REFRESH), contextoDe(req)),
      );
    } catch (e) {
      borrarRefresh(res, this.config);
      throw e;
    }
  }

  @Post('logout')
  @RequiereRol(...TODOS)
  @PermiteCambioPendiente()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoca la sesión actual, o todas con ?todas=true (RN-SEG-09).' })
  @ApiQuery({ name: 'todas', required: false, type: Boolean })
  @ApiNoContentResponse()
  async logout(
    @Req() req: SolicitudConSesion,
    @Query('todas') todas: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    // El guard garantiza la sesión en las rutas con @RequiereRol.
    if (req.sesion) await this.acceso.logout(req.sesion, todas === 'true');
    borrarRefresh(res, this.config);
  }

  @Post('recuperar')
  @Publico()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Envía el enlace de recuperación por correo (RN-SEG-14). Siempre 202, en tiempo constante; ' +
      'hasta 3 por hora por cuenta; un enlace por empresa (decisiones #115 y #116).',
  })
  @ApiAcceptedResponse({ type: MensajeRespuesta })
  async recuperar(@Body() dto: RecuperarDto): Promise<MensajeRespuesta> {
    await this.acceso.recuperar(dto.correo, dto.marca);
    return { mensaje: MENSAJES_ACCESO.recuperacionEnviada };
  }

  @Post('restablecer')
  @Publico()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Define la nueva contraseña con el enlace de recuperación; anula los demás enlaces y revoca ' +
      'los dispositivos recordados (RN-SEG-02, RN-SEG-07, RN-SEG-13, RN-SEG-14).',
  })
  @ApiNoContentResponse()
  @ApiGoneResponse({
    description: `ENLACE_VENCIDO: «${MENSAJES_ACCESO.enlaceRecuperacionVencido}»`,
  })
  @ApiUnprocessableEntityResponse({ description: `VALIDACION: «${MENSAJES_ACCESO.passwordDebil}»` })
  async restablecer(@Body() dto: RestablecerDto): Promise<void> {
    await this.acceso.restablecer(dto);
  }

  @Post('activar')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Activa la cuenta invitada con el enlace de invitación y define su contraseña; marca el ' +
      'enlace como usado y entra como después del login, con el 2FA de su rol (RN-USR-05, ' +
      'RN-SEG-02, RN-SEG-04, RN-SEG-13; decisión #115; P-152 #310).',
  })
  @ApiOkResponse({ type: LoginRespuesta })
  @ApiGoneResponse({
    description:
      `ENLACE_VENCIDO: «${MENSAJES_ACCESO.enlaceInvitacionVencido}». Enlace vencido, usado, ` +
      'anulado o inexistente, o cuenta que ya no está invitada.',
  })
  @ApiForbiddenResponse({
    description: `SIN_PERMISO: «${MENSAJES_ACCESO.empresaSuspendida}» (RN-ORG-03); el enlace sigue vigente.`,
  })
  @ApiUnprocessableEntityResponse({ description: `VALIDACION: «${MENSAJES_ACCESO.passwordDebil}»` })
  async activar(
    @Body() dto: ActivarInvitacionDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginRespuesta> {
    return this.responder(res, await this.acceso.activarInvitacion(dto, contextoDe(req)));
  }
}

/** Perfil propio (07-api-rest.md, sección 1). */
@ApiTags('me')
@SinMarca()
@Controller('me')
@RequiereRol(...TODOS)
@PermiteCambioPendiente()
export class PerfilController {
  constructor(private readonly acceso: AccesoService) {}

  @Get()
  @ApiOperation({ summary: 'Perfil, roles, alcance y marca del portal.' })
  @ApiOkResponse({ type: PerfilRespuesta })
  perfil(
    @Req() req: SolicitudConSesion,
    @AlcanceActual() alcance: AlcanceSolicitud,
  ): Promise<PerfilRespuesta> {
    if (!req.sesion) throw new Error('Ruta protegida sin sesión.');
    return this.acceso.perfil(req.sesion, alcance.alcance);
  }

  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Cambia la propia contraseña; obligatorio en el primer ingreso. Revoca los dispositivos ' +
      'recordados y las demás sesiones (RN-SEG-02, RN-SEG-07, decisión #8).',
  })
  @ApiNoContentResponse()
  @ApiUnprocessableEntityResponse({ description: `VALIDACION: «${MENSAJES_ACCESO.passwordDebil}»` })
  async cambiarPassword(
    @Req() req: SolicitudConSesion,
    @Body() dto: CambiarPasswordDto,
  ): Promise<void> {
    if (!req.sesion) throw new Error('Ruta protegida sin sesión.');
    await this.acceso.cambiarPassword(req.sesion, dto);
  }
}

/**
 * «Mi perfil» (HU-T12 #89; 07 §1, P-135 #256, P-142 #271, P-155 #319). Sin @PermiteCambioPendiente:
 * con la contraseña por cambiar solo valen GET /me y POST /me/password (decisión #130).
 */
@ApiTags('me')
@SinMarca()
@Controller('me')
@RequiereRol(...TODOS)
export class MiPerfilController {
  constructor(
    private readonly acceso: AccesoService,
    private readonly perfil: PerfilService,
  ) {}

  @Patch()
  @ApiOperation({
    summary:
      'Edita el correo y el celular del propio perfil. El correo se confirma con un código de 6 ' +
      'dígitos al correo nuevo (202); el celular cambia al instante y retira el consentimiento de ' +
      'WhatsApp (RN-USR-03, RN-USR-04, RN-ACT-05, RN-ACT-06, RN-NOT-03, RN-NOT-05).',
  })
  @ApiOkResponse({ type: PerfilRespuesta, description: 'Solo cambió el celular (o nada).' })
  @ApiAcceptedResponse({
    type: CambioCorreoPedidoRespuesta,
    description: 'Pedido de cambio de correo guardado; el código salió al correo nuevo.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: correo o celular inválidos, o un campo que no se edita («Este campo no está ' +
      'permitido.»); no cambia nada (CP-USR-18).',
  })
  @ApiConflictResponse({
    description: `CONFLICTO: «${MENSAJE_CORREO_DUPLICADO}» (RN-USR-03) · CORREO_LIMITE (RN-ACT-05).`,
  })
  @ApiTooManyRequestsResponse({
    description: `LIMITE: «${MENSAJES_ACTIVACION.limiteCodigos}», con Retry-After (P-155 #319).`,
  })
  async editar(
    @Req() req: SolicitudConSesion,
    @Body() dto: EditarPerfilDto,
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PerfilRespuesta | CambioCorreoPedidoRespuesta> {
    if (!req.sesion) throw new Error('Ruta protegida sin sesión.');
    const pedido = await this.perfil.editar(req.sesion, dto, req.ip ?? null);
    if (pedido !== null) {
      res.status(HttpStatus.ACCEPTED);
      return pedido;
    }
    return this.acceso.perfil(req.sesion, alcance.alcance);
  }

  @Post('correo/confirmar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Confirma el correo nuevo con el código: cambia el correo, marca correo_verificado_en, limpia ' +
      'correo_invalido_en y avisa al correo anterior (P-142 #271, P-155 #319).',
  })
  @ApiNoContentResponse()
  @ApiUnprocessableEntityResponse({
    description: `VALIDACION en codigo: «${MENSAJES_ACTIVACION.codigoIncorrecto}»; al tercer error hay que pedir otro.`,
  })
  @ApiConflictResponse({ description: 'CONFLICTO (RN-USR-03) · CORREO_LIMITE (RN-ACT-05).' })
  async confirmarCorreo(
    @Req() req: SolicitudConSesion,
    @Body() dto: ConfirmarCorreoDto,
  ): Promise<void> {
    if (!req.sesion) throw new Error('Ruta protegida sin sesión.');
    await this.perfil.confirmarCorreo(req.sesion, dto, req.ip ?? null);
  }

  @Post('pin')
  @RequiereRol('trabajador')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Cambia el propio PIN con el PIN actual y cierra las demás sesiones (RN-ACT-07, P-135 #256).',
  })
  @ApiNoContentResponse()
  @ApiUnprocessableEntityResponse({
    description:
      `VALIDACION en pin_actual: «${MENSAJE_PIN_ACTUAL_INCORRECTO}» (sin sumar intentos de ` +
      `RN-SEG-03) · en pin_nuevo: «${MENSAJE_PIN_TRIVIAL}».`,
  })
  async cambiarPin(@Req() req: SolicitudConSesion, @Body() dto: CambiarPinDto): Promise<void> {
    if (!req.sesion) throw new Error('Ruta protegida sin sesión.');
    await this.perfil.cambiarPin(req.sesion, dto, req.ip ?? null);
  }

  @Post('foto')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: TOPE_SUBIDA_FOTO_BYTES, files: 1 } }),
  )
  @ApiOperation({
    summary:
      'Sube la propia foto de perfil (JPG o PNG de hasta 5 MB por su contenido real; la web la ' +
      'recorta en cuadrado) y reemplaza la anterior. Devuelve su URL firmada de 15 minutos (P-185 #464).',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['archivo'],
      properties: { archivo: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({ type: FotoPerfilRespuesta })
  @ApiUnprocessableEntityResponse({
    description: `VALIDACION en archivo: «${MENSAJE_FOTO_INVALIDA}» (manda sobre el 413).`,
  })
  @HttpCode(HttpStatus.OK)
  subirFoto(
    @Req() req: SolicitudConSesion,
    @UploadedFile() archivo: { buffer: Buffer } | undefined,
  ): Promise<FotoPerfilRespuesta> {
    if (!req.sesion) throw new Error('Ruta protegida sin sesión.');
    return this.perfil.subirFoto(req.sesion, archivo, req.ip ?? null);
  }

  @Delete('foto')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Quita la propia foto de perfil: se vuelven a ver las iniciales (P-185 #464).',
  })
  @ApiNoContentResponse()
  async quitarFoto(@Req() req: SolicitudConSesion): Promise<void> {
    if (!req.sesion) throw new Error('Ruta protegida sin sesión.');
    await this.perfil.quitarFoto(req.sesion, req.ip ?? null);
  }
}
