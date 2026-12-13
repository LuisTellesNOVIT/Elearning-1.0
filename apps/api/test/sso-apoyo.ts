import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { RolAsignado } from '@novit/reglas';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type { SesionUsuario, SolicitudConSesion } from '../src/seguridad/index.js';
import type { ProveedorSso } from '../src/sso/dominio.js';
import {
  INICIADOR_SESION_SSO,
  type IngresoSsoValidado,
  type IniciadorSesionSso,
} from '../src/sso/iniciador-sesion-sso.js';
import {
  ErrorProveedorSso,
  type IdentidadSso,
  type ParametrosAutorizacion,
  type ParametrosCanje,
  PROVEEDORES_IDENTIDAD,
  type ProveedorIdentidad,
} from '../src/sso/proveedores/proveedor-identidad.js';
import { configuracionDePrueba } from './utilidades.js';

export type Servidor = Parameters<typeof request>[0];

/**
 * Proveedor falso: el «código» que devuelve el proveedor es el correo de la cuenta, con el sufijo
 * «#no-verificado» si el proveedor no confirma el correo. Valida el nonce y el PKCE como uno real.
 */
export class ProveedorFalso implements ProveedorIdentidad {
  readonly autorizaciones: ParametrosAutorizacion[] = [];

  constructor(readonly proveedor: ProveedorSso) {}

  urlAutorizacion(p: ParametrosAutorizacion): string {
    this.autorizaciones.push(p);
    const url = new URL(`https://${this.proveedor}.proveedor.prueba/autorizar`);
    url.search = new URLSearchParams({
      state: p.state,
      nonce: p.nonce,
      redirect_uri: p.redirectUri,
      code_challenge: p.codeChallenge,
    }).toString();
    return url.toString();
  }

  canjearCodigo(p: ParametrosCanje): Promise<IdentidadSso> {
    if (p.code === 'rechazado') return Promise.reject(new ErrorProveedorSso('rechazado'));
    const [email = '', marca] = p.code.split('#');
    return Promise.resolve({ email: email.toLowerCase(), email_verificado: marca === undefined });
  }
}

/** Hace las veces del inicio de sesión de #59: registra lo que le llega y responde 200. */
export class IniciadorDePrueba implements IniciadorSesionSso {
  readonly ingresos: IngresoSsoValidado[] = [];

  continuar(ingreso: IngresoSsoValidado): Promise<unknown> {
    this.ingresos.push(ingreso);
    return Promise.resolve({ requiere_2fa: true, cuentas: ingreso.cuentas.length });
  }
}

export interface AppSso {
  app: NestExpressApplication;
  servidor: Servidor;
  iniciador: IniciadorDePrueba;
}

export async function crearAppSso(extra: Record<string, string> = {}): Promise<AppSso> {
  const config = configuracionDePrueba(extra);
  const iniciador = new IniciadorDePrueba();
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(PROVEEDORES_IDENTIDAD)
    .useValue(
      new Map<ProveedorSso, ProveedorIdentidad>([
        ['microsoft', new ProveedorFalso('microsoft')],
        ['google', new ProveedorFalso('google')],
      ]),
    )
    .overrideProvider(INICIADOR_SESION_SSO)
    .useValue(iniciador)
    .compile();
  const app = modulo.createNestApplication<NestExpressApplication>();
  // Hace las veces de la autenticación (#59): deja la sesión en la solicitud.
  app.use((req: SolicitudConSesion, _res: Response, next: NextFunction) => {
    const cabecera = req.headers['x-sesion-prueba'];
    if (typeof cabecera === 'string') req.sesion = JSON.parse(cabecera) as SesionUsuario;
    next();
  });
  configurarAplicacion(app, config);
  await app.init();
  return { app, servidor: app.getHttpServer() as Servidor, iniciador };
}

export const rol = (
  clave: RolAsignado['clave'],
  extra: Partial<RolAsignado> = {},
): RolAsignado => ({
  clave,
  sede_id: null,
  aprueba_activacion: false,
  ...extra,
});

export const cabeceraSesion = (sesion: SesionUsuario) => ({
  'x-sesion-prueba': JSON.stringify(sesion),
});

/** Ida y vuelta del SSO: inicia, toma el state y la cookie, y vuelve con el «código». */
export async function ingresarConSso(
  servidor: Servidor,
  proveedor: ProveedorSso,
  codigo: string,
): Promise<request.Response> {
  const ida = await request(servidor).get(`/v1/auth/sso/${proveedor}`).expect(302);
  const destino = new URL(String(ida.headers.location));
  const cookies = ([] as string[]).concat(ida.headers['set-cookie'] ?? []);
  const cookie = cookies.map((c) => c.split(';')[0]).join('; ');
  return request(servidor)
    .get(`/v1/auth/sso/${proveedor}/retorno`)
    .query({ code: codigo, state: destino.searchParams.get('state') ?? '' })
    .set('cookie', cookie);
}
