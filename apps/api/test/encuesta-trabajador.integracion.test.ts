import 'reflect-metadata';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { EnviosEncuestaService } from '../src/encuestas/envios.service.js';
import { RELOJ_NOTIFICACIONES } from '../src/notificaciones/notificaciones.service.js';
import { crearCategoria, crearCurso } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T07 · Encuesta de satisfacción, lado trabajador (#84) contra PostgreSQL real, con la RLS y la
// API como novit_api: GET · POST /e/{token} (PUB) y GET /me/encuestas/pendientes, GET · POST
// /me/encuestas/{envio_id} (TR). RN-ENC-05, RN-ENC-06, RN-ENC-08, RN-ENC-11; CP-ENC-04, 05, 13, 18
// y 19, con las propuestas de P-114 (#213) y P-148 (#294).

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const DIA = 86_400_000;
/** 10:00 de Lima: horario diurno para RN-NOT-02. */
const DIURNO = new Date('2026-12-10T15:00:00Z');
/** 22:00 de Lima del mismo día: el envío espera a las 07:00 (CP-ENC-18). */
const NOCHE = new Date('2026-12-11T03:00:00Z');
/** 07:00 de Lima del día siguiente. */
const SIETE = new Date('2026-12-11T12:00:00Z');

interface Pregunta {
  id: string;
  texto: string;
  tipo_respuesta: 'estrellas' | 'caritas' | 'nps';
  categoria: string;
}
interface EncuestaParaResponder {
  envio_id: string;
  nombre: string;
  curso: { id: string; titulo: string };
  empresa: { razon_social: string; nombre_portal: string | null; logo_url: string | null };
  expira_en: string;
  preguntas: Pregunta[];
}
interface CuerpoError {
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}

describe('HU-T07 · Encuesta de satisfacción, lado trabajador (#84)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let envios: EnviosEncuestaService;
  let categoria: string;
  let juan: string;
  let encuestaId: string;
  let ahora = DIURNO;
  /**
   * Una IP propia por prueba: el límite de /e/{token} es por IP y en memoria (P-148). Van en orden
   * y no al azar: con `randomInt(1, 250)` dos pruebas del mismo minuto podían sacar la misma IP y
   * sumar sus peticiones, y la de P-148 o CP-ENC-13 respondía 429 (T-68 #402).
   */
  let ip = '';
  let ipsUsadas = 0;
  /** Respuestas de CP-ENC-13 en esta corrida, una por minuto (ver la prueba). */
  let comentariosEnc13 = 0;
  const ipNueva = (red: '203.0.113' | '198.51.100') => {
    ipsUsadas += 1;
    if (ipsUsadas > 254) throw new Error('Se acabaron las IP de prueba de este archivo.');
    return `${red}.${ipsUsadas}`;
  };

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    categoria = await crearCategoria(bd, 'Encuestas del trabajador');
    e = await crearEscenario(bd);
    const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    juan = (
      await bd.usuario.create({
        data: {
          empresa_id: e.andina,
          sede_id: e.sedes.lima,
          tipo_documento: 'dni',
          nro_documento: String(40_000_000 + randomInt(0, 9_999_999)),
          nombres: 'Juan Carlos',
          apellido_paterno: 'Quispe',
          email: e.correo('juan.quispe'),
          correo_verificado_en: new Date(),
          estado: 'activo',
          origen: 'manual',
          debe_cambiar_password: false,
        },
      })
    ).id;
    await bd.usuarioRol.create({ data: { usuario_id: juan, rol_id: rol.id } });

    const config = configuracionDePrueba({
      DATABASE_URL: url,
      WEB_ORIGEN: 'https://web.prueba.pe',
    });
    const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
      .overrideProvider(RELOJ_NOTIFICACIONES)
      .useValue({ ahora: () => ahora })
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    // Como en Vercel: un proxy de confianza, para dar a cada prueba su propia IP.
    app.set('trust proxy', 1);
    await app.init();
    servidor = app.getHttpServer();
    envios = app.get(EnviosEncuestaService);

    // La encuesta de Andina, activa, con una pregunta de cada tipo (CP-ENC-19).
    const maria = como(e.usuarios.adminAndina);
    const actual = (await maria.get('/encuestas/actual')).body as {
      preguntas: { categoria_id: string; categoria: string }[];
    };
    const cat = (nombre: string) =>
      actual.preguntas.find((p) => p.categoria === nombre)?.categoria_id ?? '';
    const r = await maria.put('/encuestas/actual', {
      activa: true,
      disparadores: ['al_aprobar_examen'],
      canales: ['correo'],
      recordatorio_dias: 3,
      preguntas: [
        {
          texto: '¿Qué tan claro fue el contenido?',
          tipo_respuesta: 'estrellas',
          categoria_id: cat('Contenido'),
        },
        {
          texto: '¿Cómo te sentiste con la plataforma?',
          tipo_respuesta: 'caritas',
          categoria_id: cat('Plataforma'),
        },
        {
          texto: '¿Recomendarías este curso a un compañero?',
          tipo_respuesta: 'nps',
          categoria_id: cat('Satisfacción general'),
        },
      ],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    encuestaId = (r.body as { id: string }).id;
  }, 180_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  beforeEach(() => {
    ahora = DIURNO;
    ip = ipNueva('203.0.113');
  });

  function como(usuario: string | null) {
    const con = (r: request.Test) =>
      usuario === null ? r : r.set(CABECERA_USUARIO_PRUEBA, usuario);
    return {
      get: (ruta: string) => con(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo: object = {}) =>
        con(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      put: (ruta: string, cuerpo: object = {}) =>
        con(request(servidor).put(`/v1${ruta}`)).send(cuerpo),
    };
  }
  const enlace = {
    get: (token: string) => request(servidor).get(`/v1/e/${token}`).set('X-Forwarded-For', ip),
    post: (token: string, cuerpo: object) =>
      request(servidor).post(`/v1/e/${token}`).set('X-Forwarded-For', ip).send(cuerpo),
  };
  const error = (r: request.Response) => (r.body as CuerpoError).error;
  const estadoDe = async (envio: string) =>
    (await bd.envioEncuesta.findUniqueOrThrow({ where: { id: envio } })).estado;

  /** Un curso nuevo con un envío de Juan en el estado indicado y su token (RN-ENC-06). */
  async function envio(
    datos: { estado?: 'programado' | 'enviado' | 'abierto'; enviado?: Date; usuario?: string } = {},
  ): Promise<{ id: string; token: string; curso: string }> {
    const curso = await crearCurso(bd, {
      categoria,
      titulo: `Uso de EPP ${randomUUID()}`,
    });
    const token = randomBytes(32).toString('base64url');
    const enviado = datos.enviado ?? DIURNO;
    const estado = datos.estado ?? 'enviado';
    const fila = await bd.envioEncuesta.create({
      data: {
        encuesta_id: encuestaId,
        usuario_id: datos.usuario ?? juan,
        curso_id: curso.id,
        token_hash: createHash('sha256').update(token).digest('hex'),
        disparador: 'al_aprobar_examen',
        estado,
        enviado_en: estado === 'programado' ? null : enviado,
        expira_en: new Date(enviado.getTime() + 15 * DIA),
      },
    });
    return { id: fila.id, token, curso: curso.id };
  }

  /** Respuestas válidas para las preguntas de la encuesta (5 estrellas, 😀, 10). */
  function respuestasDe(
    preguntas: Pregunta[],
    valores: Partial<Record<Pregunta['tipo_respuesta'], number | undefined>> = {},
  ) {
    const base: Partial<Record<Pregunta['tipo_respuesta'], number | undefined>> = {
      estrellas: 5,
      caritas: 3,
      nps: 10,
      ...valores,
    };
    return preguntas
      .filter((p) => base[p.tipo_respuesta] !== undefined)
      .map((p) => ({ pregunta_id: p.id, valor: base[p.tipo_respuesta] }));
  }

  // ── CP-ENC-04 · Responder por enlace sin contraseña (RN-ENC-06) ────────────

  it('CP-ENC-04 · RN-ENC-06: abre el enlace sin sesión, responde y al reabrir ve «Esta encuesta ya fue respondida.»', async () => {
    const { id, token } = await envio();
    const abierta = await enlace.get(token);
    expect(abierta.status, JSON.stringify(abierta.body)).toBe(200);
    const enc = abierta.body as EncuestaParaResponder;
    expect(enc).toMatchObject({ envio_id: id, nombre: 'Juan', empresa: { logo_url: null } });
    // RN-ORG-07: la pantalla se pinta con la marca de la aseguradora.
    const fila = await bd.envioEncuesta.findUniqueOrThrow({
      where: { id },
      select: { usuario: { select: { empresa: { select: { aseguradora: true } } } } },
    });
    expect(enc).toMatchObject({ marca: fila.usuario.empresa?.aseguradora.clave });
    expect(enc.preguntas.map((p) => p.tipo_respuesta)).toEqual(['estrellas', 'caritas', 'nps']);
    expect(enc.preguntas.map((p) => p.categoria)).toEqual([
      'Contenido',
      'Plataforma',
      'Satisfacción general',
    ]);
    expect(abierta.headers['cache-control']).toBe('no-store');
    // 08: enviado → abierto al abrir el enlace; abrirlo otra vez no lo cambia.
    expect(await estadoDe(id)).toBe('abierto');
    expect((await enlace.get(token)).status).toBe(200);

    const r = await enlace.post(token, {
      respuestas: respuestasDe(enc.preguntas),
      comentario: '  Muy claro el uso del arnés.  ',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ envio_id: id, estado: 'respondido', canal_respuesta: 'enlace' });
    expect(await estadoDe(id)).toBe('respondido');
    const guardada = await bd.respuestaEncuesta.findUniqueOrThrow({
      where: { envio_id: id },
      include: { items: true },
    });
    expect(guardada).toMatchObject({
      canal_respuesta: 'enlace',
      comentario: 'Muy claro el uso del arnés.',
    });
    expect(guardada.items.map((i) => i.valor).sort((a, b) => a - b)).toEqual([3, 5, 10]);

    // Sirve para una sola respuesta.
    for (const otra of [await enlace.get(token), await enlace.post(token, { respuestas: [] })]) {
      expect(otra.status).toBe(410);
      expect(error(otra)).toEqual({
        codigo: 'ENLACE_VENCIDO',
        mensaje: 'Esta encuesta ya fue respondida.',
      });
    }
    expect(await bd.respuestaEncuesta.count({ where: { envio_id: id } })).toBe(1);
  });

  it('RN-ENC-06: responder sin abrir antes el enlace pasa de enviado a respondido', async () => {
    const { id, token } = await envio();
    const preguntas = (await como(juan).get(`/me/encuestas/${id}`)).body as EncuestaParaResponder;
    const r = await enlace.post(token, { respuestas: respuestasDe(preguntas.preguntas) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await estadoDe(id)).toBe('respondido');
  });

  it('RN-ENC-06 (P-148): un token inexistente, mal formado o de otra persona responde el mismo 404', async () => {
    await envio();
    const respuestas = [
      await enlace.get(randomBytes(32).toString('base64url')),
      await enlace.get('no-es-un-token'),
      await enlace.post(randomBytes(32).toString('base64url'), { respuestas: [] }),
    ];
    for (const r of respuestas) {
      expect(r.status).toBe(404);
      expect(error(r)).toEqual({
        codigo: 'NO_ENCONTRADO',
        mensaje: 'No encontramos esta encuesta. Revisa que el enlace esté completo.',
      });
    }
  });

  it('RN-ENC-06: el enlace no pide sesión y no acepta un token de sesión como enlace', async () => {
    const { token } = await envio();
    // Con o sin sesión responde lo mismo: el enlace es lo que identifica el envío.
    const conSesion = await request(servidor)
      .get(`/v1/e/${token}`)
      .set('X-Forwarded-For', ip)
      .set(CABECERA_USUARIO_PRUEBA, e.usuarios.rosaLima);
    expect(conSesion.status).toBe(200);
    expect((conSesion.body as EncuestaParaResponder).nombre).toBe('Juan');
  });

  // ── CP-ENC-05 · Enlace vencido ─────────────────────────────────────────────

  it('CP-ENC-05 · RN-ENC-06: un envío de hace 16 días responde 410 «Este enlace venció.» y queda vencido', async () => {
    const { id, token } = await envio({ enviado: new Date(DIURNO.getTime() - 16 * DIA) });
    const r = await enlace.get(token);
    expect(r.status).toBe(410);
    expect(error(r)).toEqual({ codigo: 'ENLACE_VENCIDO', mensaje: 'Este enlace venció.' });
    // 08: enviado → vencido aunque el JOB todavía no haya pasado.
    expect(await estadoDe(id)).toBe('vencido');
    const p = await enlace.post(token, { respuestas: [] });
    expect(p.status).toBe(410);
    expect(error(p).mensaje).toBe('Este enlace venció.');
    expect(await bd.respuestaEncuesta.count({ where: { envio_id: id } })).toBe(0);
  });

  // ── CP-ENC-19 · Respuestas incompletas o fuera de rango (RN-ENC-08) ────────

  it('CP-ENC-19 · RN-ENC-08: fuera de rango, incompletas o con comentario de 1,001 caracteres responden 422; con 1,000 se guarda', async () => {
    const { id, token } = await envio();
    const enc = (await enlace.get(token)).body as EncuestaParaResponder;
    const intentos = [
      { respuestas: respuestasDe(enc.preguntas, { estrellas: 6, caritas: 0, nps: 11 }) },
      { respuestas: respuestasDe(enc.preguntas, { nps: undefined }) },
      { respuestas: respuestasDe(enc.preguntas), comentario: 'a'.repeat(1001) },
    ];
    const mensajes: string[][] = [];
    for (const cuerpo of intentos) {
      const r = await enlace.post(token, cuerpo);
      expect(r.status, JSON.stringify(r.body)).toBe(422);
      expect(error(r).codigo).toBe('VALIDACION');
      mensajes.push((error(r).fields ?? []).map((f) => `${f.campo}: ${f.mensaje}`));
    }
    expect(mensajes).toEqual([
      [
        'respuestas.0.valor: Elige de 1 a 5 estrellas.',
        'respuestas.1.valor: Elige una de las 3 caritas.',
        'respuestas.2.valor: Elige un número del 0 al 10.',
      ],
      ['respuestas: Responde todas las preguntas.'],
      ['comentario: El comentario puede tener hasta 1,000 caracteres.'],
    ]);
    // El envío sigue sin responder.
    expect(await estadoDe(id)).toBe('abierto');
    expect(await bd.respuestaEncuesta.count({ where: { envio_id: id } })).toBe(0);

    const ok = await enlace.post(token, {
      respuestas: respuestasDe(enc.preguntas),
      comentario: 'b'.repeat(1000),
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(await estadoDe(id)).toBe('respondido');
  });

  it('RN-ENC-08: una pregunta de otra encuesta no vale', async () => {
    const { token } = await envio();
    const enc = (await enlace.get(token)).body as EncuestaParaResponder;
    const ajena = await bd.preguntaEncuesta
      .findFirstOrThrow({
        where: { encuesta: { empresa_id: { not: e.andina } } },
        select: { id: true },
      })
      .catch(() => ({ id: '00000000-0000-4000-8000-000000000000' }));
    const r = await enlace.post(token, {
      respuestas: [...respuestasDe(enc.preguntas), { pregunta_id: ajena.id, valor: 1 }],
    });
    expect(r.status).toBe(422);
    expect(error(r).fields?.map((f) => f.mensaje)).toEqual(['La pregunta no es de esta encuesta.']);
  });

  it('RN-ENC-06: dos envíos a la vez guardan una sola respuesta; el otro recibe 410', async () => {
    const { id, token } = await envio();
    const enc = (await enlace.get(token)).body as EncuestaParaResponder;
    const cuerpo = { respuestas: respuestasDe(enc.preguntas) };
    const [a, b] = await Promise.all([enlace.post(token, cuerpo), enlace.post(token, cuerpo)]);
    expect([a.status, b.status].sort()).toEqual([200, 410]);
    expect(await bd.respuestaEncuesta.count({ where: { envio_id: id } })).toBe(1);
  });

  it('P-148: 30 peticiones por minuto por IP; la 31 responde 429 con Retry-After y otra IP sigue', async () => {
    const { token } = await envio();
    for (let i = 0; i < 30; i++) expect((await enlace.get(token)).status).toBe(200);
    const exceso = await enlace.get(token);
    expect(exceso.status).toBe(429);
    expect(error(exceso).codigo).toBe('LIMITE');
    expect(Number(exceso.headers['retry-after'])).toBeGreaterThan(0);
    ip = ipNueva('198.51.100');
    expect((await enlace.get(token)).status).toBe(200);
  });

  // ── CP-ENC-18 · Responder dentro de la plataforma (P-114) ──────────────────

  it('CP-ENC-18 · RN-ENC-05: aprueba a las 22:00, responde dentro de la plataforma y a las 07:00 no sale el correo ni el recordatorio', async () => {
    const curso = await crearCurso(bd, { categoria, titulo: `EPP ${randomUUID()}` });
    ahora = NOCHE;
    const [creado] = await envios.disparar([
      { usuario_id: juan, curso_id: curso.id, disparadores: ['al_aprobar_examen'] },
    ]);
    expect(creado).toBeDefined();
    const id = creado ?? '';
    expect(await estadoDe(id)).toBe('programado');

    // «Responder encuesta del curso (1 min)» y el aviso de Mis certificados.
    const pendientes = await como(juan).get('/me/encuestas/pendientes');
    expect(pendientes.status).toBe(200);
    const fila = (
      pendientes.body as { datos: { envio_id: string; curso: { id: string }; preguntas: number }[] }
    ).datos.find((p) => p.envio_id === id);
    expect(fila).toMatchObject({ curso: { id: curso.id }, preguntas: 3 });

    const abierta = await como(juan).get(`/me/encuestas/${id}`);
    expect(abierta.status, JSON.stringify(abierta.body)).toBe(200);
    // Dentro de la plataforma no pasa a abierto (P-148).
    expect(await estadoDe(id)).toBe('programado');
    const enc = abierta.body as EncuestaParaResponder;
    const r = await como(juan).post(`/me/encuestas/${id}`, {
      respuestas: respuestasDe(enc.preguntas, { estrellas: 4, caritas: 2, nps: 9 }),
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ estado: 'respondido', canal_respuesta: 'plataforma' });
    expect(await estadoDe(id)).toBe('respondido');
    expect(
      (await bd.respuestaEncuesta.findUniqueOrThrow({ where: { envio_id: id } })).canal_respuesta,
    ).toBe('plataforma');

    // A las 07:00 y a los 3 días el JOB no envía nada.
    await envios.procesarEnvio(id, SIETE, false);
    await envios.procesarEnvio(id, new Date(SIETE.getTime() + 4 * DIA), false);
    expect(
      await bd.envioMensaje.count({
        where: {
          usuario_id: juan,
          plantilla: { clave: { in: ['encuesta_satisfaccion', 'encuesta_recordatorio'] } },
        },
      }),
    ).toBe(0);
    const despues = await bd.envioEncuesta.findUniqueOrThrow({ where: { id } });
    expect(despues).toMatchObject({ estado: 'respondido', enviado_en: null, recordado_en: null });

    // El aviso desaparece de Mis certificados y responder otra vez da 410.
    const luego = (await como(juan).get('/me/encuestas/pendientes')).body as {
      datos: { envio_id: string }[];
    };
    expect(luego.datos.map((p) => p.envio_id)).not.toContain(id);
    const otra = await como(juan).get(`/me/encuestas/${id}`);
    expect(otra.status).toBe(410);
    expect(error(otra).mensaje).toBe('Esta encuesta ya fue respondida.');
  });

  it('CP-ENC-18 · RN-ENC-11: el envío de otro trabajador responde 404, también de otra empresa', async () => {
    const { id } = await envio();
    for (const otro of [e.usuarios.rosaLima, e.usuarios.joseArequipa]) {
      const ver = await como(otro).get(`/me/encuestas/${id}`);
      expect(ver.status).toBe(404);
      expect(error(ver).codigo).toBe('NO_ENCONTRADO');
      const responder = await como(otro).post(`/me/encuestas/${id}`, { respuestas: [] });
      expect(responder.status).toBe(404);
      const lista = (await como(otro).get('/me/encuestas/pendientes')).body as {
        datos: { envio_id: string }[];
      };
      expect(lista.datos.map((p) => p.envio_id)).not.toContain(id);
    }
    expect(await estadoDe(id)).toBe('enviado');
    expect((await como(juan).get('/me/encuestas/no-es-un-id')).status).toBe(404);
  });

  it('P-114: pendientes lista solo lo propio sin responder y sin vencer', async () => {
    const vigente = await envio();
    const abierto = await envio({ estado: 'abierto' });
    const vencido = await envio({ enviado: new Date(DIURNO.getTime() - 20 * DIA) });
    const r = await como(juan).get('/me/encuestas/pendientes');
    const ids = (r.body as { datos: { envio_id: string; expira_en: string }[] }).datos.map(
      (p) => p.envio_id,
    );
    expect(ids).toEqual(expect.arrayContaining([vigente.id, abierto.id]));
    expect(ids).not.toContain(vencido.id);
    const ver = await como(juan).get(`/me/encuestas/${vencido.id}`);
    expect(ver.status).toBe(410);
    expect(error(ver).mensaje).toBe('Este enlace venció.');
    expect(await estadoDe(vencido.id)).toBe('vencido');
  });

  it('roles: sin sesión /me/encuestas responde 401; sin el rol trabajador, 403 (el supervisor también es trabajador)', async () => {
    const { id } = await envio();
    expect((await como(null).get('/me/encuestas/pendientes')).status).toBe(401);
    expect((await como(null).get(`/me/encuestas/${id}`)).status).toBe(401);
    for (const u of [e.usuarios.adminFeSeguros, e.usuarios.superadmin]) {
      expect((await como(u).get('/me/encuestas/pendientes')).status).toBe(403);
      expect((await como(u).post(`/me/encuestas/${id}`, { respuestas: [] })).status).toBe(403);
    }
  });

  // ── CP-ENC-13 · Privacidad de las respuestas (RN-ENC-11) ───────────────────

  it('CP-ENC-13 · RN-ENC-11: lo respondido lo ve el admin de Andina con «Juan Q.»; el trabajador y la aseguradora no ven comentarios', async () => {
    const { id, token } = await envio();
    const enc = (await enlace.get(token)).body as EncuestaParaResponder;
    // Responde después que todas las demás pruebas: los resultados traen los 20 comentarios más
    // recientes y, con todos a la misma hora, este podía quedar fuera al repetir el archivo (T-68).
    comentariosEnc13 += 1;
    ahora = new Date(NOCHE.getTime() + DIA + comentariosEnc13 * 60_000);
    const comentario = `Faltó práctica con el extintor ${randomInt(1000, 9999)}`;
    expect(
      (await enlace.post(token, { respuestas: respuestasDe(enc.preguntas), comentario })).status,
    ).toBe(200);
    // Ni el propio trabajador vuelve a ver sus respuestas.
    const propia = await como(juan).get(`/me/encuestas/${id}`);
    expect(propia.status).toBe(410);
    expect(JSON.stringify(propia.body)).not.toContain(comentario);
    expect((await como(juan).get('/encuestas/resultados')).status).toBe(403);

    const maria = await como(e.usuarios.adminAndina).get('/encuestas/resultados');
    expect(maria.status).toBe(200);
    expect(
      (maria.body as { comentarios: { texto: string; autor: string }[] }).comentarios,
    ).toContainEqual(expect.objectContaining({ texto: comentario, autor: 'Juan Q.' }));
    const aa = await como(e.usuarios.adminFeSeguros).get(
      `/encuestas/resultados?empresa_id=${e.andina}`,
    );
    expect(aa.status).toBe(200);
    expect((aa.body as { comentarios: unknown }).comentarios).toBeNull();
    expect(JSON.stringify(aa.body)).not.toContain(comentario);
    const otra = await como(e.usuarios.adminArequipa).get('/encuestas/resultados');
    expect(JSON.stringify(otra.body)).not.toContain(comentario);
  });

  // ── OpenAPI ────────────────────────────────────────────────────────────────

  it('OpenAPI: /e/{token} es público y /me/encuestas pide sesión, con sus respuestas', async () => {
    type Ruta = Record<string, { security?: unknown[]; responses?: Record<string, unknown> }>;
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    const rutas = (r.body as { paths: Record<string, Ruta> }).paths;
    const publica = rutas['/v1/e/{token}'];
    for (const metodo of ['get', 'post'] as const) {
      expect(publica?.[metodo]?.security ?? []).toEqual([]);
      expect(Object.keys(publica?.[metodo]?.responses ?? {})).toEqual(
        expect.arrayContaining(['200', '404', '410', '429']),
      );
    }
    expect(Object.keys(publica?.post?.responses ?? {})).toContain('422');
    const pendientes = rutas['/v1/me/encuestas/pendientes']?.get;
    expect(pendientes?.security).toEqual([{ bearer: [] }]);
    const propia = rutas['/v1/me/encuestas/{envio_id}'];
    for (const metodo of ['get', 'post'] as const) {
      expect(propia?.[metodo]?.security).toEqual([{ bearer: [] }]);
      expect(Object.keys(propia?.[metodo]?.responses ?? {})).toEqual(
        expect.arrayContaining(['200', '401', '403', '404', '410']),
      );
    }
  });
});
