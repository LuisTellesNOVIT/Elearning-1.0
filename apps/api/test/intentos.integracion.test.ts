import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { leerSorteo, MENSAJES_INTENTO, type PreguntaSorteada } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { IntentosService } from '../src/evaluacion/intentos.service.js';
import { crearPregunta, preguntasNumeradas, type PreguntaDePrueba } from './banco-datos.js';
import { crearCategoria, crearCurso } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T06 (#66) contra PostgreSQL real, con la RLS (#52) y la API conectada como novit_api (#142).
// RN-PRO-05, RN-EVA-02 a RN-EVA-10, RN-BAN-06, RN-SEG-12 y los estados de 08 (intento y
// matrícula). Casos CP-PRO-03, CP-EVA-01 a 08, 10 a 18 y CP-BAN-13 (CP-EVA-17 y 18: P-188, #496). La calificación de CP-EVA-13
// cierra el caso que quedó pendiente en HU-A05 (#69).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const HORA = 3_600_000;

interface Intento {
  id: string;
  nro: number;
  estado: string;
  total: number;
  respondidas: number;
  vence_en: string;
  preguntas: {
    pregunta_id: string;
    numero: number;
    tipo: string;
    enunciado: string;
    alternativas: { id: string; texto: string; es_correcta?: boolean }[];
    marcadas: string[];
    correcta?: boolean;
    retroalimentacion?: string | null;
  }[];
  resultado: {
    nota: number;
    aprobado: boolean;
    correctas: number;
    total: number;
    nota_minima: number;
    mostrar_respuestas: boolean;
  } | null;
  matricula: {
    estado: string;
    nota_final: number | null;
    intentos_usados: number;
    intentos_restantes: number;
    puede_rendir_desde: string | null;
  };
}

interface CuerpoError {
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}

describe('HU-T06 · Evaluación final (rendir) (#66)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let rolTrabajador: string;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Seguridad');
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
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

  const como = (usuarioId: string) => {
    const s = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => s(request(servidor).get(`/v1${ruta}`)),
      put: (ruta: string, cuerpo?: object) => s(request(servidor).put(`/v1${ruta}`)).send(cuerpo),
      post: (ruta: string, cuerpo?: object) => s(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo?: object) =>
        s(request(servidor).patch(`/v1${ruta}`)).send(cuerpo),
      delete: (ruta: string) => s(request(servidor).delete(`/v1${ruta}`)),
    };
  };
  const admin = () => como(e.usuarios.adminAndina);
  const error = (r: request.Response) => (r.body as CuerpoError).error;

  async function trabajador(empresa = e.andina, sede: string = e.sedes.lima): Promise<string> {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        sede_id: sede,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres: 'Juan',
        apellido_paterno: 'Pérez',
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    return u.id;
  }

  interface Preparado {
    curso: string;
    banco: string;
    evaluacion: string;
    matricula: string;
    usuario: string;
    preguntas: string[];
  }

  /**
   * Curso propio de Andina con banco y evaluación, y un trabajador con la matrícula en el estado
   * pedido (completado = avance 100 %, RN-PRO-05).
   */
  async function preparar(
    o: {
      preguntas?: PreguntaDePrueba[];
      sorteo?: number;
      tiempo?: number | null;
      mostrar?: boolean;
      estado?: 'en_curso' | 'completado';
      avance?: number;
      nota_minima?: number;
      empresa?: string;
      sede?: string;
    } = {},
  ): Promise<Preparado> {
    const empresa = o.empresa ?? e.andina;
    const c = await crearCurso(bd, {
      categoria,
      titulo: `Uso correcto de EPP ${randomInt(100_000, 999_999)}`,
      empresa,
      modulos: [2],
    });
    const banco = await bd.bancoPreguntas.create({
      data: { empresa_id: empresa, curso_id: c.id, nombre: 'Uso correcto de EPP' },
    });
    const preguntas: string[] = [];
    for (const p of o.preguntas ?? preguntasNumeradas(32, 'Pregunta de EPP')) {
      preguntas.push(await crearPregunta(bd, banco.id, p));
    }
    const evaluacion = await bd.evaluacion.create({
      data: {
        curso_id: c.id,
        banco_id: banco.id,
        cantidad_sorteo: o.sorteo ?? 10,
        nota_minima: 14,
        tiempo_limite_min: o.tiempo ?? null,
        mostrar_respuestas: o.mostrar ?? true,
      },
    });
    const usuario = await trabajador(
      empresa,
      o.sede ?? (empresa === e.andina ? e.sedes.lima : e.sedes.cayma),
    );
    const matricula = await bd.matricula.create({
      data: {
        empresa_id: empresa,
        usuario_id: usuario,
        curso_id: c.id,
        origen: 'admin',
        estado: o.estado ?? 'completado',
        avance_pct: o.avance ?? 100,
        nota_minima: o.nota_minima ?? 14,
        version_curso: 1,
      },
    });
    return {
      curso: c.id,
      banco: banco.id,
      evaluacion: evaluacion.id,
      matricula: matricula.id,
      usuario,
      preguntas,
    };
  }

  const sorteoGuardado = async (intento: string): Promise<PreguntaSorteada[]> => {
    const fila = await bd.intento.findUniqueOrThrow({ where: { id: intento } });
    const sorteo = leerSorteo(fila.preguntas_sorteadas);
    if (sorteo === null) throw new Error('El intento no guardó la copia de lo sorteado.');
    return sorteo;
  };

  /** Respuestas con `n` correctas y el resto incorrectas (o sin responder si `blanco`). */
  async function responder(
    usuario: string,
    intento: string,
    correctas: number,
    opciones: { hasta?: number; blanco?: boolean } = {},
  ): Promise<request.Response> {
    const sorteo = await sorteoGuardado(intento);
    const hasta = opciones.hasta ?? sorteo.length;
    const respuestas = sorteo.slice(0, hasta).flatMap((p, k) => {
      const buenas = p.alternativas.filter((a) => a.es_correcta).map((a) => a.id);
      if (k < correctas) return [{ pregunta_id: p.pregunta_id, alternativas: buenas }];
      if (opciones.blanco === true) return [];
      const mala = p.alternativas.find((a) => !a.es_correcta);
      return [{ pregunta_id: p.pregunta_id, alternativas: mala ? [mala.id] : [] }];
    });
    return como(usuario).put(`/intentos/${intento}/respuestas`, { respuestas });
  }

  async function rendir(p: Preparado, correctas: number): Promise<Intento> {
    const r = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const id = (r.body as Intento).id;
    expect((await responder(p.usuario, id, correctas)).status).toBe(200);
    const enviado = await como(p.usuario).post(`/intentos/${id}/enviar`);
    expect(enviado.status, JSON.stringify(enviado.body)).toBe(200);
    return enviado.body as Intento;
  }

  /** Corre el reloj hacia atrás: el intento se envió (o inició) hace `horas`. */
  async function retroceder(intento: string, horas: number): Promise<void> {
    const fila = await bd.intento.findUniqueOrThrow({ where: { id: intento } });
    const desfase = horas * HORA;
    await bd.intento.update({
      where: { id: intento },
      data: {
        iniciado_en: new Date(fila.iniciado_en.getTime() - desfase),
        enviado_en: fila.enviado_en === null ? null : new Date(fila.enviado_en.getTime() - desfase),
        creado_en: new Date(fila.creado_en.getTime() - desfase),
      },
    });
  }

  async function retrocederTodos(matricula: string, horas: number): Promise<void> {
    for (const i of await bd.intento.findMany({ where: { matricula_id: matricula } })) {
      await retroceder(i.id, horas);
    }
  }

  // ── RN-PRO-05 ─────────────────────────────────────────────────────────────

  it('CP-PRO-03 · RN-PRO-05: con avance 80 % la evaluación responde 409 con su mensaje', async () => {
    const p = await preparar({ estado: 'en_curso', avance: 80 });
    const r = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(r.status).toBe(409);
    expect(error(r)).toEqual({
      codigo: 'CONFLICTO',
      mensaje: 'Completa todas las lecciones para rendir la evaluación.',
    });
    const estado = await como(p.usuario).get(`/matriculas/${p.matricula}/evaluacion`);
    expect(estado.status).toBe(200);
    expect(estado.body).toMatchObject({
      habilitada: false,
      motivo: { regla: 'RN-PRO-05', mensaje: MENSAJES_INTENTO.sinAvance },
      intento_en_curso: null,
    });
    expect(await bd.intento.count({ where: { matricula_id: p.matricula } })).toBe(0);
  });

  // ── RN-EVA-02, RN-BAN-06 ──────────────────────────────────────────────────

  it('CP-EVA-01 · RN-EVA-02: cada intento sortea 10 de 32 y el conjunto u orden difiere', async () => {
    const p = await preparar();
    const uno = await rendir(p, 3);
    expect(uno.total).toBe(10);
    await retrocederTodos(p.matricula, 25);
    const dos = await rendir(p, 3);
    expect(dos.total).toBe(10);
    expect(dos.nro).toBe(2);
    const ids = (i: Intento) => i.preguntas.map((q) => q.pregunta_id);
    expect(new Set(ids(uno)).size).toBe(10);
    expect(ids(uno)).not.toEqual(ids(dos));
    // Las preguntas sorteadas son del banco del curso.
    for (const id of [...ids(uno), ...ids(dos)]) expect(p.preguntas).toContain(id);
  });

  const idsDe = (i: Intento) => i.preguntas.map((q) => q.pregunta_id);

  it('CP-EVA-17 · RN-EVA-02 (P-188): banco de 60 y sorteo de 20, los 3 intentos no repiten', async () => {
    const p = await preparar({ preguntas: preguntasNumeradas(60, 'Pregunta de EPP'), sorteo: 20 });
    const intentos: Intento[] = [];
    for (let k = 0; k < 3; k += 1) {
      if (k > 0) await retrocederTodos(p.matricula, 25);
      intentos.push(await rendir(p, 3));
    }
    expect(intentos.map((i) => [i.nro, i.total])).toEqual([
      [1, 20],
      [2, 20],
      [3, 20],
    ]);
    const vistas = intentos.flatMap(idsDe);
    expect(new Set(vistas).size).toBe(60);
    expect([...vistas].sort()).toEqual([...p.preguntas].sort());
  });

  it('CP-EVA-17 · RN-EVA-02 (P-188): las preguntas de un intento anulado tampoco se repiten', async () => {
    const p = await preparar({ preguntas: preguntasNumeradas(60, 'Pregunta de EPP'), sorteo: 20 });
    const uno = await rendir(p, 3);
    await retrocederTodos(p.matricula, 25);
    const abierto = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(abierto.status).toBe(201);
    const anulado = abierto.body as Intento;
    expect(
      (await admin().post(`/intentos/${anulado.id}/anular`, { motivo: 'Falla de red en la obra' }))
        .status,
    ).toBe(200);
    const nuevo = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(nuevo.status, JSON.stringify(nuevo.body)).toBe(201);
    const tres = nuevo.body as Intento;
    expect(tres.nro).toBe(2);
    const antes = new Set([...idsDe(uno), ...idsDe(anulado)]);
    expect(antes.size).toBe(40);
    expect(idsDe(tres).filter((id) => antes.has(id))).toEqual([]);
  });

  it('CP-EVA-18 · RN-EVA-02 (P-188): banco de 25 y sorteo de 20, el intento 2 trae las 5 no vistas y 15 vistas', async () => {
    const p = await preparar({ preguntas: preguntasNumeradas(25, 'Pregunta de EPP'), sorteo: 20 });
    const uno = await rendir(p, 3);
    const noVistas = p.preguntas.filter((id) => !idsDe(uno).includes(id));
    expect(noVistas).toHaveLength(5);
    await retrocederTodos(p.matricula, 25);
    const dos = await rendir(p, 3);
    expect(dos.total).toBe(20);
    expect(new Set(idsDe(dos)).size).toBe(20);
    expect(
      idsDe(dos)
        .filter((id) => noVistas.includes(id))
        .sort(),
    ).toEqual([...noVistas].sort());
    expect(idsDe(dos).filter((id) => idsDe(uno).includes(id))).toHaveLength(15);
    // El intento 3 empieza por las 5 que solo salieron en el intento 1 (vistas hace más tiempo).
    const soloEnUno = idsDe(uno).filter((id) => !idsDe(dos).includes(id));
    expect(soloEnUno).toHaveLength(5);
    await retrocederTodos(p.matricula, 25);
    const tres = await rendir(p, 3);
    for (const id of soloEnUno) expect(idsDe(tres)).toContain(id);
  });

  it('RN-EVA-02 · CP-EVA-12: al iniciar no trae las correctas y guarda la copia de lo sorteado', async () => {
    const p = await preparar({ mostrar: true });
    const r = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(r.status).toBe(201);
    const texto = JSON.stringify(r.body);
    expect(texto).not.toContain('es_correcta');
    expect(texto).not.toContain('retroalimentacion');
    expect(texto).not.toContain('"correcta"');
    const sorteo = await sorteoGuardado((r.body as Intento).id);
    expect(sorteo).toHaveLength(10);
    expect(sorteo[0]).toMatchObject({ enunciado: expect.any(String), tipo: 'unica' });
    expect(sorteo[0]?.alternativas.some((a) => a.es_correcta)).toBe(true);
    // También el GET del intento y el autoguardado callan las correctas antes de enviar.
    const visto = await como(p.usuario).get(`/intentos/${(r.body as Intento).id}`);
    expect(JSON.stringify(visto.body)).not.toContain('es_correcta');
  });

  // ── RN-EVA-03, RN-EVA-04, RN-EVA-08 ───────────────────────────────────────

  it('CP-EVA-02 · RN-EVA-03 · RN-EVA-04: 7 de 10 correctas dan 14.0 y aprueba', async () => {
    const p = await preparar();
    const r = await rendir(p, 7);
    expect(r.estado).toBe('enviado');
    expect(r.resultado).toMatchObject({ nota: 14, aprobado: true, correctas: 7, total: 10 });
    expect(r.matricula).toMatchObject({ estado: 'aprobado', nota_final: 14, intentos_usados: 1 });
    const m = await bd.matricula.findUniqueOrThrow({ where: { id: p.matricula } });
    expect(m.estado).toBe('aprobado');
    expect(m.nota_final?.toFixed(1)).toBe('14.0');
    // La calificación la hace el servidor: lo guardado coincide con las correctas.
    expect(await bd.respuestaIntento.count({ where: { intento_id: r.id, correcta: true } })).toBe(
      7,
    );
  });

  it('CP-EVA-03 · RN-EVA-03: múltiple con correctas A, B, D y marcadas A y B es incorrecta', async () => {
    const p = await preparar({ preguntas: preguntasNumeradas(5, 'Pregunta múltiple'), sorteo: 5 });
    // Una pregunta múltiple con A, B y D correctas.
    const multiple = await bd.pregunta.create({
      data: {
        banco_id: p.banco,
        tipo: 'multiple',
        dificultad: 'media',
        enunciado: '¿Qué EPP protege contra caídas?',
        origen: 'manual',
        alternativas: {
          create: [
            { letra: 'A', texto: 'Arnés', es_correcta: true },
            { letra: 'B', texto: 'Línea de vida', es_correcta: true },
            { letra: 'C', texto: 'Tapones auditivos', es_correcta: false },
            { letra: 'D', texto: 'Absorbedor de impacto', es_correcta: true },
          ],
        },
      },
      include: { alternativas: true },
    });
    // Se eliminan las demás menos 4 para que la múltiple salga sí o sí.
    await bd.pregunta.update({ where: { id: p.preguntas[0] }, data: { eliminado_en: new Date() } });
    const r = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    const intento = r.body as Intento;
    const ab = multiple.alternativas
      .filter((a) => a.letra === 'A' || a.letra === 'B')
      .map((a) => a.id);
    const g = await como(p.usuario).put(`/intentos/${intento.id}/respuestas`, {
      respuestas: [{ pregunta_id: multiple.id, alternativas: ab }],
    });
    expect(g.status).toBe(200);
    const enviado = (await como(p.usuario).post(`/intentos/${intento.id}/enviar`)).body as Intento;
    const fila = enviado.preguntas.find((q) => q.pregunta_id === multiple.id);
    expect(fila?.marcadas.sort()).toEqual(ab.sort());
    expect(fila?.correcta).toBe(false);
    expect(enviado.resultado?.correctas).toBe(0);
  });

  it('CP-EVA-08 · RN-EVA-08: con 15 en el intento 1 queda aprobado con nota final 15', async () => {
    const p = await preparar({ sorteo: 20 });
    const uno = await rendir(p, 15);
    expect(uno.resultado).toMatchObject({ nota: 15, aprobado: true });
    const m = await bd.matricula.findUniqueOrThrow({ where: { id: p.matricula } });
    expect(m.nota_final?.toFixed(1)).toBe('15.0');
    // El intento 2 no aplica: ya aprobó.
    const otro = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(otro.status).toBe(409);
    expect(error(otro).mensaje).toBe(MENSAJES_INTENTO.aprobado);
  });

  it('RN-EVA-08: la nota final es la mejor de los intentos', async () => {
    const p = await preparar();
    await rendir(p, 6); // 12
    await retrocederTodos(p.matricula, 25);
    await rendir(p, 4); // 8
    const m = await bd.matricula.findUniqueOrThrow({ where: { id: p.matricula } });
    expect(m.nota_final?.toFixed(1)).toBe('12.0');
    expect(m.estado).toBe('completado');
    expect(m.intentos_usados).toBe(2);
  });

  it('CP-EVA-13 · RN-EVA-04: Juan (14.0) aprueba con 15.0 y Norma (16.0) no', async () => {
    const juan = await preparar({ sorteo: 20, nota_minima: 14 });
    const norma = await preparar({ sorteo: 20, nota_minima: 16 });
    const rJuan = await rendir(juan, 15);
    const rNorma = await rendir(norma, 15);
    expect(rJuan.resultado).toMatchObject({ nota: 15, aprobado: true, nota_minima: 14 });
    expect(rNorma.resultado).toMatchObject({ nota: 15, aprobado: false, nota_minima: 16 });
    expect(rJuan.matricula.estado).toBe('aprobado');
    expect(rNorma.matricula.estado).toBe('completado');
  });

  // ── RN-EVA-05 ─────────────────────────────────────────────────────────────

  it('CP-EVA-04 · RN-EVA-05: intento 1 desaprobado hace 2 horas: espera 24 horas', async () => {
    const p = await preparar();
    const uno = await rendir(p, 3);
    await retroceder(uno.id, 2);
    const fila = await bd.intento.findUniqueOrThrow({ where: { id: uno.id } });
    const desde = new Date((fila.enviado_en as Date).getTime() + 24 * HORA);
    const fecha = new Intl.DateTimeFormat('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'America/Lima',
    }).format(desde);
    const hora = new Intl.DateTimeFormat('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'America/Lima',
    }).format(desde);
    const r = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(r.status).toBe(409);
    expect(error(r)).toEqual({
      codigo: 'CONFLICTO',
      mensaje: `Podrás volver a intentarlo el ${fecha} a las ${hora}.`,
    });
    const estado = await como(p.usuario).get(`/matriculas/${p.matricula}/evaluacion`);
    expect(estado.body).toMatchObject({
      habilitada: false,
      matricula: { puede_rendir_desde: desde.toISOString(), intentos_restantes: 2 },
    });
  });

  it('CP-EVA-05 · 08: tres intentos bajo 14 dejan la matrícula desaprobada', async () => {
    const p = await preparar();
    await rendir(p, 5);
    await retrocederTodos(p.matricula, 25);
    await rendir(p, 6);
    await retrocederTodos(p.matricula, 25);
    const tres = await rendir(p, 6); // 12
    expect(tres.resultado).toMatchObject({ nota: 12, aprobado: false });
    expect(tres.matricula).toMatchObject({
      estado: 'desaprobado',
      intentos_usados: 3,
      intentos_restantes: 0,
    });
    const estado = await como(p.usuario).get(`/matriculas/${p.matricula}/evaluacion`);
    expect(estado.body).toMatchObject({
      habilitada: false,
      motivo: { mensaje: MENSAJES_INTENTO.agotados },
    });
  });

  it('CP-EVA-06 · CP-EVA-16 · RN-EVA-05 · RN-SEG-12: intento extra sin espera, de uno en uno y auditado', async () => {
    const p = await preparar();
    await rendir(p, 5);
    await retrocederTodos(p.matricula, 25);
    await rendir(p, 5);
    await retrocederTodos(p.matricula, 25);
    await rendir(p, 5);
    await retrocederTodos(p.matricula, 1); // el tercero se envió hace 1 hora
    const ruta = `/matriculas/${p.matricula}/intento-extra`;

    // Sin motivo no se habilita (422).
    const sin = await admin().post(ruta, { motivo: '  ' });
    expect(sin.status).toBe(422);
    expect(error(sin).fields).toEqual([
      { campo: 'motivo', codigo: 'RN-EVA-10', mensaje: MENSAJES_INTENTO.motivo },
    ]);
    // El trabajador y el supervisor no pueden (403).
    expect((await como(p.usuario).post(ruta, { motivo: 'Quiero otro' })).status).toBe(403);
    expect((await como(e.usuarios.supervisorLima).post(ruta, { motivo: 'x' })).status).toBe(403);
    // El admin de otra empresa no la ve (404).
    expect((await como(e.usuarios.adminArequipa).post(ruta, { motivo: 'x' })).status).toBe(404);

    const extra = await admin().post(ruta, { motivo: 'Se cortó la luz durante el examen.' });
    expect(extra.status, JSON.stringify(extra.body)).toBe(200);
    expect(extra.body).toMatchObject({
      estado: 'completado',
      intentos_usados: 3,
      intentos_restantes: 1,
      puede_rendir_desde: null,
    });
    // De uno en uno: otro sin usar el anterior es una transición no listada (409).
    const doble = await admin().post(ruta, { motivo: 'Otro más' });
    expect(doble.status).toBe(409);
    expect(error(doble).codigo).toBe('TRANSICION_INVALIDA');

    // Lo rinde de inmediato, sin esperar 24 horas, y vuelve a desaprobar.
    const cuatro = await rendir(p, 4);
    expect(cuatro.nro).toBe(4);
    expect(cuatro.matricula.estado).toBe('desaprobado');
    // Sin tope: el admin habilita otro.
    const otro = await admin().post(ruta, { motivo: 'Segunda oportunidad aprobada por SST.' });
    expect(otro.status).toBe(200);
    const cinco = await rendir(p, 8);
    expect(cinco).toMatchObject({ nro: 5, resultado: { nota: 16, aprobado: true } });
    expect(cinco.matricula.estado).toBe('aprobado');

    const auditoria = await bd.registroAuditoria.findMany({
      where: { accion: 'evaluacion.intento_extra', entidad_id: p.matricula },
      orderBy: { creado_en: 'asc' },
    });
    expect(auditoria.map((a) => (a.despues as { motivo: string }).motivo)).toEqual([
      'Se cortó la luz durante el examen.',
      'Segunda oportunidad aprobada por SST.',
    ]);
    expect(auditoria[0]).toMatchObject({
      usuario_id: e.usuarios.adminAndina,
      empresa_id: e.andina,
      entidad: 'matricula',
      antes: { estado: 'desaprobado', intentos_usados: 3 },
    });
  });

  it('RN-EVA-05: el superadmin también habilita el intento extra', async () => {
    const p = await preparar();
    await bd.matricula.update({
      where: { id: p.matricula },
      data: { estado: 'desaprobado', intentos_usados: 3 },
    });
    const r = await como(e.usuarios.superadmin).post(`/matriculas/${p.matricula}/intento-extra`, {
      motivo: 'Revisión de NOVIT.',
    });
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('completado');
  });

  // ── RN-EVA-06 ─────────────────────────────────────────────────────────────

  it('CP-EVA-07 · RN-EVA-06: con 15 min y 6 de 10 respondidas, al vencer se envía y califica 12.0', async () => {
    const p = await preparar({ tiempo: 15 });
    const r = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    const intento = r.body as Intento;
    expect(new Date(intento.vence_en).getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    expect((await responder(p.usuario, intento.id, 6, { hasta: 6 })).body).toMatchObject({
      respondidas: 6,
      total: 10,
    });
    // Pasan 16 minutos: el servidor mide el tiempo, no el cliente.
    await retroceder(intento.id, 16 / 60);
    const tarde = await responder(p.usuario, intento.id, 10);
    expect(tarde.status).toBe(409);
    expect(error(tarde).mensaje).toBe(MENSAJES_INTENTO.terminado);
    const visto = (await como(p.usuario).get(`/intentos/${intento.id}`)).body as Intento;
    expect(visto).toMatchObject({
      estado: 'expirado',
      resultado: { nota: 12, correctas: 6, total: 10, aprobado: false },
      matricula: { intentos_usados: 1 },
    });
    // Las 4 sin responder cuentan como incorrectas.
    expect(
      await bd.respuestaIntento.count({ where: { intento_id: intento.id, correcta: false } }),
    ).toBe(4);
    // Enviarlo después es una transición no listada.
    const enviar = await como(p.usuario).post(`/intentos/${intento.id}/enviar`);
    expect(enviar.status).toBe(409);
    expect(error(enviar).codigo).toBe('TRANSICION_INVALIDA');
  });

  it('RN-EVA-06: el envío que llega al vencer (pantalla en 0) se califica como expirado', async () => {
    const p = await preparar({ tiempo: 5 });
    const intento = (await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`))
      .body as Intento;
    await responder(p.usuario, intento.id, 8, { hasta: 8, blanco: true });
    await retroceder(intento.id, 6 / 60);
    const r = await como(p.usuario).post(`/intentos/${intento.id}/enviar`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: 'expirado', resultado: { nota: 16, aprobado: true } });
    expect(r.body.matricula.estado).toBe('aprobado');
  });

  it('CP-EVA-15 · RN-EVA-06: sin tiempo límite, el job cierra a las 24 horas y califica 12.0', async () => {
    const p = await preparar({ tiempo: null });
    const intento = (await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`))
      .body as Intento;
    await responder(p.usuario, intento.id, 6, { hasta: 6 });
    // A las 23 horas el job no lo toca.
    await retroceder(intento.id, 23);
    const servicio = app.get(IntentosService);
    await servicio.cerrarIntentosVencidos();
    expect((await bd.intento.findUniqueOrThrow({ where: { id: intento.id } })).estado).toBe(
      'en_curso',
    );
    await retroceder(intento.id, 1.1);
    expect(await servicio.cerrarIntentosVencidos()).toBeGreaterThanOrEqual(1);
    const fila = await bd.intento.findUniqueOrThrow({ where: { id: intento.id } });
    expect(fila.estado).toBe('expirado');
    expect(fila.nota?.toFixed(1)).toBe('12.0');
    const m = await bd.matricula.findUniqueOrThrow({ where: { id: p.matricula } });
    expect(m.intentos_usados).toBe(1);
    expect(m.nota_final?.toFixed(1)).toBe('12.0');
    // Cuenta como uno de los 3: le quedan 2.
    const estado = await como(p.usuario).get(`/matriculas/${p.matricula}/evaluacion`);
    expect(estado.body.matricula.intentos_restantes).toBe(2);
  });

  // ── RN-EVA-07 ─────────────────────────────────────────────────────────────

  it('CP-EVA-10 · RN-EVA-07: retoma en otro dispositivo; un segundo inicio responde 409', async () => {
    const p = await preparar();
    const celular = (await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`))
      .body as Intento;
    await responder(p.usuario, celular.id, 4, { hasta: 4 });
    const estado = await como(p.usuario).get(`/matriculas/${p.matricula}/evaluacion`);
    expect(estado.body.intento_en_curso.id).toBe(celular.id);
    const computadora = (await como(p.usuario).get(`/intentos/${celular.id}`)).body as Intento;
    expect(computadora.preguntas.map((q) => q.pregunta_id)).toEqual(
      celular.preguntas.map((q) => q.pregunta_id),
    );
    expect(computadora.preguntas.map((q) => q.alternativas.map((a) => a.id))).toEqual(
      celular.preguntas.map((q) => q.alternativas.map((a) => a.id)),
    );
    expect(computadora.respondidas).toBe(4);
    expect(computadora.preguntas.slice(0, 4).every((q) => q.marcadas.length === 1)).toBe(true);
    const segundo = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(segundo.status).toBe(409);
    expect(error(segundo).mensaje).toBe(MENSAJES_INTENTO.enCurso);
    expect(await bd.intento.count({ where: { matricula_id: p.matricula } })).toBe(1);
  });

  it('RN-EVA-07: dos inicios simultáneos crean un solo intento', async () => {
    const p = await preparar();
    const [a, b] = await Promise.all([
      como(p.usuario).post(`/matriculas/${p.matricula}/intentos`),
      como(p.usuario).post(`/matriculas/${p.matricula}/intentos`),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await bd.intento.count({ where: { matricula_id: p.matricula } })).toBe(1);
  });

  // ── RN-EVA-09 ─────────────────────────────────────────────────────────────

  it('CP-EVA-11 · RN-EVA-09: con mostrar_respuestas = false ve nota y si aprobó, sin correctas', async () => {
    const p = await preparar({ mostrar: false });
    const r = await rendir(p, 8);
    expect(r.resultado).toMatchObject({ nota: 16, aprobado: true, mostrar_respuestas: false });
    const textos = [
      JSON.stringify(r),
      JSON.stringify((await como(p.usuario).get(`/intentos/${r.id}`)).body),
    ];
    for (const t of textos) {
      expect(t).not.toContain('es_correcta');
      expect(t).not.toContain('retroalimentacion');
      expect(t).not.toContain('"correcta"');
    }
  });

  it('CP-EVA-12 · RN-EVA-09: con mostrar_respuestas = true, al enviar ve correctas y retroalimentación', async () => {
    const p = await preparar({ mostrar: true });
    const r = await rendir(p, 8);
    expect(r.resultado?.mostrar_respuestas).toBe(true);
    for (const q of r.preguntas) {
      expect(q.retroalimentacion).toBe('Retroalimentación de prueba.');
      expect(q.alternativas.some((a) => a.es_correcta === true)).toBe(true);
      expect(typeof q.correcta).toBe('boolean');
    }
    expect(r.preguntas.filter((q) => q.correcta)).toHaveLength(8);
  });

  // ── RN-EVA-10 ─────────────────────────────────────────────────────────────

  it('CP-EVA-14 · RN-EVA-10: anular con motivo, auditado; rinde sin esperar y el anulado no cuenta', async () => {
    const p = await preparar();
    const uno = await rendir(p, 3);
    await retroceder(uno.id, 25);
    const dos = (await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`)).body as Intento;
    expect(dos.nro).toBe(2);
    const ruta = `/intentos/${dos.id}/anular`;

    const sin = await admin().post(ruta, {});
    expect(sin.status).toBe(422);
    expect(error(sin).fields?.[0]).toMatchObject({
      campo: 'motivo',
      mensaje: MENSAJES_INTENTO.motivo,
    });
    expect((await bd.intento.findUniqueOrThrow({ where: { id: dos.id } })).estado).toBe('en_curso');
    // El trabajador no anula (403) y el admin de otra empresa no lo ve (404).
    expect((await como(p.usuario).post(ruta, { motivo: 'x' })).status).toBe(403);
    expect((await como(e.usuarios.adminArequipa).post(ruta, { motivo: 'x' })).status).toBe(404);

    const con = await admin().post(ruta, {
      motivo: 'El trabajador rindió con ayuda de un compañero.',
    });
    expect(con.status, JSON.stringify(con.body)).toBe(200);
    expect(con.body).toMatchObject({ estado: 'anulado', matricula: { intentos_usados: 1 } });
    const auditoria = await bd.registroAuditoria.findFirstOrThrow({
      where: { accion: 'evaluacion.anular_intento', entidad_id: dos.id },
    });
    expect(auditoria).toMatchObject({
      usuario_id: e.usuarios.adminAndina,
      empresa_id: e.andina,
      entidad: 'intento',
      despues: { estado: 'anulado', motivo: 'El trabajador rindió con ayuda de un compañero.' },
    });
    // Anular otra vez: transición no listada (409).
    const otra = await admin().post(ruta, { motivo: 'Otra vez' });
    expect(otra.status).toBe(409);
    expect(error(otra).codigo).toBe('TRANSICION_INVALIDA');

    const nuevo = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(nuevo.status, JSON.stringify(nuevo.body)).toBe(201);
    expect((nuevo.body as Intento).nro).toBe(2);
    expect((nuevo.body as Intento).matricula.intentos_usados).toBe(1);
  });

  it('RN-EVA-05: tras anular el intento extra sigue disponible sin esperar', async () => {
    const p = await preparar();
    const uno = await rendir(p, 3);
    const abierto = await bd.intento.create({
      data: {
        evaluacion_id: p.evaluacion,
        matricula_id: p.matricula,
        nro: 2,
        preguntas_sorteadas: [],
        estado: 'en_curso',
        iniciado_en: new Date(),
      },
    });
    expect(uno.matricula.intentos_usados).toBe(1);
    expect(
      (await admin().post(`/intentos/${abierto.id}/anular`, { motivo: 'Falla de red' })).status,
    ).toBe(200);
    // El intento 1 se envió hace segundos, pero después del anulado no espera (RN-EVA-05).
    const r = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  });

  // ── RN-BAN-06 ─────────────────────────────────────────────────────────────

  it('CP-BAN-13 · RN-BAN-06: editar y eliminar preguntas no altera el intento rendido', async () => {
    const p = await preparar({
      preguntas: preguntasNumeradas(7, 'Pregunta de bloqueo'),
      sorteo: 5,
    });
    // Que P1 y P2 salgan en el intento: quedan 5 vigentes para un sorteo de 5.
    const [p1, p2, ...resto] = p.preguntas as [string, string, ...string[]];
    await bd.pregunta.updateMany({
      where: { id: { in: resto.slice(0, 2) } },
      data: { eliminado_en: new Date() },
    });
    const rendido = await rendir(p, 4); // 16.0
    expect(rendido.resultado?.nota).toBe(16);
    const ids = rendido.preguntas.map((q) => q.pregunta_id);
    expect(ids).toEqual(expect.arrayContaining([p1, p2]));
    const antes = rendido.preguntas.find((q) => q.pregunta_id === p1);

    // El admin edita el enunciado y la correcta de P1 y elimina P2.
    const editada = await admin().patch(`/preguntas/${p1}`, {
      enunciado: '¿Qué se hace antes de intervenir un equipo energizado?',
      alternativas: [
        { texto: 'Bloquear y etiquetar', es_correcta: false },
        { texto: 'Avisar al supervisor', es_correcta: true },
        { texto: 'Seguir trabajando', es_correcta: false },
      ],
    });
    expect(editada.status, JSON.stringify(editada.body)).toBe(200);
    expect((await admin().delete(`/preguntas/${p2}`)).status).toBe(204);

    // El intento rendido conserva su nota, el texto, las alternativas y las correctas.
    const visto = (await admin().get(`/intentos/${rendido.id}`)).body as Intento;
    expect(visto.resultado?.nota).toBe(16);
    expect(visto.preguntas.map((q) => q.pregunta_id)).toEqual(ids);
    const p1Visto = visto.preguntas.find((q) => q.pregunta_id === p1);
    expect(p1Visto?.enunciado).toBe(antes?.enunciado);
    expect(p1Visto?.alternativas).toEqual(antes?.alternativas);
    expect(p1Visto?.alternativas.find((a) => a.es_correcta)?.texto).toBe('Bloquear y etiquetar');
    expect(visto.preguntas.find((q) => q.pregunta_id === p2)?.enunciado).toBe(
      rendido.preguntas.find((q) => q.pregunta_id === p2)?.enunciado,
    );
    expect(Number((await bd.intento.findUniqueOrThrow({ where: { id: rendido.id } })).nota)).toBe(
      16,
    );

    // Los intentos nuevos usan P1 corregida y no sortean P2 (el banco recibe otra para llegar a 5).
    await crearPregunta(bd, p.banco, { enunciado: 'Pregunta nueva de bloqueo y etiquetado' });
    await retrocederTodos(p.matricula, 25);
    await bd.matricula.update({ where: { id: p.matricula }, data: { estado: 'completado' } });
    const nuevo = (await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`))
      .body as Intento;
    expect(nuevo.preguntas.map((q) => q.pregunta_id)).not.toContain(p2);
    expect(nuevo.preguntas.find((q) => q.pregunta_id === p1)?.enunciado).toBe(
      '¿Qué se hace antes de intervenir un equipo energizado?',
    );
  });

  // ── 08 y validaciones ─────────────────────────────────────────────────────

  it('08: enviar dos veces o anular uno enviado es TRANSICION_INVALIDA', async () => {
    const p = await preparar();
    const r = await rendir(p, 3);
    const otra = await como(p.usuario).post(`/intentos/${r.id}/enviar`);
    expect(otra.status).toBe(409);
    expect(error(otra).codigo).toBe('TRANSICION_INVALIDA');
    const anular = await admin().post(`/intentos/${r.id}/anular`, { motivo: 'Error' });
    expect(anular.status).toBe(409);
    expect(error(anular).codigo).toBe('TRANSICION_INVALIDA');
  });

  it('RN-EVA-03: respuestas de otra pregunta o dos marcas en una única responden 422', async () => {
    const p = await preparar();
    const otro = await preparar();
    const intento = (await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`))
      .body as Intento;
    const [q] = intento.preguntas;
    if (q === undefined) throw new Error('Sin preguntas');
    const ajena = await como(p.usuario).put(`/intentos/${intento.id}/respuestas`, {
      respuestas: [{ pregunta_id: otro.preguntas[0], alternativas: [] }],
    });
    expect(ajena.status).toBe(422);
    expect(error(ajena).fields?.[0]?.mensaje).toBe(MENSAJES_INTENTO.preguntaAjena);
    const dos = await como(p.usuario).put(`/intentos/${intento.id}/respuestas`, {
      respuestas: [
        { pregunta_id: q.pregunta_id, alternativas: q.alternativas.slice(0, 2).map((a) => a.id) },
      ],
    });
    expect(dos.status).toBe(422);
    expect(error(dos).fields?.[0]?.mensaje).toBe(MENSAJES_INTENTO.unaSola);
    const vacia = await como(p.usuario).put(`/intentos/${intento.id}/respuestas`, {
      respuestas: [{ pregunta_id: q.pregunta_id, alternativas: [] }],
    });
    expect(vacia.body).toMatchObject({ respondidas: 0 });
  });

  // ── Aislamiento y roles (RN-SEG-08) ─────────────────────────────────────

  it('RN-SEG-08: otro trabajador, otra empresa o un rol sin permiso no ven ni tocan el intento', async () => {
    const p = await preparar();
    const intento = (await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`))
      .body as Intento;
    const companero = await trabajador();
    const arequipa = await trabajador(e.arequipa, e.sedes.cayma);
    for (const u of [companero, arequipa, e.usuarios.joseArequipa]) {
      expect((await como(u).get(`/intentos/${intento.id}`)).status).toBe(404);
      expect((await como(u).post(`/intentos/${intento.id}/enviar`)).status).toBe(404);
      expect(
        (await como(u).put(`/intentos/${intento.id}/respuestas`, { respuestas: [] })).status,
      ).toBe(404);
      expect((await como(u).get(`/matriculas/${p.matricula}/evaluacion`)).status).toBe(404);
      expect((await como(u).post(`/matriculas/${p.matricula}/intentos`)).status).toBe(404);
    }
    // El admin de otra empresa tampoco ve el intento ni los matriculados.
    expect((await como(e.usuarios.adminArequipa).get(`/intentos/${intento.id}`)).status).toBe(404);
    expect((await como(e.usuarios.adminArequipa).get(`/cursos/${p.curso}/matriculas`)).status).toBe(
      404,
    );
    // El admin de aseguradora no rinde ni administra intentos (403). El supervisor tampoco anula; si
    // además es trabajador, la matrícula de otro no existe para él (404).
    const aa = como(e.usuarios.adminFeSeguros);
    expect((await aa.post(`/matriculas/${p.matricula}/intentos`)).status).toBe(403);
    expect((await aa.post(`/intentos/${intento.id}/anular`, { motivo: 'x' })).status).toBe(403);
    expect((await aa.get(`/intentos/${intento.id}`)).status).toBe(403);
    const supervisor = como(e.usuarios.supervisorLima);
    expect((await supervisor.post(`/intentos/${intento.id}/anular`, { motivo: 'x' })).status).toBe(
      403,
    );
    expect((await supervisor.post(`/matriculas/${p.matricula}/intentos`)).status).toBe(404);
    expect((await supervisor.get(`/intentos/${intento.id}`)).status).toBe(404);
    // El admin de la empresa y el superadmin sí consultan el intento, pero no lo rinden.
    expect((await admin().get(`/intentos/${intento.id}`)).status).toBe(200);
    expect((await como(e.usuarios.superadmin).get(`/intentos/${intento.id}`)).status).toBe(200);
    expect((await admin().post(`/matriculas/${p.matricula}/intentos`)).status).toBe(404);
    expect((await admin().post(`/intentos/${intento.id}/enviar`)).status).toBe(404);
  });

  it('P-82 (#160): «Matriculados» del curso con intentos, nota e intento en curso', async () => {
    const p = await preparar();
    const intento = (await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`))
      .body as Intento;
    const r = await admin().get(`/cursos/${p.curso}/matriculas`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ total: 1, page: 1, por_pagina: 50 });
    expect(r.body.datos[0]).toMatchObject({
      id: p.matricula,
      estado: 'completado',
      avance_pct: 100,
      intentos_usados: 0,
      intento_en_curso: { id: intento.id, nro: 1 },
      admite_intento_extra: false,
      usuario: { nombre: 'Juan Pérez', sede: 'Planta Lima' },
    });
    expect((await admin().get(`/cursos/${p.curso}/matriculas?q=zzz`)).body.total).toBe(0);
    expect((await como(p.usuario).get(`/cursos/${p.curso}/matriculas`)).status).toBe(403);
  });
});
