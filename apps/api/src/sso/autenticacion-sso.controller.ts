import { timingSafeEqual } from 'node:crypto';
import { Controller, Get, HttpStatus, Inject, Param, Query, Req, Res } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiFoundResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorApi } from '../comun/error-api.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { CIFRADO_SECRETOS, type CifradoSecretos } from '../seguridad/cifrado-secretos.js';
import { noEncontrado, Publico } from '../seguridad/index.js';
import { COOKIE_DISPOSITIVO, leerCookie as leerCookieSolicitud } from '../acceso/cookies.js';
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
import {
  cuentaNoRegistrada,
  INICIADOR_SESION_SSO,
  type IniciadorSesionSso,
  urlRetornoWeb,
} from './iniciador-sesion-sso.js';
import { IngresoSsoService } from './ingreso-sso.service.js';
import {
  ErrorProveedorSso,
  PROVEEDORES_IDENTIDAD,
  type ProveedorIdentidad,
  type ProveedoresIdentidad,
} from './proveedores/proveedor-identidad.js';

const RUTA_COOKIE = '/v1/auth/sso';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ¿La solicitud es una navegación del navegador (y no una llamada de un cliente de la API)? */
function esNavegacion(req: Request): boolean {
  const acepta = req.headers.accept;
  return typeof acepta === 'string' && acepta.includes('text/html');
}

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
  @ApiQuery({
    name: 'empresa_id',
    required: false,
    description:
      'Empresa elegida en el selector cuando el correo tiene cuenta en varias (decisiones #4 y #116).',
  })
  @ApiFoundResponse({ description: 'Redirige al proveedor.' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: proveedor no disponible.' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: empresa_id no es un UUID.' })
  iniciar(
    @Param('proveedor') nombre: string,
    @Query('empresa_id') empresaId: string | undefined,
    @Res() res: Response,
  ): void {
    const { proveedor, cifrado } = this.disponible(nombre);
    if (empresaId !== undefined && (typeof empresaId !== 'string' || !UUID.test(empresaId))) {
      throw new ErrorApi('VALIDACION', 'Hay campos inválidos.', HttpStatus.UNPROCESSABLE_ENTITY, [
        { campo: 'empresa_id', codigo: 'FORMATO', mensaje: 'Elige una empresa de la lista.' },
      ]);
    }
    const estado = nuevoEstado(proveedor.proveedor, empresaId?.toLowerCase() ?? null);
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
    description:
      'Redirige (302) a la pantalla /ingresar/sso de la web: con la sesión en la cookie del ' +
      'refresh, con el desafío 2FA (#desafio=…&canal=…, decisión #99) o con el selector de ' +
      'empresa (#proveedor=…&empresas=…). Si el navegador la abre (Accept: text/html), los ' +
      'errores también vuelven a esa pantalla (303, #error=CODIGO); los demás clientes reciben ' +
      'el error en JSON (#139).',
  })
  @ApiParam({ name: 'proveedor', enum: PROVEEDORES_SSO })
  @ApiQuery({ name: 'code', required: false })
  @ApiQuery({ name: 'state', required: false })
  @ApiFoundResponse({ description: 'Vuelve a la web: sesión iniciada, código 2FA o selector.' })
  @ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO: estado vencido o código inválido.' })
  @ApiForbiddenResponse({
    description: `SIN_PERMISO: «${MENSAJE_CUENTA_NO_REGISTRADA}» (RN-SEG-10).`,
  })
  @ApiResponse({ status: 423, description: 'BLOQUEADO (RN-SEG-03, RN-SEG-06).' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: proveedor no disponible.' })
  async retorno(
    @Param('proveedor') nombre: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const disponible = this.disponible(nombre);
    // El estado sirve una sola vez, salga bien o mal.
    res.clearCookie(COOKIE_ESTADO_SSO, { path: RUTA_COOKIE });
    try {
      await this.completar(disponible, code, state, req, res);
    } catch (error) {
      // El navegador vuelve a la web con el código del error, que muestra su mensaje (#139).
      if (error instanceof ErrorApi && esNavegacion(req)) {
        res.redirect(
          HttpStatus.SEE_OTHER,
          urlRetornoWeb(this.config.WEB_ORIGEN, new URLSearchParams({ error: error.codigo })),
        );
        return;
      }
      throw error;
    }
  }

  private async completar(
    { proveedor, cifrado }: { proveedor: ProveedorIdentidad; cifrado: CifradoSecretos },
    code: string | undefined,
    state: string | undefined,
    req: Request,
    res: Response,
  ): Promise<void> {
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
    await this.iniciador.continuar(
      {
        proveedor: proveedor.proveedor,
        email: identidad.email,
        cuentas,
        empresa_id: estado.empresa_id,
        dispositivo: leerCookieSolicitud(req, COOKIE_DISPOSITIVO),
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
