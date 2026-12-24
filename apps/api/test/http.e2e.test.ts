import 'reflect-metadata';
import { Body, Controller, Get, Logger, Post, ServiceUnavailableException } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Type } from 'class-transformer';
import { IsEmail, IsInt, IsOptional, MaxLength, ValidateNested } from 'class-validator';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion, crearAplicacion } from '../src/aplicacion.js';
import { Publico } from '../src/seguridad/decoradores.js';
import { configuracionDePrueba } from './utilidades.js';

class ContactoDto {
  @IsEmail({}, { message: 'El correo no es válido.' })
  correo!: string;
}

class SondaDto {
  @MaxLength(5, { message: 'Máximo 5 caracteres.' })
  nombre!: string;

  @ValidateNested()
  @Type(() => ContactoDto)
  contacto!: ContactoDto;

  /** Sin mensaje propio, para probar el texto por defecto de class-validator. */
  @IsOptional()
  @IsInt()
  edad?: number;
}

/** Rutas que solo existen en esta prueba, para ejercitar la configuración global. */
@Publico()
@Controller('sonda')
class SondaController {
  @Post()
  crear(@Body() dto: SondaDto): SondaDto {
    return dto;
  }

  @Get('falla')
  falla(): never {
    throw new Error('clave-interna-123 en postgresql://interno');
  }

  @Get('no-disponible')
  noDisponible(): never {
    throw new ServiceUnavailableException('detalle interno');
  }
}

type Servidor = Parameters<typeof request>[0];

describe('Configuración HTTP global', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;

  beforeAll(async () => {
    const config = configuracionDePrueba({ WEB_ORIGEN: 'https://web.novit.test' });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
      controllers: [SondaController],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('un DTO inválido responde 422 VALIDACION con fields, incluidos los anidados', async () => {
    const r = await request(servidor)
      .post('/v1/sonda')
      .send({ nombre: 'demasiado', contacto: { correo: 'x' }, extra: 1 })
      .expect(422);
    const { error } = r.body as { error: { codigo: string; fields: unknown[] } };
    expect(error.codigo).toBe('VALIDACION');
    expect(error.fields).toHaveLength(3);
    expect(error.fields).toEqual(
      expect.arrayContaining([
        { campo: 'nombre', codigo: 'maxLength', mensaje: 'Máximo 5 caracteres.' },
        { campo: 'contacto.correo', codigo: 'isEmail', mensaje: 'El correo no es válido.' },
        { campo: 'extra', codigo: 'whitelistValidation', mensaje: 'Este campo no está permitido.' },
      ]),
    );
  });

  it.each([
    [
      'nestedValidation',
      { nombre: 'Norma', contacto: 'x' },
      'contacto',
      'Debe ser un objeto o una lista.',
    ],
    [
      'isInt',
      { nombre: 'Norma', contacto: { correo: 'norma@andina.test' }, edad: 'x' },
      'edad',
      'El valor no es válido.',
    ],
  ])('el mensaje por defecto de %s sale en español', async (codigo, dto, campo, mensaje) => {
    const r = await request(servidor).post('/v1/sonda').send(dto).expect(422);
    expect(r.body).toMatchObject({ error: { fields: [{ campo, codigo, mensaje }] } });
  });

  it('una solicitud sin cuerpo responde 422 con mensajes en español', async () => {
    const r = await request(servidor).post('/v1/sonda').expect(422);
    const { error } = r.body as { error: { fields: { mensaje: string }[] } };
    expect(error.fields.length).toBeGreaterThan(0);
    expect(r.text).not.toMatch(/must|should|expected|Validation failed/);
  });

  it('un DTO válido pasa', async () => {
    const dto = { nombre: 'Norma', contacto: { correo: 'norma@andina.test' } };
    const r = await request(servidor).post('/v1/sonda').send(dto).expect(201);
    expect(r.body).toEqual(dto);
  });

  it('CORS permite solo el origen de la web, con credenciales', async () => {
    const r = await request(servidor).get('/v1/salud').set('Origin', 'https://ajeno.test');
    expect(r.headers['access-control-allow-origin']).toBe('https://web.novit.test');
    expect(r.headers['access-control-allow-credentials']).toBe('true');
  });

  it('un error no controlado responde 500 con request_id y sin el detalle interno', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const r = await request(servidor).get('/v1/sonda/falla').expect(500);
    const cuerpo = r.body as { error: { codigo: string; request_id: string } };
    expect(cuerpo.error.codigo).toBe('ERROR_INTERNO');
    expect(r.text).not.toMatch(/clave-interna|postgresql|stack/);
    // Soporte encuentra el detalle en el registro con el mismo request_id.
    expect(JSON.stringify(error.mock.calls)).toContain(cuerpo.error.request_id);
  });

  it('cada respuesta lleva X-Request-Id y el 500 usa el mismo request_id (#55)', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const salud = await request(servidor).get('/v1/salud').expect(200);
    expect(salud.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const r = await request(servidor)
      .get('/v1/sonda/falla')
      .set('X-Request-Id', 'web-prueba-55')
      .expect(500);
    expect(r.headers['x-request-id']).toBe('web-prueba-55');
    expect(r.body).toMatchObject({ error: { request_id: 'web-prueba-55' } });
  });

  it('registra cada solicitud con su request_id y sin la consulta (#55)', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await request(servidor)
      .get('/v1/salud?token=secreto-123')
      .set('X-Request-Id', 'acceso-55')
      .expect(200);
    // La línea se escribe al terminar la respuesta.
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/^GET \/v1\/salud 200 \d+ ms$/));
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain('secreto-123');
  });

  it('CORS deja leer X-Request-Id a la web (#55)', async () => {
    const r = await request(servidor).get('/v1/salud').set('Origin', 'https://web.novit.test');
    expect(String(r.headers['access-control-expose-headers'])).toContain('X-Request-Id');
  });

  it('un charset desconocido responde 415 sin registrar un error', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const r = await request(servidor)
      .post('/v1/sonda')
      .set('Content-Type', 'application/json; charset=foo')
      .send('{}')
      .expect(415);
    expect(r.body).toEqual({
      error: { codigo: 'VALIDACION', mensaje: 'La solicitud no es válida.' },
    });
    expect(error).not.toHaveBeenCalled();
  });

  it('un cuerpo demasiado grande responde 413 ARCHIVO_GRANDE', async () => {
    const r = await request(servidor)
      .post('/v1/sonda')
      .send({ nombre: 'x'.repeat(200_000) })
      .expect(413);
    expect(r.body).toMatchObject({ error: { codigo: 'ARCHIVO_GRANDE' } });
  });

  it('un 503 conserva su estado y no expone el detalle', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const r = await request(servidor).get('/v1/sonda/no-disponible').expect(503);
    expect(r.body).toMatchObject({ error: { codigo: 'ERROR_INTERNO' } });
    expect(r.text).not.toContain('detalle interno');
  });
});

describe('Exposición según APP_ENTORNO', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('producción no publica OpenAPI ni envía X-Powered-By', async () => {
    vi.stubEnv('VERCEL_OIDC_TOKEN', 'token-de-prueba');
    const app = await crearAplicacion(
      configuracionDePrueba({
        APP_ENTORNO: 'produccion',
        COLAS_DRIVER: 'vercel',
        ARCHIVOS_DRIVER: 's3',
        S3_BUCKET: 'novit-prueba',
        CORREO_DRIVER: 'resend',
        RESEND_API_KEY: 're_prueba',
        CORREO_REMITENTE: 'no-responder@novit.test',
        CORREO_PRUEBAS: 'pruebas@novit.test',
      }),
    );
    try {
      await app.init();
      const servidor = app.getHttpServer() as Servidor;
      const salud = await request(servidor).get('/v1/salud').expect(200);
      expect(salud.headers).not.toHaveProperty('x-powered-by');
      for (const ruta of ['/v1/openapi', '/v1/openapi.json', '/v1/openapi-yaml']) {
        await request(servidor).get(ruta).expect(404);
      }
    } finally {
      await app.close();
    }
  });
});
