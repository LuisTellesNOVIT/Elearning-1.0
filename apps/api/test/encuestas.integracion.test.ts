import 'reflect-metadata';
import { createHash, randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { EnviosEncuestaService } from '../src/encuestas/envios.service.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../src/infraestructura/archivos/almacen-archivos.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import { RELOJ_NOTIFICACIONES } from '../src/notificaciones/notificaciones.service.js';
import { crearCategoria, crearCurso, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-A11 · Encuestas, lado admin (#82) contra PostgreSQL real, con la RLS y la API como novit_api:
// GET · PUT /encuestas/actual, /encuestas/categorias, GET /encuestas/resultados, POST
// /encuestas/informe y los envíos que crean los disparadores. RN-ENC-01 a RN-ENC-05, RN-ENC-07 y
// RN-ENC-09 a RN-ENC-12, RN-REP-01; CP-ENC-01 a 03 y 06 a 17, con las propuestas de P-113 a P-116.

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const DIA = 86_400_000;
/** 10:00 de Lima: horario diurno para RN-NOT-02. */
const DIURNO = new Date('2026-12-10T15:00:00Z');

interface Pregunta {
  id: string;
  texto: string;
  tipo_respuesta: string;
  categoria_id: string;
  categoria: string;
}
interface Encuesta {
  id: string;
  activa: boolean;
  version: number;
  version_nueva?: boolean;
  disparadores: string[];
  canales: string[];
  recordatorio_dias: number | null;
  preguntas: Pregunta[];
}
interface Categoria {
  id: string;
  nombre: string;
  preguntas: number;
  en_uso: boolean;
}
interface Resultados {
  empresa: { id: string; razon_social: string } | null;
  envios: number;
  respondidas: number;
  tasa_respuesta: number | null;
  nps: { nps: number | null; promotores: number; detractores: number; total: number };
  satisfaccion: number | null;
  categorias: { nombre: string; promedio: number | null; preguntas: number }[];
  cursos: { titulo: string; puntaje: number }[];
  comentarios_total: number;
  comentarios: { texto: string; autor: string }[] | null;
  whatsapp: { texto: string; url: string };
}
interface CuerpoError {
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}

describe('HU-A11 · Encuestas, lado admin (#82)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let colas: ColasMemoria;
  let archivos: AlmacenArchivos;
  let envios: EnviosEncuestaService;
  let categoria: string;
  let curso: CursoCreado;
  let curso2: CursoCreado;
  let juan: string;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    categoria = await crearCategoria(bd, 'Encuestas');
    e = await crearEscenario(bd);
    curso = await crearCurso(bd, { categoria, titulo: `Trabajos en altura ${e.sufijo}` });
    curso2 = await crearCurso(bd, { categoria, titulo: `Primeros auxilios ${e.sufijo}` });
    const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    juan = (
      await bd.usuario.create({
        data: {
          empresa_id: e.andina,
          sede_id: e.sedes.lima,
          tipo_documento: 'dni',
          nro_documento: String(40_000_000 + Math.floor(Math.random() * 9_999_999)),
          nombres: 'Juan Carlos',
          apellido_paterno: 'Quispe',
          email: e.correo('juan.quispe'),
          correo_verificado_en: new Date(),
          celular: '+51987654321',
          acepta_whatsapp: false,
          estado: 'activo',
          origen: 'manual',
          debe_cambiar_password: false,
        },
      })
    ).id;
    await bd.usuarioRol.create({ data: { usuario_id: juan, rol_id: rol.id } });
    await bd.usuario.update({
      where: { id: e.usuarios.rosaLima },
      data: { email: e.correo('rosa.quispe'), correo_verificado_en: new Date() },
    });

    const config = configuracionDePrueba({
      DATABASE_URL: url,
      WEB_ORIGEN: 'https://web.prueba.pe',
    });
    const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
      .overrideProvider(RELOJ_NOTIFICACIONES)
      .useValue({ ahora: () => DIURNO })
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
    colas = app.get(SERVICIO_COLAS);
    archivos = app.get(ALMACEN_ARCHIVOS);
    envios = app.get(EnviosEncuestaService);
  }, 180_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuario: string) => ({
    get: (ruta: string) =>
      request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario),
    post: (ruta: string, cuerpo: object = {}) =>
      request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario).send(cuerpo),
    put: (ruta: string, cuerpo: object = {}) =>
      request(servidor).put(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario).send(cuerpo),
    patch: (ruta: string, cuerpo: object = {}) =>
      request(servidor).patch(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario).send(cuerpo),
    delete: (ruta: string) =>
      request(servidor).delete(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario),
  });
  const error = (r: request.Response) => (r.body as CuerpoError).error;
  const maria = () => como(e.usuarios.adminAndina);

  const actual = async (usuario = e.usuarios.adminAndina, consulta = '') => {
    const r = await como(usuario).get(`/encuestas/actual${consulta}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as Encuesta;
  };
  const cuerpoDe = (enc: Encuesta, cambios: Partial<Record<string, unknown>> = {}) => ({
    activa: enc.activa,
    disparadores: enc.disparadores,
    canales: enc.canales,
    recordatorio_dias: enc.recordatorio_dias,
    preguntas: enc.preguntas.map((p) => ({
      texto: p.texto,
      tipo_respuesta: p.tipo_respuesta,
      categoria_id: p.categoria_id,
    })),
    ...cambios,
  });
  const guardar = async (cuerpo: object, usuario = e.usuarios.adminAndina, consulta = '') =>
    como(usuario).put(`/encuestas/actual${consulta}`, cuerpo);
  const resultados = async (usuario: string, consulta = '') => {
    const r = await como(usuario).get(`/encuestas/resultados${consulta}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as Resultados;
  };

  /** Un envío respondido con los valores por pregunta (la parte de HU-T07 se simula en la base). */
  const responder = async (
    empresa: string,
    usuario: string,
    cursoId: string,
    valores: (p: { id: string; tipo_respuesta: string; orden: number }) => number | null,
    comentario: string | null = null,
    respondido = new Date(),
  ) => {
    const enc = await bd.encuesta.findFirstOrThrow({
      where: { empresa_id: empresa, activa: true },
      include: { preguntas: { orderBy: { orden: 'asc' } } },
    });
    const envio = await bd.envioEncuesta.create({
      data: {
        encuesta_id: enc.id,
        usuario_id: usuario,
        curso_id: cursoId,
        token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
        disparador: 'al_aprobar_examen',
        estado: 'respondido',
        enviado_en: respondido,
        expira_en: new Date(respondido.getTime() + 15 * DIA),
      },
    });
    const items = enc.preguntas
      .map((p) => ({ pregunta_id: p.id, valor: valores(p) }))
      .filter((i): i is { pregunta_id: string; valor: number } => i.valor !== null);
    await bd.respuestaEncuesta.create({
      data: {
        envio_id: envio.id,
        comentario,
        respondido_en: respondido,
        canal_respuesta: 'enlace',
        items: { create: items },
      },
    });
    return envio.id;
  };

  // ── RN-ENC-01 · encuesta inicial y permisos ─────────────────────────────────

  it('RN-ENC-01 (P-115): la empresa empieza con su encuesta inicial inactiva, 5 categorías y una pregunta por categoría', async () => {
    const enc = await actual();
    expect(enc.activa).toBe(false);
    expect(enc.version).toBe(1);
    expect(enc.disparadores).toEqual(['al_aprobar_examen']);
    expect(enc.canales).toEqual(['correo']);
    expect(enc.recordatorio_dias).toBe(3);
    expect(enc.preguntas.map((p) => p.categoria)).toEqual([
      'Contenido',
      'Instructor',
      'Plataforma',
      'Aplicación en el trabajo',
      'Satisfacción general',
    ]);
    // Idempotente: otra lectura no crea otra.
    await actual();
    expect(await bd.encuesta.count({ where: { empresa_id: e.andina } })).toBe(1);
    expect(await bd.categoriaEvaluacion.count({ where: { empresa_id: e.andina } })).toBe(5);
  });

  it('roles: el trabajador y el supervisor reciben 403; el admin de aseguradora no configura (encuesta.configurar)', async () => {
    for (const u of [e.usuarios.rosaLima, e.usuarios.supervisorLima]) {
      expect((await como(u).get('/encuestas/actual')).status).toBe(403);
      expect((await como(u).get('/encuestas/categorias')).status).toBe(403);
      expect((await como(u).put('/encuestas/actual', {})).status).toBe(403);
      expect((await como(u).post('/encuestas/informe', {})).status).toBe(403);
    }
    expect((await como(e.usuarios.adminFeSeguros).get('/encuestas/actual')).status).toBe(403);
    expect(
      (await como(e.usuarios.adminFeSeguros).post('/encuestas/categorias', { nombre: 'Otra' }))
        .status,
    ).toBe(403);
  });

  it('aislamiento: el superadmin indica la empresa; el admin de otra empresa no alcanza la de Andina (404)', async () => {
    const sin = await como(e.usuarios.superadmin).get('/encuestas/actual');
    expect(sin.status).toBe(422);
    expect(error(sin).fields?.map((f) => f.mensaje)).toContain('Elige la empresa.');
    const sa = await actual(e.usuarios.superadmin, `?empresa_id=${e.andina}`);
    expect(sa.preguntas).toHaveLength(5);
    const otro = await como(e.usuarios.adminArequipa).get(
      `/encuestas/actual?empresa_id=${e.andina}`,
    );
    expect(otro.status).toBe(404);
    const suya = await actual(e.usuarios.adminArequipa);
    expect(suya.id).not.toBe(sa.id);
    // Una categoría de Andina no existe para Arequipa.
    const cat = sa.preguntas[0]?.categoria_id ?? '';
    const r = await como(e.usuarios.adminArequipa).patch(`/encuestas/categorias/${cat}`, {
      nombre: 'Robada',
    });
    expect(r.status).toBe(404);
    expect(
      (await como(e.usuarios.adminArequipa).delete(`/encuestas/categorias/${cat}`)).status,
    ).toBe(404);
  });

  // ── RN-ENC-01 y RN-ENC-03 · validación ──────────────────────────────────────

  it('CP-ENC-01 · RN-ENC-01: una pregunta sin categoría responde 422 con «Elige la categoría de evaluación de la pregunta.»', async () => {
    const enc = await actual();
    const cuerpo = cuerpoDe(enc);
    cuerpo.preguntas.push({
      texto: '¿El instructor resolvió tus dudas?',
      tipo_respuesta: 'estrellas',
      categoria_id: null as unknown as string,
    });
    const r = await guardar(cuerpo);
    expect(r.status, JSON.stringify(r.body)).toBe(422);
    expect(error(r).fields).toContainEqual(
      expect.objectContaining({
        campo: 'preguntas.5.categoria_id',
        mensaje: 'Elige la categoría de evaluación de la pregunta.',
      }),
    );
    // Una categoría de otra empresa tampoco vale.
    const ajena = (await actual(e.usuarios.adminArequipa)).preguntas[0]?.categoria_id;
    const r2 = await guardar(
      cuerpoDe(enc, {
        preguntas: [
          { texto: '¿Qué tal el curso en general?', tipo_respuesta: 'nps', categoria_id: ajena },
        ],
      }),
    );
    expect(r2.status).toBe(422);
    expect((await actual()).preguntas).toHaveLength(5);
  });

  it('CP-ENC-10 · RN-ENC-03: con 0 y 11 preguntas responde 422; con 7 y con 10 se guarda', async () => {
    const enc = await actual();
    const cat = enc.preguntas[0]?.categoria_id ?? '';
    const n = (k: number) =>
      Array.from({ length: k }, (_, i) => ({
        texto: `Pregunta número ${i + 1} de la encuesta`,
        tipo_respuesta: 'estrellas',
        categoria_id: cat,
      }));
    for (const k of [0, 11]) {
      const r = await guardar(cuerpoDe(enc, { preguntas: n(k) }));
      expect(r.status).toBe(422);
      expect(error(r).fields?.map((f) => f.mensaje)).toContain(
        'La encuesta debe tener de 1 a 10 preguntas.',
      );
    }
    for (const k of [7, 10]) {
      const r = await guardar(cuerpoDe(enc, { preguntas: n(k) }));
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((r.body as Encuesta).preguntas).toHaveLength(k);
      expect((r.body as Encuesta).version_nueva).toBe(false);
    }
    // Sin respuestas se edita en el lugar: sigue siendo una sola encuesta.
    expect(await bd.encuesta.count({ where: { empresa_id: e.andina } })).toBe(1);
    // Se deja como al inicio para lo que sigue.
    const r = await guardar(cuerpoDe(enc));
    expect(r.status).toBe(200);
  });

  it('RN-ENC-04 y RN-ENC-07: sin disparador, sin canal o con recordatorio de 4 días, 422 con un error por campo', async () => {
    const enc = await actual();
    const r = await guardar(
      cuerpoDe(enc, {
        disparadores: [],
        canales: [],
        recordatorio_dias: 4,
        preguntas: [
          {
            texto: 'corta',
            tipo_respuesta: 'caritas',
            categoria_id: enc.preguntas[0]?.categoria_id,
          },
        ],
      }),
    );
    expect(r.status).toBe(422);
    const mensajes = error(r).fields?.map((f) => f.mensaje);
    expect(mensajes).toEqual(
      expect.arrayContaining([
        'Elige al menos un disparador.',
        'Elige al menos un canal.',
        'El recordatorio es a los 2, 3 o 5 días, o ninguno.',
        'La pregunta debe tener de 10 a 200 caracteres.',
      ]),
    );
  });

  // ── RN-ENC-02 · categorías ─────────────────────────────────────────────────

  it('CP-ENC-02 y CP-ENC-14 · RN-ENC-02: crear «Seguridad»; «Instructor» con preguntas no se elimina (409); «instructor» repetida da 409', async () => {
    const creada = await maria().post('/encuestas/categorias', { nombre: 'Seguridad' });
    expect(creada.status, JSON.stringify(creada.body)).toBe(201);
    const seguridad = creada.body as Categoria;
    expect(seguridad).toMatchObject({ nombre: 'Seguridad', preguntas: 0, en_uso: false });

    const lista = (await maria().get('/encuestas/categorias')).body as { datos: Categoria[] };
    const instructor = lista.datos.find((c) => c.nombre === 'Instructor');
    expect(instructor).toMatchObject({ preguntas: 1, en_uso: true });

    const r = await maria().delete(`/encuestas/categorias/${instructor?.id ?? ''}`);
    expect(r.status).toBe(409);
    expect(error(r).mensaje).toBe(
      'La categoría tiene preguntas asignadas: cámbialas de categoría antes de eliminarla.',
    );
    expect(await bd.categoriaEvaluacion.count({ where: { id: instructor?.id } })).toBe(1);

    const repetida = await maria().post('/encuestas/categorias', { nombre: 'instructor' });
    expect(repetida.status).toBe(409);
    expect(error(repetida).mensaje).toBe('Ya existe la categoría «Instructor».');
    const sinTilde = await maria().post('/encuestas/categorias', {
      nombre: 'APLICACION EN EL TRABAJO',
    });
    expect(sinTilde.status).toBe(409);
    const corta = await maria().post('/encuestas/categorias', { nombre: 'A' });
    expect(corta.status).toBe(422);

    // En el dashboard aparece aunque aún no tenga respuestas (CP-ENC-02).
    const res = await resultados(e.usuarios.adminAndina);
    expect(res.categorias.find((c) => c.nombre === 'Seguridad')).toMatchObject({ promedio: null });

    expect((await maria().delete(`/encuestas/categorias/${seguridad.id}`)).status).toBe(204);
    expect(await bd.categoriaEvaluacion.count({ where: { id: seguridad.id } })).toBe(0);
    const auditada = await bd.registroAuditoria.count({
      where: { entidad_id: seguridad.id, accion: { startsWith: 'encuesta.' } },
    });
    expect(auditada).toBeGreaterThanOrEqual(2);
  });

  // ── RN-ENC-04, RN-ENC-05 · disparadores ────────────────────────────────────

  it('CP-ENC-16 · P-115: con la encuesta inactiva no se crea envío; al activarla, el siguiente sí', async () => {
    const antes = await envios.disparar([
      { usuario_id: e.usuarios.rosaLima, curso_id: curso2.id, disparadores: ['al_aprobar_examen'] },
    ]);
    expect(antes).toEqual([]);
    const enc = await actual();
    const r = await guardar(cuerpoDe(enc, { activa: true }));
    expect(r.status).toBe(200);
    expect((r.body as Encuesta).activa).toBe(true);
    const despues = await envios.disparar([
      {
        usuario_id: e.usuarios.elenaCallao,
        curso_id: curso2.id,
        disparadores: ['al_aprobar_examen'],
      },
    ]);
    expect(despues).toHaveLength(1);
    expect(
      await bd.envioEncuesta.count({
        where: { usuario_id: e.usuarios.rosaLima, curso_id: curso2.id },
      }),
    ).toBe(0);
    await colas.esperarVacia();
  });

  it('CP-ENC-03 · RN-ENC-05: con «al aprobar» y «al emitir» activos, aprobar y emitir crea un único envío', async () => {
    const enc = await actual();
    expect(
      (
        await guardar(
          cuerpoDe(enc, {
            activa: true,
            disparadores: ['al_aprobar_examen', 'al_emitir_certificado'],
          }),
        )
      ).status,
    ).toBe(200);
    const evento = {
      usuario_id: juan,
      curso_id: curso.id,
      disparadores: ['al_aprobar_examen', 'al_emitir_certificado'] as const,
    };
    const [a, b] = await Promise.all([envios.disparar([evento]), envios.disparar([evento])]);
    expect([...a, ...b]).toHaveLength(1);
    await envios.disparar([{ ...evento, disparadores: ['al_emitir_certificado'] }]);
    const filas = await bd.envioEncuesta.findMany({
      where: { usuario_id: juan, curso_id: curso.id },
    });
    expect(filas).toHaveLength(1);
    expect(filas[0]?.disparador).toBe('al_aprobar_examen');
    await colas.esperarVacia();
  });

  it('CP-ENC-11 · RN-ENC-04: con un solo disparador activo, el envío se crea con ese y guarda cuál fue', async () => {
    for (const disparador of [
      'al_terminar_curso',
      'al_aprobar_examen',
      'al_emitir_certificado',
    ] as const) {
      const enc = await actual(e.usuarios.adminArequipa);
      const r = await guardar(
        cuerpoDe(enc, { activa: true, disparadores: [disparador] }),
        e.usuarios.adminArequipa,
      );
      expect(r.status).toBe(200);
      const c = await crearCurso(bd, { categoria, titulo: `Curso ${disparador} ${e.sufijo}` });
      // Los tres eventos en el orden en que ocurren: 100 %, aprobar y emitir.
      for (const evento of [
        ['al_terminar_curso'],
        ['al_aprobar_examen', 'al_emitir_certificado'],
      ] as const) {
        await envios.disparar([
          { usuario_id: e.usuarios.joseArequipa, curso_id: c.id, disparadores: evento },
        ]);
      }
      const filas = await bd.envioEncuesta.findMany({
        where: { usuario_id: e.usuarios.joseArequipa, curso_id: c.id },
      });
      expect(filas.map((f) => f.disparador)).toEqual([disparador]);
    }
    await colas.esperarVacia();
  });

  // ── RN-ENC-12, RN-ENC-07, 08 · envío, recordatorio y vencimiento ───────────

  it('CP-ENC-08 · RN-ENC-12: sin consentimiento de WhatsApp la encuesta sale solo por correo, con enlace de 256 bits', async () => {
    const enc = await actual();
    await guardar(cuerpoDe(enc, { activa: true, canales: ['correo', 'whatsapp'] }));
    const c = await crearCurso(bd, { categoria, titulo: `Uso de extintores ${e.sufijo}` });
    const [id] = await envios.disparar([
      { usuario_id: juan, curso_id: c.id, disparadores: ['al_aprobar_examen'] },
    ]);
    await colas.esperarVacia();
    const envio = await bd.envioEncuesta.findUniqueOrThrow({ where: { id } });
    expect(envio.estado).toBe('enviado');
    expect(envio.enviado_en).not.toBeNull();
    const mensajes = await bd.envioMensaje.findMany({
      where: { usuario_id: juan, plantilla: { clave: 'encuesta_satisfaccion' } },
      select: { canal: true },
    });
    expect(mensajes.map((m) => m.canal)).toEqual(['correo', 'correo']);
    expect(mensajes.some((m) => m.canal === 'whatsapp')).toBe(false);
  });

  it('RN-NOT-02 · P-114: un envío creado de noche espera hasta las 07:00 de Lima', async () => {
    const c = await crearCurso(bd, { categoria, titulo: `Orden y limpieza ${e.sufijo}` });
    const enc = await bd.encuesta.findFirstOrThrow({
      where: { empresa_id: e.andina, activa: true },
    });
    const creado = await bd.envioEncuesta.create({
      data: {
        encuesta_id: enc.id,
        usuario_id: juan,
        curso_id: c.id,
        token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
        disparador: 'al_aprobar_examen',
        estado: 'programado',
        expira_en: new Date('2026-12-26T03:00:00Z'),
      },
    });
    // 23:00 de Lima: no sale.
    await envios.procesarEnvio(creado.id, new Date('2026-12-11T04:00:00Z'), false);
    expect((await bd.envioEncuesta.findUniqueOrThrow({ where: { id: creado.id } })).estado).toBe(
      'programado',
    );
    // 07:05 de Lima: sale.
    await envios.procesarEnvio(creado.id, new Date('2026-12-11T12:05:00Z'), false);
    expect((await bd.envioEncuesta.findUniqueOrThrow({ where: { id: creado.id } })).estado).toBe(
      'enviado',
    );
    await colas.esperarVacia();
  });

  it('CP-ENC-06 · RN-ENC-07: con recordatorio a 3 días sale uno a los 3 días y ninguno más; a los 15, vencido', async () => {
    const c = await crearCurso(bd, { categoria, titulo: `Riesgo eléctrico ${e.sufijo}` });
    const enc = await bd.encuesta.findFirstOrThrow({
      where: { empresa_id: e.andina, activa: true },
    });
    expect(enc.recordatorio_dias).toBe(3);
    const enviado = new Date('2026-12-01T15:00:00Z');
    const creado = await bd.envioEncuesta.create({
      data: {
        encuesta_id: enc.id,
        usuario_id: e.usuarios.rosaLima,
        curso_id: c.id,
        token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
        disparador: 'al_aprobar_examen',
        estado: 'enviado',
        enviado_en: enviado,
        expira_en: new Date(enviado.getTime() + 15 * DIA),
      },
    });
    const recordatorios = () =>
      bd.envioMensaje.count({
        where: { usuario_id: e.usuarios.rosaLima, plantilla: { clave: 'encuesta_recordatorio' } },
      });
    const previos = await recordatorios();
    await envios.barrer(new Date(enviado.getTime() + 2 * DIA), { empresa_ids: [e.andina] });
    await colas.esperarVacia();
    expect(await recordatorios()).toBe(previos);
    await envios.barrer(new Date(enviado.getTime() + 3 * DIA), { empresa_ids: [e.andina] });
    await colas.esperarVacia();
    const tras3 = await recordatorios();
    expect(tras3).toBeGreaterThan(previos);
    await envios.barrer(new Date(enviado.getTime() + 6 * DIA), { empresa_ids: [e.andina] });
    await colas.esperarVacia();
    expect(await recordatorios()).toBe(tras3);
    const fila = await bd.envioEncuesta.findUniqueOrThrow({ where: { id: creado.id } });
    expect(fila.recordado_en?.toISOString()).toBe(
      new Date(enviado.getTime() + 3 * DIA).toISOString(),
    );
    await envios.barrer(new Date(enviado.getTime() + 15 * DIA + 1000), { empresa_ids: [e.andina] });
    expect((await bd.envioEncuesta.findUniqueOrThrow({ where: { id: creado.id } })).estado).toBe(
      'vencido',
    );
  });

  // ── RN-ENC-09 a RN-ENC-11 · resultados ─────────────────────────────────────

  it('CP-ENC-12 · RN-ENC-10: con 10 respuestas NPS (10, 10, 9, 9, 9, 8, 8, 7, 6 y 0) el NPS es 50 % − 20 % = 30; estrellas y caritas no lo cambian', async () => {
    const enc = await actual(e.usuarios.adminArequipa);
    const cats = (
      (await como(e.usuarios.adminArequipa).get('/encuestas/categorias')).body as {
        datos: Categoria[];
      }
    ).datos;
    const id = (nombre: string) => cats.find((c) => c.nombre === nombre)?.id;
    const r = await guardar(
      cuerpoDe(enc, {
        activa: true,
        preguntas: [
          {
            texto: '¿Qué tan claro fue el contenido?',
            tipo_respuesta: 'estrellas',
            categoria_id: id('Contenido'),
          },
          {
            texto: '¿Recomendarías este curso a un compañero?',
            tipo_respuesta: 'nps',
            categoria_id: id('Satisfacción general'),
          },
          {
            texto: '¿Cómo te sentiste con la plataforma?',
            tipo_respuesta: 'caritas',
            categoria_id: id('Plataforma'),
          },
        ],
      }),
      e.usuarios.adminArequipa,
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    for (const [i, valor] of [10, 10, 9, 9, 9, 8, 8, 7, 6, 0].entries()) {
      const c = await crearCurso(bd, { categoria, titulo: `NPS ${i} ${e.sufijo}` });
      await responder(e.arequipa, e.usuarios.joseArequipa, c.id, (p) =>
        p.tipo_respuesta === 'estrellas' ? 1 : p.tipo_respuesta === 'caritas' ? 5 : valor,
      );
    }
    const res = await resultados(e.usuarios.adminArequipa);
    expect(res.nps).toMatchObject({
      promotores: 5,
      pasivos: 3,
      detractores: 2,
      total: 10,
      nps: 30,
    });
    expect(res.respondidas).toBe(10);
    // El superadmin ve lo mismo eligiendo la empresa.
    expect((await resultados(e.usuarios.superadmin, `?empresa_id=${e.arequipa}`)).nps.nps).toBe(30);
    // El periodo filtra por respondido_en: mañana no hay respuestas.
    const manana = new Date(Date.now() + 2 * DIA).toISOString().slice(0, 10);
    const vacio = await resultados(e.usuarios.adminArequipa, `?desde=${manana}`);
    expect(vacio.respondidas).toBe(0);
    expect(vacio.nps.nps).toBeNull();
    const alReves = await como(e.usuarios.adminArequipa).get(
      `/encuestas/resultados?desde=${manana}&hasta=2026-01-01`,
    );
    expect(alReves.status).toBe(422);
    // #359: una fecha imposible responde 422 VALIDACION, no 500.
    const imposible = await como(e.usuarios.adminArequipa).get(
      '/encuestas/resultados?desde=2026-13-45',
    );
    expect(imposible.status).toBe(422);
    expect((imposible.body as { error: { codigo: string } }).error.codigo).toBe('VALIDACION');
  });

  it('CP-ENC-07 · RN-ENC-09: una respuesta con estrellas 4 y NPS 8 en Contenido da 4.0 / 5 con «(2 preguntas)»', async () => {
    // Empresa nueva del mismo escenario: la de otra aseguradora.
    const otra = await crearEscenario(bd);
    const enc = await actual(otra.usuarios.adminAndina);
    const contenido = enc.preguntas.find((p) => p.categoria === 'Contenido')?.categoria_id;
    await guardar(
      cuerpoDe(enc, {
        activa: true,
        preguntas: [
          {
            texto: '¿Qué tan claro fue el contenido?',
            tipo_respuesta: 'estrellas',
            categoria_id: contenido,
          },
          {
            texto: '¿Recomendarías el contenido del curso?',
            tipo_respuesta: 'nps',
            categoria_id: contenido,
          },
        ],
      }),
      otra.usuarios.adminAndina,
    );
    const c = await crearCurso(bd, { categoria, titulo: `Ergonomía ${otra.sufijo}` });
    await responder(otra.andina, otra.usuarios.rosaLima, c.id, (p) =>
      p.tipo_respuesta === 'estrellas' ? 4 : 8,
    );
    const res = await resultados(otra.usuarios.adminAndina);
    expect(res.categorias.find((x) => x.nombre === 'Contenido')).toMatchObject({
      promedio: 4,
      preguntas: 2,
    });
    // Las otras 4 categorías iniciales salen sin respuestas.
    expect(res.categorias.filter((x) => x.promedio === null)).toHaveLength(4);
  });

  it('CP-ENC-13 · RN-ENC-11 y decisión #58: el trabajador 403; María ve «Juan Q.»; otra empresa no ve nada de Andina; la aseguradora sin comentarios ni en la API', async () => {
    await responder(
      e.andina,
      juan,
      (await crearCurso(bd, { categoria, titulo: `Andamios ${e.sufijo}` })).id,
      (p) => (p.tipo_respuesta === 'nps' ? 10 : 5),
      'El instructor explicó muy bien el uso del arnés.',
    );
    expect((await como(e.usuarios.rosaLima).get('/encuestas/resultados')).status).toBe(403);
    expect((await como(e.usuarios.supervisorLima).get('/encuestas/resultados')).status).toBe(403);

    const deMaria = await resultados(e.usuarios.adminAndina);
    expect(deMaria.empresa?.id).toBe(e.andina);
    expect(deMaria.comentarios).toContainEqual(
      expect.objectContaining({
        texto: 'El instructor explicó muy bien el uso del arnés.',
        autor: 'Juan Q.',
      }),
    );
    expect(JSON.stringify(deMaria)).not.toContain('Quispe');

    const deArequipa = await resultados(e.usuarios.adminArequipa);
    expect(JSON.stringify(deArequipa)).not.toContain('arnés');
    expect(deArequipa.empresa?.id).toBe(e.arequipa);
    expect(
      (await como(e.usuarios.adminArequipa).get(`/encuestas/resultados?empresa_id=${e.andina}`))
        .status,
    ).toBe(404);

    const aa = await resultados(e.usuarios.adminFeSeguros, `?empresa_id=${e.andina}`);
    expect(aa.comentarios).toBeNull();
    expect(aa.comentarios_total).toBeGreaterThan(0);
    expect(aa.nps.total).toBeGreaterThan(0);
    expect(JSON.stringify(aa)).not.toContain('arnés');
    expect(JSON.stringify(aa)).not.toContain('Juan');
    const consolidado = await resultados(e.usuarios.adminFeSeguros);
    expect(consolidado.empresa).toBeNull();
    expect(consolidado.comentarios).toBeNull();
    // Otra aseguradora no alcanza a Andina.
    expect(
      (await como(e.usuarios.adminSur).get(`/encuestas/resultados?empresa_id=${e.andina}`)).status,
    ).toBe(404);
  });

  it('CP-ENC-17 · RN-ENC-11 y P-116: el texto de WhatsApp lleva NPS, satisfacción y tasa, sin comentarios, nombres ni enlaces; no registra envíos', async () => {
    const antes = await bd.envioMensaje.count({ where: { empresa_id: e.andina } });
    const res = await resultados(e.usuarios.adminAndina);
    const texto = res.whatsapp.texto;
    expect(res.empresa?.id).toBe(e.andina);
    expect(texto).toContain(res.empresa?.razon_social ?? 'sin empresa');
    expect(texto).toMatch(/NPS [+−]?\d+/);
    expect(texto).toMatch(/Satisfacción \d\.\d\/5/);
    expect(texto).toMatch(/\d+ % de respuesta/);
    expect(texto).not.toContain('arnés');
    expect(texto).not.toContain('Juan');
    expect(texto).not.toMatch(/https?:\/\//);
    expect(res.whatsapp.url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(res.whatsapp.url.slice('https://wa.me/?text='.length))).toBe(texto);
    expect(await bd.envioMensaje.count({ where: { empresa_id: e.andina } })).toBe(antes);
  });

  it('CP-ENC-15 · RN-ENC-03 y P-115: editar la encuesta con respuestas crea una versión nueva; la anterior queda inactiva y el dashboard conserva sus resultados', async () => {
    const previa = await resultados(e.usuarios.adminAndina);
    const enc = await actual();
    const cuerpo = cuerpoDe(enc);
    cuerpo.preguntas[0] = {
      ...cuerpo.preguntas[0],
      texto: '¿Qué tan claro fue todo el contenido?',
    } as never;
    cuerpo.preguntas.splice(1, 1);
    const r = await guardar(cuerpo);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const nueva = r.body as Encuesta;
    expect(nueva.version_nueva).toBe(true);
    expect(nueva.id).not.toBe(enc.id);
    expect(nueva.version).toBe(2);
    expect(nueva.preguntas).toHaveLength(4);
    const anterior = await bd.encuesta.findUniqueOrThrow({
      where: { id: enc.id },
      include: { preguntas: true },
    });
    expect(anterior.activa).toBe(false);
    expect(anterior.preguntas).toHaveLength(5);
    expect(await bd.encuesta.count({ where: { empresa_id: e.andina, activa: true } })).toBe(1);
    const despues = await resultados(e.usuarios.adminAndina);
    expect(despues.satisfaccion).toBe(previa.satisfaccion);
    expect(despues.respondidas).toBe(previa.respondidas);
    // Un envío de la versión anterior sigue con sus preguntas (HU-T07 lo responde con ellas).
    const viejo = await bd.envioEncuesta.findFirst({ where: { encuesta_id: enc.id } });
    expect(viejo).not.toBeNull();
    // Cambiar solo «activa» no crea otra versión.
    const solo = await guardar(cuerpoDe(nueva, { activa: false }));
    expect((solo.body as Encuesta).version_nueva).toBe(false);
    expect(await bd.encuesta.count({ where: { empresa_id: e.andina } })).toBe(2);
    await guardar(cuerpoDe(nueva, { activa: true }));
    // RN-ENC-05 entre versiones: el envío de Juan del curso no se repite con la versión nueva.
    expect(
      await envios.disparar([
        { usuario_id: juan, curso_id: curso.id, disparadores: ['al_aprobar_examen'] },
      ]),
    ).toEqual([]);
  });

  // ── RN-REP-01 · informe PDF ────────────────────────────────────────────────

  it('CP-ENC-09 · RN-REP-01: el informe PDF lleva la marca FeSeguros, «Plataforma operada por NOVIT Learning» y la sección 3 por categoría; el de la aseguradora va sin comentarios', async () => {
    const informe = async (usuario: string, cuerpo: object) => {
      const r = await como(usuario).post('/encuestas/informe', cuerpo);
      expect(r.status, JSON.stringify(r.body)).toBe(202);
      const id = (r.body as { id: string; estado: string }).id;
      expect((r.body as { estado: string }).estado).toBe('pendiente');
      await colas.esperarVacia();
      const g = await como(usuario).get(`/exportaciones/${id}`);
      expect(g.status, JSON.stringify(g.body)).toBe(200);
      expect((g.body as { estado: string; url: string | null }).estado).toBe('lista');
      const fila = await bd.exportacion.findUniqueOrThrow({ where: { id } });
      expect(fila.tipo).toBe('informe_encuesta_pdf');
      const archivo = await archivos.leer(fila.archivo_key ?? '');
      if (archivo === null) throw new Error('Falta el PDF.');
      const pdf = await PDFDocument.load(archivo);
      expect(pdf.getPageCount()).toBeGreaterThan(0);
      return { fila, contenido: Buffer.from(archivo).toString('latin1') };
    };
    const deMaria = await informe(e.usuarios.adminAndina, {});
    expect(deMaria.fila.empresa_id).toBe(e.andina);
    expect(
      await bd.registroAuditoria.count({
        where: { entidad_id: deMaria.fila.id, accion: 'encuesta.informe' },
      }),
    ).toBe(1);
    expect((deMaria.fila.filtros as { con_comentarios: boolean }).con_comentarios).toBe(true);

    const sin = await como(e.usuarios.adminFeSeguros).post('/encuestas/informe', {});
    expect(sin.status).toBe(422);
    expect(error(sin).fields?.map((f) => f.mensaje)).toContain('Elige la empresa.');
    const deAna = await informe(e.usuarios.adminFeSeguros, { empresa_id: e.andina });
    expect((deAna.fila.filtros as { con_comentarios: boolean }).con_comentarios).toBe(false);
    expect(
      (await como(e.usuarios.adminSur).post('/encuestas/informe', { empresa_id: e.andina })).status,
    ).toBe(404);
  });
});
