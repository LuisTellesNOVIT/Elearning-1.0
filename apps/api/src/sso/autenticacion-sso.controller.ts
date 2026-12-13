import { timingSafeEqual } from 'node:crypto';
import { Controller, Get, HttpStatus, Inject, Param, Query, Req, Res } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiFoundResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorApi } from '../comun/error-api.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { CIFRADO_SECRETOS, type CifradoSecretos } from '../seguridad/cifrado-secretos.js';
import { noEncontrado, Publico } from '../seguridad/index.js';
import { esProveedorSso, MENSAJE_CUENTA_NO_REGISTRADA, PROVEEDORES_SSO } from './dominio.js';
import {
  abrirEstado,
  COOKIE_ESTADO_SSO,
  desafioPkce,
  leerCookie,
  nuevoEstado,
  sellarEstado,
  VIGENCIA_ESTADO_SSO_MS,
} from './estado-sso.js';
import { INICIADOR_SESION_SSO, type IniciadorSesionSso } from './iniciador-sesion-sso.js';
import { IngresoSsoService } from './ingreso-sso.service.js';
import {
  ErrorProveedorSso,
  PROVEEDORES_IDENTIDAD,
  type ProveedorIdentidad,
  type ProveedoresIdentidad,
} from './proveedores/proveedor-identidad.js';

const RUTA_COOKIE = '/v1/auth/sso';

/** RN-SEG-10: 403 con el mensaje exacto de la regla. */
export const cuentaNoRegistrada = (): ErrorApi =>
  new ErrorApi('SIN_PERMISO', MENSAJE_CUENTA_NO_REGISTRADA, HttpStatus.FORBIDDEN);

const ingresoNoValido = (): ErrorApi =>
  new ErrorApi('NO_AUTENTICADO', 'Debes iniciar sesión.', HttpStatus.UNAUTHORIZED);

function mismoTexto(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * `GET /auth/sso/{proveedor}` y su retorno (07-api-rest.md, sección 1; RN-SEG-10, decisiones #8 y
 * #99). Públicos. Validan el dominio y que el usuario exista; lo demás lo hace el inicio de sesión
 * (#59) a través de IniciadorSesionSso.
 */
@ApiTags('autenticacion')
@Publico()
@Controller('auth/sso')
export class AutenticacionSsoController {
  constructor(
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    @Inject(CIFRADO_SECRETOS) private readonly cifrado: CifradoSecretos | null,
    @Inject(PROVEEDORES_IDENTIDAD) private readonly proveedores: ProveedoresIdentidad,
    @Inject(INICIADOR_SESION_SSO) private readonly iniciador: IniciadorSesionSso,
    private readonly ingreso: IngresoSsoService,
  ) {}

  @Get(':proveedor')
  @ApiOperation({ summary: 'Inicia el SSO con Microsoft o Google (RN-SEG-10, RN-SEG-04).' })
  @ApiParam({ name: 'proveedor', enum: PROVEEDORES_SSO })
  @ApiFoundResponse({ description: 'Redirige al proveedor.' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: proveedor no disponible.' })
  iniciar(@Param('proveedor') nombre: string, @Res() res: Response): void {
    const { proveedor, cifrado } = this.disponible(nombre);
    const estado = nuevoEstado(proveedor.proveedor);
    res.cookie(COOKIE_ESTADO_SSO, sellarEstado(cifrado, estado), {
      httpOnly: true,
      secure: this.config.APP_ENTORNO !== 'local',
      sameSite: 'lax',
      path: RUTA_COOKIE,
      maxAge: VIGENCIA_ESTADO_SSO_MS,
    });
    res.redirect(
      HttpStatus.FOUND,
      proveedor.urlAutorizacion({
        redirectUri: this.urlRetorno(proveedor),
        state: estado.state,
        nonce: estado.nonce,
        codeChallenge: desafioPkce(estado.verificador),
      }),
    );
  }

  @Get(':proveedor/retorno')
  @ApiOperation({
    summary:
      'Retorno del proveedor: valida el dominio permitido y que el usuario exista en la empresa; luego pide el 2FA según RN-SEG-04.',
  })
  @ApiParam({ name: 'proveedor', enum: PROVEEDORES_SSO })
  @ApiQuery({ name: 'code', required: false })
  @ApiQuery({ name: 'state', required: false })
  @ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO: estado vencido o código inválido.' })
  @ApiForbiddenResponse({
    description: `SIN_PERMISO: «${MENSAJE_CUENTA_NO_REGISTRADA}» (RN-SEG-10).`,
  })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: proveedor no disponible.' })
  async retorno(
    @Param('proveedor') nombre: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<unknown> {
    const { proveedor, cifrado } = this.disponible(nombre);
    // El estado sirve una sola vez, salga bien o mal.
    res.clearCookie(COOKIE_ESTADO_SSO, { path: RUTA_COOKIE });
    const estado = abrirEstado(
      cifrado,
      leerCookie(req.headers.cookie, COOKIE_ESTADO_SSO),
      proveedor.proveedor,
    );
    if (
      estado === null ||
      typeof state !== 'string' ||
      !mismoTexto(state, estado.state) ||
      typeof code !== 'string' ||
      code === ''
    ) {
      throw ingresoNoValido();
    }

    let identidad;
    try {
      identidad = await proveedor.canjearCodigo({
        code,
        redirectUri: this.urlRetorno(proveedor),
        nonce: estado.nonce,
        codeVerifier: estado.verificador,
      });
    } catch (error) {
      if (error instanceof ErrorProveedorSso) throw ingresoNoValido();
      throw error;
    }

    const cuentas = identidad.email_verificado
      ? await this.ingreso.cuentasParaSso(proveedor.proveedor, identidad.email)
      : [];
    if (cuentas.length === 0) {
      await this.ingreso.auditarRechazo(proveedor.proveedor, identidad.email, req.ip);
      throw cuentaNoRegistrada();
    }
    return this.iniciador.continuar(
      {
        proveedor: proveedor.proveedor,
        email: identidad.email,
        cuentas,
        ip: req.ip,
        agente: req.headers['user-agent'],
      },
      res,
    );
  }

  /** Proveedor configurado y cifrado disponible; si no, 404 (P-70, #132). */
  private disponible(nombre: string): {
    proveedor: ProveedorIdentidad;
    cifrado: CifradoSecretos;
  } {
    const proveedor = esProveedorSso(nombre) ? this.proveedores.get(nombre) : undefined;
    if (proveedor === undefined || this.cifrado === null) throw noEncontrado();
    return { proveedor, cifrado: this.cifrado };
  }

  private urlRetorno(proveedor: ProveedorIdentidad): string {
    return new URL(
      `v1/auth/sso/${proveedor.proveedor}/retorno`,
      `${this.config.API_URL_PUBLICA.replace(/\/$/, '')}/`,
    ).toString();
  }
}
