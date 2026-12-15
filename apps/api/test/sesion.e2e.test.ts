import 'reflect-metadata';
import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firmarJwt, type ReclamosAcceso } from '../src/acceso/criptografia.js';
import { VIGENCIA_SESION } from '../src/acceso/middleware-sesion.js';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion, crearDocumentoOpenApi } from '../src/aplicacion.js';
import {
  AlcanceActual,
  type AlcanceSolicitud,
  PermiteCambioPendiente,
  RequiereRol,
} from '../src/seguridad/index.js';
import { configuracionDePrueba, vigenciaDelToken } from './utilidades.js';

// Sesión del token de acceso (#59, RN-SEG-09): el middleware llena request.sesion antes del guard
// de alcance (#52). Sin base de datos: los tokens se firman aquí con el secreto de prueba.

const JWT = 'secreto-jwt-de-prueba-con-32-caracteres-o-mas';
const ANDINA = 'e0000000-0000-4000-8000-0000000000a1';

@Controller('sonda-sesion')
class SondaSesionController {
  @Get('mis-datos')
  @RequiereRol('trabajador')
  misDatos(@AlcanceActual() alcance: AlcanceSolicitud): AlcanceSolicitud {
    return alcance;
  }

  @Get('permitida')
  @RequiereRol('trabajador')
  @PermiteCambioPendiente()
  permitida(): { ok: true } {
    return { ok: true };
  }
}

const ahora = () => Math.floor(Date.now() / 1000);

const token = (extra: Partial<ReclamosAcceso> = {}, secreto = JWT): string =>
  firmarJwt(secreto, {
    sub: 'f0000000-0000-4000-8000-000000000001',
    sid: 'f0000000-0000-4000-8000-0000000000f1',
    empresa_id: ANDINA,
    aseguradora_id: null,
    roles: [{ clave: 'trabajador', sede_id: null, aprueba_activacion: false }],
    debe_cambiar_password: false,
    iat: ahora(),
    exp: ahora() + 900,
    ...extra,
  });

type Servidor = Parameters<typeof request>[0];

/** Cuerpo de las respuestas de acceso, tipado para las pruebas. */
interface Cuerpo {
  access_token: string;
  desafio_id: string;
  debe_cambiar_password: boolean;
  portal: string;
  registro_app: { secreto: string; otpauth_url: string; qr_svg: string };
  codigos_recuperacion: string[];
  id: string;
  error: { codigo: string; mensaje: string; fields: { campo: string; mensaje: string }[] };
}

const c = (r: request.Response): Cuerpo => r.body as Cuerpo;

describe('Sesión del token de acceso (#59)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;

  beforeAll(async () => {
    const config = configuracionDePrueba();
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
      controllers: [SondaSesionController],
    })
      // Sin base de datos: la vigencia por solicitud (#143) se prueba en acceso.integracion.
      .overrideProvider(VIGENCIA_SESION)
      .useValue(vigenciaDelToken)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  it('RN-SEG-09: con un Bearer válido la ruta recibe la sesión y su alcance', async () => {
    const r = await request(servidor)
      .get('/v1/sonda-sesion/mis-datos')
      .set('Authorization', `Bearer ${token()}`)
      .expect(200);
    expect(r.body).toMatchObject({ alcance: 'propio', empresa_id: ANDINA });
  });

  it('RN-SEG-09: sin token, con token vencido o con otra firma responde 401 NO_AUTENTICADO', async () => {
    const casos = [
      undefined,
      `Bearer ${token({ iat: ahora() - 1000, exp: ahora() - 1 })}`,
      `Bearer ${token({}, 'otro-secreto-con-al-menos-32-caracteres')}`,
      'Basic dXN1YXJpbzpjbGF2ZQ==',
    ];
    for (const autorizacion of casos) {
      const solicitud = request(servidor).get('/v1/sonda-sesion/mis-datos');
      const r = await (
        autorizacion ? solicitud.set('Authorization', autorizacion) : solicitud
      ).expect(401);
      expect(c(r).error).toEqual({ codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' });
    }
  });

  it('RN-SEG-08: un rol sin permiso para la ruta responde 403', async () => {
    const admin = token({
      roles: [{ clave: 'admin_aseguradora', sede_id: null, aprueba_activacion: false }],
    });
    await request(servidor)
      .get('/v1/sonda-sesion/mis-datos')
      .set('Authorization', `Bearer ${admin}`)
      .expect(403);
  });

  it('Primer ingreso (#130, punto 1): con la contraseña por cambiar solo pasan las rutas permitidas', async () => {
    const pendiente = `Bearer ${token({ debe_cambiar_password: true })}`;
    const r = await request(servidor)
      .get('/v1/sonda-sesion/mis-datos')
      .set('Authorization', pendiente)
      .expect(403);
    expect(c(r).error).toEqual({
      codigo: 'SIN_PERMISO',
      mensaje: 'Debes cambiar tu contraseña para continuar.',
    });
    await request(servidor)
      .get('/v1/sonda-sesion/permitida')
      .set('Authorization', pendiente)
      .expect(200);
  });

  it('RN-SEG-01: el login valida sus campos antes de consultar la base (422)', async () => {
    const r = await request(servidor).post('/v1/auth/login').send({ clave: 'x' }).expect(422);
    expect(c(r).error.codigo).toBe('VALIDACION');
    expect(c(r).error.fields[0]?.campo).toBe('identificador');
  });

  it('OpenAPI: los endpoints de acceso de 07-api-rest.md, sección 1, están documentados', () => {
    const doc = crearDocumentoOpenApi(app);
    for (const [ruta, metodo] of [
      ['/v1/auth/login', 'post'],
      ['/v1/auth/2fa/verificar', 'post'],
      ['/v1/auth/2fa/reenviar', 'post'],
      ['/v1/auth/refresh', 'post'],
      ['/v1/auth/logout', 'post'],
      ['/v1/auth/recuperar', 'post'],
      ['/v1/auth/restablecer', 'post'],
      ['/v1/auth/activar', 'post'],
      ['/v1/me', 'get'],
      ['/v1/me/password', 'post'],
    ] as const) {
      expect(doc.paths[ruta]?.[metodo], `${metodo} ${ruta}`).toBeDefined();
    }
    expect(doc.paths['/v1/me']?.get?.security).toEqual([{ bearer: [] }]);
    // RN-ORG-03 (#143): el login documenta el 403 de la empresa suspendida y el 423 del bloqueo.
    const respuestas = doc.paths['/v1/auth/login']?.post?.responses ?? {};
    expect(JSON.stringify(respuestas['403'])).toContain(
      'Tu empresa no tiene acceso activo. Contacta a tu administrador.',
    );
    expect(respuestas['423']).toBeDefined();
    // #306: aceptar la invitación documenta el 410 de RN-USR-05 y el 422 de RN-SEG-02.
    const activar = doc.paths['/v1/auth/activar']?.post?.responses ?? {};
    expect(JSON.stringify(activar['410'])).toContain(
      'Este enlace venció. Pide a tu administrador que te lo reenvíe.',
    );
    expect(activar['422']).toBeDefined();
    expect(doc.paths['/v1/auth/activar']?.post?.security).toBeUndefined();
  });

  it('RN-SEG-13 (#306): POST /auth/activar es público y valida sus campos (422)', async () => {
    const r = await request(servidor).post('/v1/auth/activar').send({ token: 'x' }).expect(422);
    expect(c(r).error.codigo).toBe('VALIDACION');
    expect(c(r).error.fields[0]?.campo).toBe('password');
  });
});
