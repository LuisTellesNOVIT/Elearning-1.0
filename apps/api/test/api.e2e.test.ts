import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearAplicacion } from '../src/aplicacion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../src/infraestructura/archivos/almacen-archivos.js';
import { configuracionDePrueba } from './utilidades.js';

describe('API base (T-02 #49)', () => {
  let app: INestApplication;
  let servidor: Parameters<typeof request>[0];

  beforeAll(async () => {
    app = await crearAplicacion(configuracionDePrueba());
    await app.init();
    servidor = app.getHttpServer() as Parameters<typeof request>[0];
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /v1/salud responde 200 con el estado', async () => {
    const r = await request(servidor).get('/v1/salud').expect(200);
    expect(r.body).toMatchObject({
      estado: 'ok',
      servicio: 'novit-learning-api',
      entorno: 'local',
    });
  });

  it('publica el contrato OpenAPI 3 con el prefijo /v1', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    const doc = r.body as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toMatch(/^3\./);
    expect(Object.keys(doc.paths)).toContain('/v1/salud');
    // El servidor de archivos locales no forma parte del contrato.
    expect(Object.keys(doc.paths)).not.toContain('/v1/archivos-locales');
  });

  it('sin prefijo /v1 no hay rutas', async () => {
    await request(servidor).get('/salud').expect(404);
  });

  it('una ruta inexistente responde 404 con el formato de error de la especificación', async () => {
    const r = await request(servidor).get('/v1/no-existe').expect(404);
    expect(r.body).toEqual({
      error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
    });
  });

  it('un JSON mal formado responde 422 VALIDACION', async () => {
    const r = await request(servidor)
      .post('/v1/salud')
      .set('Content-Type', 'application/json')
      .send('{mal')
      .expect(422);
    expect(r.body).toMatchObject({ error: { codigo: 'VALIDACION' } });
  });

  it('sirve un archivo local con URL firmada vigente y rechaza una alterada', async () => {
    const almacen = app.get<AlmacenArchivos>(ALMACEN_ARCHIVOS);
    await almacen.guardar(
      'pruebas/hola.txt',
      Buffer.from('Hola, Perú'),
      'text/plain; charset=utf-8',
    );
    const url = new URL(await almacen.urlFirmada('pruebas/hola.txt'));

    const ok = await request(servidor)
      .get(url.pathname + url.search)
      .expect(200);
    expect(ok.text).toBe('Hola, Perú');
    expect(ok.headers['cache-control']).toBe('private, no-store');

    url.searchParams.set('clave', 'pruebas/otro.txt');
    const alterada = await request(servidor)
      .get(url.pathname + url.search)
      .expect(410);
    expect(alterada.body).toMatchObject({ error: { codigo: 'ENLACE_VENCIDO' } });
  });
});
