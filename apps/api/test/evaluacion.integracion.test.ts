import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { MENSAJES_EVALUACION } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { type CursoConBanco, crearCursoConBanco, preguntasNumeradas } from './banco-datos.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-A05 (#69) contra PostgreSQL real, con la RLS (#52) y la API conectada como novit_api (#142).
// Cubre RN-EVA-01, RN-EVA-04 a RN-EVA-06, RN-EVA-09, RN-BAN-01 y RN-BAN-07 y los casos CP-EVA-09,
// CP-EVA-13 (la copia de la nota mínima al crear la matrícula), CP-BAN-10 y CP-BAN-14 (la parte de
// la evaluación). La calificación de CP-EVA-13 se prueba con HU-T06 (#66).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface CuerpoError {
  error: {
    codigo: string;
    mensaje: string;
    fields?: { campo: string; codigo: string; mensaje: string }[];
  };
}

describe('HU-A05 · Evaluación final (configurar) (#69)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let banco60: CursoConBanco;
  let banco32: CursoConBanco;
  let alt: CursoConBanco;
  let loto: CursoConBanco;
  let sst: CursoConBanco;
  let arequipa: CursoConBanco;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    banco60 = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Manejo defensivo',
      preguntas: preguntasNumeradas(60, 'Pregunta de manejo'),
    });
    banco32 = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Uso correcto de EPP',
      preguntas: preguntasNumeradas(32, 'Pregunta de EPP'),
    });
    alt = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Trabajos en altura',
      preguntas: preguntasNumeradas(12, 'Pregunta de altura'),
    });
    loto = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Riesgo eléctrico y bloqueo LOTO',
      sorteo: 5,
      preguntas: preguntasNumeradas(12, 'Pregunta LOTO'),
    });
    sst = await crearCursoConBanco(bd, {
      empresa: null,
      titulo: 'Seguridad y Salud en el Trabajo (SST)',
      sorteo: 5,
      preguntas: preguntasNumeradas(8, 'Pregunta SST'),
    });
    arequipa = await crearCursoConBanco(bd, {
      empresa: e.arequipa,
      titulo: 'Espacios confinados',
      preguntas: preguntasNumeradas(10, 'Pregunta de espacios confinados'),
    });
    const config = configuracionDePrueba({ DATABASE_URL: url });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string) => ({
    get: (ruta: string) =>
      request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId),
    put: (ruta: string, cuerpo: object) =>
      request(servidor).put(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
    post: (ruta: string, cuerpo: object) =>
      request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
  });
  const admin = () => como(e.usuarios.adminAndina);
  const superadmin = () => como(e.usuarios.superadmin);
  const ruta = (c: CursoConBanco) => `/cursos/${c.curso}/evaluacion`;
  const leer = (c: CursoConBanco) => bd.evaluacion.findUnique({ where: { curso_id: c.curso } });
  const cuerpo = (r: request.Response) => r.body as CuerpoError;

  it('CP-EVA-09 · RN-EVA-01: el sorteo va de 5 a 50 y no pasa de las preguntas del banco', async () => {
    for (const n of [4, 51]) {
      const r = await admin().put(ruta(banco60), { cantidad_sorteo: n });
      expect(r.status).toBe(422);
      expect(cuerpo(r).error.fields).toEqual([
        { campo: 'cantidad_sorteo', codigo: 'RN-EVA-01', mensaje: MENSAJES_EVALUACION.sorteoRango },
      ]);
      expect(await leer(banco60)).toBeNull();
    }
    for (const n of [5, 50]) {
      const r = await admin().put(ruta(banco60), { cantidad_sorteo: n });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ configurada: true, cantidad_sorteo: n });
      expect((await leer(banco60))?.cantidad_sorteo).toBe(n);
    }

    const r33 = await admin().put(ruta(banco32), { cantidad_sorteo: 33 });
    expect(r33.status).toBe(422);
    expect(cuerpo(r33).error.fields?.[0]?.mensaje).toBe(
      'La evaluación sortea 33 preguntas, pero el banco solo tiene 32.',
    );
    expect(await leer(banco32)).toBeNull();
    const r32 = await admin().put(ruta(banco32), { cantidad_sorteo: 32 });
    expect(r32.status).toBe(200);
    expect(r32.body).toMatchObject({
      cantidad_sorteo: 32,
      banco: { id: banco32.banco, preguntas: 32 },
      aviso: { suficiente: true, mensaje: 'Cada intento sortea 32 de estas 32 preguntas' },
    });
  });

  it('RN-EVA-05 · RN-EVA-06 · RN-EVA-09: 3 intentos y 24 h fijos, tiempo de 5 a 180 y respuestas ocultas por defecto', async () => {
    const malos = await admin().put(ruta(alt), {
      cantidad_sorteo: 10,
      intentos_max: 2,
      espera_horas: 12,
      tiempo_limite_min: 4,
      mostrar_respuestas: 'sí',
    });
    expect(malos.status).toBe(422);
    expect(cuerpo(malos).error.fields?.map((f) => [f.campo, f.codigo])).toEqual([
      ['intentos_max', 'RN-EVA-05'],
      ['espera_horas', 'RN-EVA-05'],
      ['tiempo_limite_min', 'RN-EVA-06'],
      ['mostrar_respuestas', 'RN-EVA-09'],
    ]);
    expect(
      (await admin().put(ruta(alt), { cantidad_sorteo: 10, tiempo_limite_min: 181 })).status,
    ).toBe(422);
    expect(await leer(alt)).toBeNull();

    const r = await admin().put(ruta(alt), { cantidad_sorteo: 10 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      intentos_max: 3,
      espera_horas: 24,
      tiempo_limite_min: null,
      mostrar_respuestas: false,
      nota_minima: 14,
      nota_minima_de: 'evaluacion',
    });
    const con = await admin().put(ruta(alt), {
      cantidad_sorteo: 12,
      nota_minima: 15.5,
      intentos_max: 3,
      espera_horas: 24,
      tiempo_limite_min: 15,
      mostrar_respuestas: true,
    });
    expect(con.status).toBe(200);
    const guardada = await leer(alt);
    expect({
      sorteo: guardada?.cantidad_sorteo,
      nota: guardada?.nota_minima.toString(),
      tiempo: guardada?.tiempo_limite_min,
      mostrar: guardada?.mostrar_respuestas,
      intentos: guardada?.intentos_max,
      espera: guardada?.espera_horas,
    }).toEqual({ sorteo: 12, nota: '15.5', tiempo: 15, mostrar: true, intentos: 3, espera: 24 });
    const get = await admin().get(ruta(alt));
    expect(get.status).toBe(200);
    expect(get.body).toMatchObject({ configurada: true, nota_minima: 15.5, tiempo_limite_min: 15 });
  });

  it('RN-EVA-04: la nota mínima de la evaluación va de 11.0 a 20.0 con un decimal', async () => {
    for (const nota of [10.9, 20.1, 14.25]) {
      const r = await admin().put(ruta(loto), { cantidad_sorteo: 5, nota_minima: nota });
      expect(r.status).toBe(422);
      expect(cuerpo(r).error.fields?.[0]).toMatchObject({
        campo: 'nota_minima',
        codigo: 'RN-EVA-04',
      });
    }
    expect((await leer(loto))?.nota_minima.toString()).toBe('14');
  });

  it('GET sin evaluación: valores por defecto con la nota mínima de la empresa (P-91 #176)', async () => {
    await bd.empresa.update({ where: { id: e.arequipa }, data: { nota_minima: 15 } });
    const r = await como(e.usuarios.adminArequipa).get(ruta(arequipa));
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      curso: expect.objectContaining({ id: arequipa.curso, estado: 'borrador' }) as unknown,
      banco: { id: arequipa.banco, nombre: 'Espacios confinados', preguntas: 10 },
      configurada: false,
      cantidad_sorteo: null,
      cantidad_sugerida: expect.any(Number) as number,
      nota_minima: 15,
      intentos_max: 3,
      espera_horas: 24,
      tiempo_limite_min: null,
      mostrar_respuestas: false,
      nota_minima_de: 'evaluacion',
      aviso: null,
    });
  });

  it('RN-BAN-07: el aviso avisa si el banco ya no alcanza para el sorteo', async () => {
    const c = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Orden y limpieza',
      sorteo: 10,
      preguntas: preguntasNumeradas(7, 'Pregunta de orden'),
    });
    const r = await admin().get(ruta(c));
    expect(r.body).toMatchObject({
      aviso: {
        suficiente: false,
        mensaje: 'La evaluación sortea 10 preguntas, pero el banco solo tiene 7.',
      },
    });
  });

  it('CP-BAN-10 · RN-BAN-01: un solo banco por curso; la evaluación no usa el banco de otro curso', async () => {
    // La base rechaza un segundo banco para ALT (no hay endpoint para crear bancos, P-81 #159).
    await expect(
      bd.bancoPreguntas.create({
        data: { empresa_id: e.andina, curso_id: alt.curso, nombre: 'Segundo banco de altura' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    const antes = await leer(alt);
    for (const otro of [loto.banco, arequipa.banco, randomUUID()]) {
      const r = await admin().put(ruta(alt), { banco_id: otro, cantidad_sorteo: 5 });
      expect(r.status).toBe(409);
      expect(cuerpo(r).error).toEqual({
        codigo: 'CONFLICTO',
        mensaje: MENSAJES_EVALUACION.bancoAjeno,
      });
    }
    expect(await leer(alt)).toEqual(antes);
    // La FK compuesta evaluacion(banco_id, curso_id) también lo impide en la base.
    await expect(
      bd.evaluacion.update({ where: { curso_id: loto.curso }, data: { banco_id: alt.banco } }),
    ).rejects.toThrow();
    // Con su propio banco sí se guarda.
    const r = await admin().put(ruta(alt), { banco_id: alt.banco, cantidad_sorteo: 6 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ cantidad_sorteo: 6, banco: { id: alt.banco } });
    expect(
      (await admin().put(ruta(alt), { banco_id: 'banco-loto', cantidad_sorteo: 6 })).status,
    ).toBe(422);
  });

  it('CP-BAN-14 · RN-BAN-01: el admin de empresa no cambia la evaluación de un curso general; el superadmin sí', async () => {
    const antes = await leer(sst);
    for (const r of [
      await admin().get(ruta(sst)),
      await admin().put(ruta(sst), { cantidad_sorteo: 6 }),
    ]) {
      expect(r.status).toBe(403);
      expect(cuerpo(r).error.codigo).toBe('SIN_PERMISO');
    }
    expect(await leer(sst)).toEqual(antes);

    const r = await superadmin().put(ruta(sst), { cantidad_sorteo: 8, mostrar_respuestas: true });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      cantidad_sorteo: 8,
      mostrar_respuestas: true,
      nota_minima_de: 'empresa',
      curso: { empresa_id: null },
    });
    expect((await leer(sst))?.cantidad_sorteo).toBe(8);
    expect((await superadmin().get(ruta(sst))).status).toBe(200);
  });

  it('#565 · RN-EVA-01: el superadmin pone 5, 10 o 20 en todo el catálogo general; el admin no', async () => {
    const general = '/evaluaciones/cantidad-preguntas';
    const propioAntes = await leer(loto);
    expect((await admin().get(general)).status).toBe(403);
    expect((await admin().put(general, { cantidad_sorteo: 5 })).status).toBe(403);
    expect((await superadmin().put(general, { cantidad_sorteo: 7 })).status).toBe(422);

    const cinco = await superadmin().put(general, { cantidad_sorteo: 5 });
    expect(cinco.status).toBe(200);
    // La base es compartida: otras pruebas dejan cursos generales con bancos cortos.
    const { sin_cambio } = cinco.body as { sin_cambio: { id: string; preguntas: number }[] };
    expect(sin_cambio.map((c) => c.id)).not.toContain(sst.curso);
    expect(sin_cambio.every((c) => c.preguntas < 5)).toBe(true);
    expect((await leer(sst))?.cantidad_sorteo).toBe(5);
    expect((await admin().get(ruta(alt))).body).toHaveProperty('cantidad_sugerida');

    // El banco de SST tiene 8 preguntas: con 20 se queda como estaba y se informa.
    const veinte = await superadmin().put(general, { cantidad_sorteo: 20 });
    expect(veinte.body).toMatchObject({
      sin_cambio: expect.arrayContaining([
        expect.objectContaining({ id: sst.curso, preguntas: 8 }),
      ]) as unknown,
    });
    expect((await leer(sst))?.cantidad_sorteo).toBe(5);
    expect(await leer(loto)).toEqual(propioAntes);
    await superadmin().put(ruta(sst), { cantidad_sorteo: 8, mostrar_respuestas: true });
  });

  it('RN-SEG-08: aislamiento entre empresas y permisos por rol', async () => {
    // Otra empresa: 404 sin revelar que existe (decisión #9).
    for (const r of [
      await admin().get(ruta(arequipa)),
      await admin().put(ruta(arequipa), { cantidad_sorteo: 5 }),
      await como(e.usuarios.adminArequipa).get(ruta(loto)),
      await como(e.usuarios.adminArequipa).put(ruta(loto), { cantidad_sorteo: 5 }),
    ]) {
      expect(r.status).toBe(404);
      expect(cuerpo(r).error.codigo).toBe('NO_ENCONTRADO');
    }
    // Roles sin evaluacion.configurar: 403.
    for (const usuario of [
      e.usuarios.rosaLima,
      e.usuarios.supervisorLima,
      e.usuarios.adminFeSeguros,
      e.usuarios.adminSur,
    ]) {
      const r = await como(usuario).put(ruta(loto), { cantidad_sorteo: 6 });
      expect(r.status).toBe(403);
      expect((await como(usuario).get(ruta(loto))).status).toBe(403);
    }
    expect((await leer(loto))?.cantidad_sorteo).toBe(5);
    // Sin sesión: 401.
    expect((await request(servidor).get(`/v1${ruta(loto)}`)).status).toBe(401);
  });

  it('valida la ruta, el cuerpo y el curso sin banco', async () => {
    expect((await admin().get('/cursos/no-es-uuid/evaluacion')).status).toBe(404);
    expect((await admin().get(`/cursos/${randomUUID()}/evaluacion`)).status).toBe(404);
    const extra = await admin().put(ruta(loto), { cantidad_sorteo: 5, otra_cosa: 1 });
    expect(extra.status).toBe(422);

    const sinBanco = await bd.curso.create({
      data: {
        empresa_id: e.andina,
        categoria_id: (await bd.categoria.findFirstOrThrow({ select: { id: true } })).id,
        codigo: `SB${randomUUID()
          .replace(/[^0-9]/g, '')
          .slice(0, 4)}`,
        titulo: `Curso sin banco ${randomUUID().slice(0, 6)}`,
        descripcion: 'Curso de prueba sin banco de preguntas.',
        portada_url: '/muestra/cursos/loto.jpg',
        duracion_min: 30,
        nivel: 'basico',
        obligatorio: false,
        alto_riesgo: false,
        estado: 'borrador',
      },
      select: { id: true },
    });
    const get = await admin().get(`/cursos/${sinBanco.id}/evaluacion`);
    expect(get.status).toBe(200);
    expect(get.body).toMatchObject({ banco: null, configurada: false });
    const put = await admin().put(`/cursos/${sinBanco.id}/evaluacion`, { cantidad_sorteo: 5 });
    expect(put.status).toBe(409);
    expect(cuerpo(put).error.mensaje).toBe(MENSAJES_EVALUACION.sinBanco);
  });

  describe('RN-EVA-04 · la nota mínima se copia al crear la matrícula', () => {
    const publicar = (c: CursoConBanco) =>
      bd.curso.update({
        where: { id: c.curso },
        data: { estado: 'publicado', obligatorio: false },
      });
    const inscribir = (usuario: string, c: CursoConBanco) =>
      como(usuario).post('/me/matriculas', { curso_id: c.curso });
    const notaDe = async (usuario: string, c: CursoConBanco) =>
      (
        await bd.matricula.findFirstOrThrow({
          where: { usuario_id: usuario, curso_id: c.curso },
          select: { nota_minima: true },
        })
      ).nota_minima.toString();

    it('CP-EVA-13: en un curso general manda la de la empresa y un cambio no afecta a quien ya está matriculado', async () => {
      await publicar(sst);
      await bd.empresa.update({ where: { id: e.andina }, data: { nota_minima: 14 } });
      expect((await inscribir(e.usuarios.rosaLima, sst)).status).toBe(201);
      // La empresa cambia su nota mínima a 16.0 (PATCH /empresas llega con HU-A13, P-91 #176).
      await bd.empresa.update({ where: { id: e.andina }, data: { nota_minima: 16 } });
      expect((await inscribir(e.usuarios.elenaCallao, sst)).status).toBe(201);
      expect(await notaDe(e.usuarios.rosaLima, sst)).toBe('14');
      expect(await notaDe(e.usuarios.elenaCallao, sst)).toBe('16');
      await bd.empresa.update({ where: { id: e.andina }, data: { nota_minima: 14 } });
    });

    it('en un curso propio manda la de su evaluación, copiada al crear la matrícula', async () => {
      const propio = await crearCursoConBanco(bd, {
        empresa: e.andina,
        titulo: 'Primeros auxilios',
        preguntas: preguntasNumeradas(10, 'Pregunta de primeros auxilios'),
      });
      await publicar(propio);
      expect(
        (await admin().put(ruta(propio), { cantidad_sorteo: 5, nota_minima: 16 })).status,
      ).toBe(200);
      expect((await inscribir(e.usuarios.rosaLima, propio)).status).toBe(201);
      expect(
        (await admin().put(ruta(propio), { cantidad_sorteo: 5, nota_minima: 12.5 })).status,
      ).toBe(200);
      expect((await inscribir(e.usuarios.elenaCallao, propio)).status).toBe(201);
      expect(await notaDe(e.usuarios.rosaLima, propio)).toBe('16');
      expect(await notaDe(e.usuarios.elenaCallao, propio)).toBe('12.5');
    });
  });
});
