import 'reflect-metadata';
import { Controller, Get, Logger, Param } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { crearRegistro } from '../src/comun/registro.js';
import { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO_ALERTAS } from '../src/infraestructura/correo/servicio-correo.js';
import { ServicioAlertas, VENTANA_ALERTA_MS } from '../src/observabilidad/alertas.service.js';
import { Publico } from '../src/seguridad/decoradores.js';
import { configuracionDePrueba } from './utilidades.js';

// T-61 (#380): alertas por correo al equipo NOVIT y registros JSON sin datos personales. Sin base de
// datos: la cuenta de las alertas se decide con la memoria de la instancia (la de la base está en
// test/alertas.integracion.test.ts).

const DESTINO = 'alertas@novit.test';

/** Datos personales y secretos que nunca deben llegar a un registro ni a una alerta. */
const CORREO = 'rosa.quispe@andina.pe';
const CELULAR = '987654321';
const DNI = '45678912';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJyb3NhIn0.Zm1ybWEtZGUtcHJ1ZWJh';
const CLAVE = 'Secreta.2026';
const PERSONALES = [CORREO, CELULAR, DNI, JWT, CLAVE];

const logSonda = new Logger('Sonda');

@Publico()
@Controller('sonda-380')
class SondaController {
  @Get('falla')
  falla(): never {
    throw new Error('fallo interno de prueba');
  }

  @Get('otra-falla')
  otraFalla(): never {
    throw new Error('otro fallo interno');
  }

  /** Registra y falla con datos personales en el texto, como un error de la base mal escrito. */
  @Get('personal/:doc')
  personal(@Param('doc') doc: string): never {
    logSonda.log(`Invitación a ${CORREO}, celular ${CELULAR}, documento ${doc}`);
    logSonda.warn(`Authorization: Bearer ${JWT} password=${CLAVE}`);
    throw new Error(`Duplicado: ${CORREO} / ${doc}`);
  }
}

type Servidor = Parameters<typeof request>[0];

describe('Observabilidad: alertas y registros (T-61 #380)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let correo: CorreoLocal;
  let alertas: ServicioAlertas;
  const salida: string[] = [];

  beforeAll(async () => {
    const config = configuracionDePrueba({ ALERTAS_CORREO: DESTINO });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
      controllers: [SondaController],
    }).compile();
    // Registro JSON, como en Vercel (APP_ENTORNO distinto de local).
    app = modulo.createNestApplication<NestExpressApplication>({
      logger: crearRegistro('pruebas'),
    });
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
    correo = app.get<CorreoLocal>(SERVICIO_CORREO_ALERTAS);
    alertas = app.get(ServicioAlertas);
    const capturar = (trozo: string | Uint8Array): boolean => {
      salida.push(typeof trozo === 'string' ? trozo : Buffer.from(trozo).toString());
      return true;
    };
    vi.spyOn(process.stdout, 'write').mockImplementation(capturar);
    vi.spyOn(process.stderr, 'write').mockImplementation(capturar);
  });

  beforeEach(() => {
    salida.length = 0;
    correo.enviados.length = 0;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('T-61 CA1: un 500 manda la alerta al correo de NOVIT con su request_id', async () => {
    const r = await request(servidor)
      .get('/v1/sonda-380/falla')
      .set('X-Request-Id', 'prueba-380-a')
      .expect(500);
    expect(r.body).toMatchObject({
      error: { codigo: 'ERROR_INTERNO', request_id: 'prueba-380-a' },
    });
    expect(correo.enviados).toHaveLength(1);
    const [alerta] = correo.enviados;
    expect(alerta?.para).toEqual([DESTINO]);
    expect(alerta?.asunto).toBe('[NOVIT Learning · local] Error 500 en GET /v1/sonda-380/falla');
    expect(alerta?.texto).toContain('request_id: prueba-380-a');
    expect(alerta?.texto).toContain('Error: fallo interno de prueba\n');
    expect(alerta?.texto).toContain('(hora de Lima)');
  });

  it('T-61: la misma alerta no se repite en 30 minutos; la siguiente cuenta las omitidas', async () => {
    // La de la prueba anterior abrió la ventana de esta ruta.
    await request(servidor).get('/v1/sonda-380/falla').expect(500);
    await request(servidor).get('/v1/sonda-380/falla').expect(500);
    expect(correo.enviados).toHaveLength(0);

    // Otra ruta es otra alerta.
    await request(servidor)
      .get('/v1/sonda-380/otra-falla')
      .set('X-Request-Id', 'prueba-380-b')
      .expect(500);
    expect(correo.enviados).toHaveLength(1);
    expect(correo.enviados[0]?.texto).toContain('request_id: prueba-380-b');

    const real = Date.now;
    alertas.ahora = () => real() + VENTANA_ALERTA_MS + 1_000;
    try {
      await request(servidor)
        .get('/v1/sonda-380/falla')
        .set('X-Request-Id', 'prueba-380-c')
        .expect(500);
    } finally {
      alertas.ahora = real;
    }
    expect(correo.enviados).toHaveLength(2);
    expect(correo.enviados[1]?.texto).toContain('request_id: prueba-380-c');
    expect(correo.enviados[1]?.texto).toContain(
      'Además hubo 2 alertas iguales desde el último aviso',
    );
  });

  it('T-61 CA2: los registros salen en JSON con request_id y sin correo, celular, documento ni tokens', async () => {
    await request(servidor)
      .get(`/v1/sonda-380/personal/${DNI}?correo=${CORREO}&token=${JWT}&celular=${CELULAR}`)
      .set('X-Request-Id', 'prueba-380-d')
      .set('Authorization', `Bearer ${JWT}`)
      .expect(500);
    const texto = salida.join('');
    for (const dato of PERSONALES) expect(texto).not.toContain(dato);

    const lineas = texto
      .split('\n')
      .filter((l) => l.trim() !== '')
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    const deLaSolicitud = lineas.filter((l) => l.request_id === 'prueba-380-d');
    // El registro de la sonda (log y warn), el error del filtro, la alerta y la línea HTTP.
    expect(deLaSolicitud.length).toBeGreaterThanOrEqual(4);
    expect(deLaSolicitud.map((l) => l.context)).toEqual(
      expect.arrayContaining(['Sonda', 'FiltroErrores', 'Alertas', 'HTTP']),
    );
    expect(JSON.stringify(deLaSolicitud)).toContain('[correo]');
    expect(JSON.stringify(deLaSolicitud)).toContain('[documento]');

    // La alerta tampoco lleva datos personales.
    expect(correo.enviados).toHaveLength(1);
    const alerta = `${correo.enviados[0]?.asunto ?? ''}\n${correo.enviados[0]?.texto ?? ''}`;
    for (const dato of PERSONALES) expect(alerta).not.toContain(dato);
    expect(alerta).toContain('request_id: prueba-380-d');
    expect(alerta).toContain('GET /v1/sonda-380/personal/:id');
  });

  it('T-61: un mensaje de cola que agota sus reintentos alerta con el id del trabajo', async () => {
    const colas = app.get<ColasMemoria>(SERVICIO_COLAS);
    expect(colas).toBeInstanceOf(ColasMemoria);
    let requestIdDelTrabajo: string | undefined;
    colas.registrarProcesador('sonda-380-falla', (_carga, meta) => {
      requestIdDelTrabajo = `trabajo-${meta.id}`;
      logSonda.log(`Procesando para ${CORREO}`);
      return Promise.reject(new Error('el proveedor no responde'));
    });
    const { id } = await colas.encolar('sonda-380-falla', { prueba: true });
    await colas.esperarVacia();

    expect(correo.enviados).toHaveLength(1);
    const [alerta] = correo.enviados;
    expect(alerta?.asunto).toBe(
      '[NOVIT Learning · local] Un mensaje del tema sonda-380-falla agotó sus reintentos',
    );
    expect(alerta?.texto).toContain(`request_id: trabajo-${id}`);
    expect(alerta?.texto).toContain('Entregas: 3 de 3');
    // Los registros del trabajo llevan su id como request_id y tampoco traen el correo.
    const texto = salida.join('');
    expect(texto).not.toContain(CORREO);
    expect(texto).toContain(`"request_id":"${requestIdDelTrabajo}"`);
  }, 15_000);
});
