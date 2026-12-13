import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { RolAsignado } from '@novit/reglas';
import type { Response } from 'express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type { Configuracion } from '../src/configuracion/configuracion.js';
import type { SesionUsuario } from '../src/seguridad/index.js';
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
import { VIGENCIA_SESION } from '../src/acceso/middleware-sesion.js';
import { autorizacion, configuracionDePrueba, vigenciaDelToken } from './utilidades.js';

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

/**
 * Reemplaza al inicio de sesión (#59) en las pruebas que solo miran RN-SEG-10: registra lo que le
 * llega y responde 200. Las pruebas de #139 usan el inicio de sesión real.
 */
export class IniciadorDePrueba implements IniciadorSesionSso {
  readonly ingresos: IngresoSsoValidado[] = [];

  continuar(ingreso: IngresoSsoValidado, res: Response): Promise<void> {
    this.ingresos.push(ingreso);
    res.status(200).json({ requiere_2fa: true, cuentas: ingreso.cuentas.length });
    return Promise.resolve();
  }
}

export interface AppSso {
  app: NestExpressApplication;
  servidor: Servidor;
  iniciador: IniciadorDePrueba;
  config: Configuracion;
}

/**
 * App con proveedores de identidad falsos. Con `inicioReal`, el retorno del SSO sigue con el
 * inicio de sesión real (#139); si no, con IniciadorDePrueba.
 */
export async function crearAppSso(
  extra: Record<string, string> = {},
  { inicioReal = false }: { inicioReal?: boolean } = {},
): Promise<AppSso> {
  const config = configuracionDePrueba(extra);
  const iniciador = new IniciadorDePrueba();
  let constructor = Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(PROVEEDORES_IDENTIDAD)
    .useValue(
      new Map<ProveedorSso, ProveedorIdentidad>([
        ['microsoft', new ProveedorFalso('microsoft')],
        ['google', new ProveedorFalso('google')],
      ]),
    );
  if (!inicioReal) {
    constructor = constructor.overrideProvider(INICIADOR_SESION_SSO).useValue(iniciador);
    // Las sesiones de estas pruebas son tokens firmados sin fila en sesion_acceso: la vigencia por
    // solicitud (#143, B1) se prueba en acceso.integracion y sso-login.integracion.
    constructor = constructor.overrideProvider(VIGENCIA_SESION).useValue(vigenciaDelToken);
  }
  const modulo = await constructor.compile();
  const app = modulo.createNestApplication<NestExpressApplication>();
  configurarAplicacion(app, config);
  await app.init();
  return { app, servidor: app.getHttpServer() as Servidor, iniciador, config };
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

/** Token de acceso firmado como el del login (#59), en el encabezado Authorization (#139). */
export const cabeceraSesion = (sesion: SesionUsuario) => autorizacion(sesion);

export interface OpcionesIngresoSso {
  /** Cookies del navegador que viajan al retorno (p. ej. el dispositivo recordado). */
  cookies?: string;
  /** Empresa elegida en el selector (decisiones #4 y #116). */
  empresa_id?: string;
  /** Simula la navegación del navegador (Accept: text/html). */
  navegador?: boolean;
}

/** Ida y vuelta del SSO: inicia, toma el state y la cookie, y vuelve con el «código». */
export async function ingresarConSso(
  servidor: Servidor,
  proveedor: ProveedorSso,
  codigo: string,
  opciones: OpcionesIngresoSso = {},
): Promise<request.Response> {
  const ida = await request(servidor)
    .get(`/v1/auth/sso/${proveedor}`)
    .query(opciones.empresa_id !== undefined ? { empresa_id: opciones.empresa_id } : {})
    .expect(302);
  const destino = new URL(String(ida.headers.location));
  const cookies = ([] as string[]).concat(ida.headers['set-cookie'] ?? []);
  const cookie = [...cookies.map((c) => c.split(';')[0]), opciones.cookies]
    .filter((c) => c !== undefined && c !== '')
    .join('; ');
  const vuelta = request(servidor)
    .get(`/v1/auth/sso/${proveedor}/retorno`)
    .query({ code: codigo, state: destino.searchParams.get('state') ?? '' })
    .set('cookie', cookie);
  return opciones.navegador === true ? vuelta.set('accept', 'text/html,*/*;q=0.8') : vuelta;
}
