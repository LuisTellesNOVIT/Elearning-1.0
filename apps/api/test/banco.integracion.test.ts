import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { ImportacionesBancoService } from '../src/evaluacion/importaciones-banco.service.js';
import { abrirLibro, libroConFilas, plantillaOficial } from '../src/evaluacion/plantilla-banco.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import { type CursoConBanco, crearCursoConBanco, preguntasNumeradas } from './banco-datos.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-A04 (#68) contra PostgreSQL real, con la RLS (#52) y la API conectada como novit_api (#142).
// Cubre RN-BAN-01 a RN-BAN-11, la máquina de estados de la importación (08) y los casos CP-BAN-01
// a CP-BAN-09, CP-BAN-11, CP-BAN-12 y CP-BAN-14 (la parte del banco). CP-BAN-10 y la parte de la
// evaluación de CP-BAN-14 están en evaluacion.integracion.test.ts (HU-A05); CP-BAN-13 llega con HU-T06.

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

const fila = (
  enunciado: string,
  extra: Partial<Record<'tipo' | 'respuesta' | 'dificultad', string>> = {},
): string[] => [
  extra.tipo ?? 'Opción única',
  extra.dificultad ?? 'Fácil',
  enunciado,
  'Solo cuando se cae',
  'Antes de cada uso',
  'Una vez al mes',
  '',
  extra.respuesta ?? 'B',
  'El EPP se inspecciona antes de cada uso.',
];

describe('HU-A04 · Banco de preguntas (#68)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let colas: ColasMemoria;
  let loto: CursoConBanco;
  let altura: CursoConBanco;
  let sst: CursoConBanco;
  let arequipa: CursoConBanco;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    loto = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Riesgo eléctrico y bloqueo LOTO',
      sorteo: 5,
      preguntas: [
        { enunciado: '¿Qué significa LOTO?', tipo: 'unica', dificultad: 'facil' },
        { enunciado: '¿Quién retira el candado?', tipo: 'multiple', dificultad: 'media' },
        {
          enunciado: 'El candado es personal e intransferible.',
          tipo: 'verdadero_falso',
          dificultad: 'dificil',
        },
        ...preguntasNumeradas(4, 'Pregunta LOTO'),
      ],
    });
    altura = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Trabajos en altura',
      sorteo: 10,
      preguntas: preguntasNumeradas(7, 'Pregunta de altura'),
    });
    sst = await crearCursoConBanco(bd, {
      empresa: null,
      titulo: 'Seguridad y Salud en el Trabajo (SST)',
      sorteo: 5,
      preguntas: preguntasNumeradas(6, 'Pregunta SST'),
    });
    arequipa = await crearCursoConBanco(bd, {
      empresa: e.arequipa,
      titulo: 'Uso correcto de EPP',
      preguntas: preguntasNumeradas(3, 'Pregunta EPP Arequipa'),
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
    colas = app.get(SERVICIO_COLAS);
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string) => {
    const s = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => s(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object) => s(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo: object) =>
        s(request(servidor).patch(`/v1${ruta}`)).send(cuerpo),
      delete: (ruta: string) => s(request(servidor).delete(`/v1${ruta}`)),
      subir: (ruta: string, archivo: Buffer, nombre: string, clave?: string) => {
        const r = s(request(servidor).post(`/v1${ruta}`));
        if (clave !== undefined) r.set('Idempotency-Key', clave);
        return r.attach('archivo', archivo, nombre);
      },
      descargar: (ruta: string) =>
        s(request(servidor).get(`/v1${ruta}`))
          .buffer(true)
          .parse((res, listo) => {
            const partes: Buffer[] = [];
            res.on('data', (p: Buffer) => partes.push(p));
            res.on('end', () => {
              listo(null, Buffer.concat(partes));
            });
          }),
    };
  };
  const admin = () => como(e.usuarios.adminAndina);
  const superadmin = () => como(e.usuarios.superadmin);

  const valida = (extra: Record<string, unknown> = {}) => ({
    tipo: 'unica',
    dificultad: 'media',
    enunciado: `¿Qué se verifica antes de intervenir? ${randomUUID().slice(0, 6)}`,
    retroalimentacion: 'Se verifica la energía cero.',
    alternativas: [
      { texto: 'La energía cero', es_correcta: true },
      { texto: 'El color del casco', es_correcta: false },
      { texto: 'La hora de salida', es_correcta: false },
    ],
    ...extra,
  });

  const campo = (cuerpo: { error: { fields?: { campo: string; mensaje: string }[] } }, n: string) =>
    cuerpo.error.fields?.find((f) => f.campo === n)?.mensaje;

  const contar = (bancoId: string) =>
    bd.pregunta.count({ where: { banco_id: bancoId, eliminado_en: null } });

  // ── Bancos (RN-BAN-01, RN-BAN-07) ───────────────────────────────────────────

  it('RN-BAN-01: el admin de empresa ve solo los bancos de sus cursos, con preguntas y evaluaciones', async () => {
    const r = await admin().get('/bancos');
    expect(r.status).toBe(200);
    const ids = (r.body as { id: string }[]).map((b) => b.id);
    expect(ids).toEqual(expect.arrayContaining([loto.banco, altura.banco]));
    // CP-BAN-14: el banco del catálogo general no está en su lista; el de otra empresa tampoco.
    expect(ids).not.toContain(sst.banco);
    expect(ids).not.toContain(arequipa.banco);
    const b = (r.body as { id: string }[]).find((x) => x.id === loto.banco);
    expect(b).toMatchObject({
      empresa_id: e.andina,
      preguntas: 7,
      por_tipo: { unica: 5, multiple: 1, verdadero_falso: 1 },
      evaluaciones: 1,
      cantidad_sorteo: 5,
      aviso: { suficiente: true, mensaje: 'Cada intento sortea 5 de estas 7 preguntas' },
    });
  });

  it('CP-BAN-03: alerta de banco insuficiente (la evaluación sortea 10 y el banco tiene 7)', async () => {
    const r = await admin().get('/bancos');
    const b = (r.body as { id: string }[]).find((x) => x.id === altura.banco);
    expect(b).toMatchObject({
      preguntas: 7,
      cantidad_sorteo: 10,
      aviso: {
        suficiente: false,
        mensaje: 'La evaluación sortea 10 preguntas, pero el banco solo tiene 7.',
      },
    });
  });

  it('el superadmin ve los bancos del catálogo general y los de las empresas', async () => {
    const r = await superadmin().get('/bancos');
    const ids = (r.body as { id: string }[]).map((b) => b.id);
    expect(ids).toEqual(expect.arrayContaining([sst.banco, loto.banco, arequipa.banco]));
    const general = (r.body as { id: string; empresa_id: string | null }[]).find(
      (b) => b.id === sst.banco,
    );
    expect(general?.empresa_id).toBeNull();
  });

  it('RN-SEG-08: supervisor, trabajador y admin de aseguradora no gestionan bancos (403)', async () => {
    for (const u of [e.usuarios.supervisorLima, e.usuarios.rosaLima, e.usuarios.adminFeSeguros]) {
      const r = await como(u).get('/bancos');
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
      expect((await como(u).post(`/bancos/${loto.banco}/preguntas`, valida())).status).toBe(403);
    }
  });

  it('preguntas con filtros por tipo, dificultad y búsqueda, con alternativas y retroalimentación', async () => {
    const todas = await admin().get(`/bancos/${loto.banco}/preguntas`);
    expect(todas.status).toBe(200);
    expect(todas.body.total).toBeGreaterThanOrEqual(7);
    const multiple = await admin().get(`/bancos/${loto.banco}/preguntas?tipo=multiple`);
    expect(multiple.body.datos.map((p: { enunciado: string }) => p.enunciado)).toEqual([
      '¿Quién retira el candado?',
    ]);
    expect(multiple.body.datos[0].alternativas).toEqual([
      { letra: 'A', texto: 'Bloquear y etiquetar', es_correcta: true },
      { letra: 'B', texto: 'Avisar al supervisor', es_correcta: true },
      { letra: 'C', texto: 'Seguir trabajando', es_correcta: false },
    ]);
    const dificil = await admin().get(`/bancos/${loto.banco}/preguntas?dificultad=dificil`);
    expect(dificil.body.datos).toHaveLength(1);
    const busqueda = await admin().get(`/bancos/${loto.banco}/preguntas?q=loto`);
    expect(busqueda.body.datos.length).toBeGreaterThanOrEqual(5);
    const malo = await admin().get(`/bancos/${loto.banco}/preguntas?tipo=abierta`);
    expect(malo.status).toBe(422);
  });

  it('aislamiento: el banco de otra empresa es 404 y el del catálogo general 403 para el admin', async () => {
    expect((await admin().get(`/bancos/${arequipa.banco}/preguntas`)).status).toBe(404);
    expect((await admin().post(`/bancos/${arequipa.banco}/preguntas`, valida())).status).toBe(404);
    const general = await admin().get(`/bancos/${sst.banco}/preguntas`);
    expect(general.status).toBe(403);
    expect(general.body.error.codigo).toBe('SIN_PERMISO');
    expect((await admin().get(`/bancos/${randomUUID()}/preguntas`)).status).toBe(404);
  });

  // ── Alta de preguntas (RN-BAN-02 a RN-BAN-05) ───────────────────────────────

  it('CP-BAN-01: opción múltiple con una sola correcta → «Marca al menos 2 respuestas correctas.» y no guarda', async () => {
    const antes = await contar(loto.banco);
    const r = await admin().post(
      `/bancos/${loto.banco}/preguntas`,
      valida({
        tipo: 'multiple',
        alternativas: [
          { texto: 'Bloquear', es_correcta: true },
          { texto: 'Etiquetar', es_correcta: false },
          { texto: 'Verificar', es_correcta: false },
          { texto: 'Avisar', es_correcta: false },
        ],
      }),
    );
    expect(r.status).toBe(422);
    expect(r.body.error.codigo).toBe('VALIDACION');
    expect(r.body.error.fields).toEqual([
      {
        campo: 'alternativas',
        codigo: 'RN-BAN-03',
        mensaje: 'Marca al menos 2 respuestas correctas.',
      },
    ]);
    expect(await contar(loto.banco)).toBe(antes);
  });

  it('RN-BAN-03: opción única sin correcta → «Marca la respuesta correcta.»; verdadero/falso con textos fijos', async () => {
    const sin = await admin().post(
      `/bancos/${loto.banco}/preguntas`,
      valida({
        alternativas: [
          { texto: 'A', es_correcta: false },
          { texto: 'B', es_correcta: false },
          { texto: 'C', es_correcta: false },
        ],
      }),
    );
    expect(sin.status).toBe(422);
    expect(campo(sin.body, 'alternativas')).toBe('Marca la respuesta correcta.');
    const vf = await admin().post(
      `/bancos/${loto.banco}/preguntas`,
      valida({
        tipo: 'verdadero_falso',
        alternativas: [{ texto: 'Sí', es_correcta: false }, { es_correcta: true }],
      }),
    );
    expect(vf.status).toBe(201);
    expect(vf.body).toMatchObject({ tipo: 'verdadero_falso', origen: 'manual' });
    expect(vf.body.alternativas).toEqual([
      { letra: 'A', texto: 'Verdadero', es_correcta: false },
      { letra: 'B', texto: 'Falso', es_correcta: true },
    ]);
  });

  it('CP-BAN-02: pregunta duplicada sin mayúsculas, tildes ni espacios dobles → 409', async () => {
    const r = await admin().post(
      `/bancos/${loto.banco}/preguntas`,
      valida({ enunciado: '¿que significa  loto?' }),
    );
    expect(r.status).toBe(409);
    expect(r.body.error).toEqual({
      codigo: 'CONFLICTO',
      mensaje: 'Esta pregunta ya existe en el banco.',
    });
    // En otro banco sí se puede.
    expect(
      (
        await admin().post(
          `/bancos/${altura.banco}/preguntas`,
          valida({ enunciado: '¿Qué significa LOTO?' }),
        )
      ).status,
    ).toBe(201);
  });

  it('CP-BAN-11: largos de enunciado, alternativas y retroalimentación', async () => {
    const antes = await contar(altura.banco);
    const x = (n: number) => 'x'.repeat(n);
    const sufijo = () => randomUUID().slice(0, 4);
    const alts = (t: string) => [
      { texto: t, es_correcta: true },
      { texto: `B ${sufijo()}`, es_correcta: false },
      { texto: `C ${sufijo()}`, es_correcta: false },
    ];
    const malos = [
      valida({ enunciado: x(9) }),
      valida({ enunciado: x(501) }),
      valida({ alternativas: alts('') }),
      valida({ alternativas: alts(x(251)) }),
      valida({ retroalimentacion: x(501) }),
    ];
    for (const cuerpo of malos) {
      const r = await admin().post(`/bancos/${altura.banco}/preguntas`, cuerpo);
      expect(r.status).toBe(422);
      expect(r.body.error.fields[0].codigo).toBe('RN-BAN-02');
    }
    expect(await contar(altura.banco)).toBe(antes);
    const limites = [
      valida({ enunciado: `L${x(9)}` }),
      valida({ enunciado: `M${x(499)}` }),
      valida({ alternativas: alts('Z') }),
      valida({ alternativas: alts(x(250)) }),
      valida({ retroalimentacion: x(500) }),
    ];
    for (const cuerpo of limites) {
      expect((await admin().post(`/bancos/${altura.banco}/preguntas`, cuerpo)).status).toBe(201);
    }
    expect(await contar(altura.banco)).toBe(antes + 5);
  });

  it('CP-BAN-12: dificultad obligatoria', async () => {
    const sin = await admin().post(
      `/bancos/${altura.banco}/preguntas`,
      valida({ dificultad: undefined }),
    );
    expect(sin.status).toBe(422);
    expect(sin.body.error.fields).toEqual([
      {
        campo: 'dificultad',
        codigo: 'RN-BAN-04',
        mensaje: 'Elige la dificultad: fácil, media o difícil.',
      },
    ]);
    const extrema = await admin().post(
      `/bancos/${altura.banco}/preguntas`,
      valida({ dificultad: 'extrema' }),
    );
    expect(extrema.status).toBe(422);
    expect(campo(extrema.body, 'dificultad')).toBe('Elige la dificultad: fácil, media o difícil.');
    for (const d of ['facil', 'media', 'dificil']) {
      const r = await admin().post(`/bancos/${altura.banco}/preguntas`, valida({ dificultad: d }));
      expect(r.status).toBe(201);
      expect(r.body.dificultad).toBe(d);
    }
  });

  // ── Edición y borrado (RN-BAN-06, RN-BAN-01) ────────────────────────────────

  it('editar: cambia enunciado, alternativas y correcta; un enunciado repetido es 409', async () => {
    const creada = await admin().post(`/bancos/${altura.banco}/preguntas`, valida());
    const id = creada.body.id as string;
    const r = await admin().patch(`/preguntas/${id}`, {
      enunciado: '¿Cuál es la altura mínima para usar arnés?',
      alternativas: [
        { texto: '1.5 metros', es_correcta: false },
        { texto: '1.8 metros', es_correcta: true },
        { texto: '3 metros', es_correcta: false },
        { texto: '5 metros', es_correcta: false },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body.dificultad).toBe('media');
    expect(
      r.body.alternativas.map(
        (a: { letra: string; es_correcta: boolean }) => `${a.letra}${a.es_correcta ? '*' : ''}`,
      ),
    ).toEqual(['A', 'B*', 'C', 'D']);
    const menos = await admin().patch(`/preguntas/${id}`, {
      alternativas: [
        { texto: '1.8 metros', es_correcta: true },
        { texto: '3 metros', es_correcta: false },
        { texto: '5 metros', es_correcta: false },
      ],
    });
    expect(menos.body.alternativas).toHaveLength(3);
    expect(await bd.alternativa.count({ where: { pregunta_id: id } })).toBe(3);
    const repetida = await admin().patch(`/preguntas/${id}`, {
      enunciado: 'PREGUNTA de altura número 1',
    });
    expect(repetida.status).toBe(409);
    const invalida = await admin().patch(`/preguntas/${id}`, { tipo: 'multiple' });
    expect(invalida.status).toBe(422);
    expect(campo(invalida.body, 'alternativas')).toBe('Marca al menos 2 respuestas correctas.');
  });

  it('eliminar: borrado lógico auditado; ya no se lista ni se edita, y el enunciado se puede volver a crear', async () => {
    const enunciado = `Pregunta para eliminar ${randomUUID().slice(0, 6)}`;
    const creada = await admin().post(`/bancos/${altura.banco}/preguntas`, valida({ enunciado }));
    const id = creada.body.id as string;
    const r = await admin().delete(`/preguntas/${id}`);
    expect(r.status).toBe(204);
    const guardada = await bd.pregunta.findUniqueOrThrow({ where: { id } });
    expect(guardada.eliminado_en).not.toBeNull();
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { accion: 'pregunta.eliminar', entidad_id: id },
    });
    expect(auditoria).toMatchObject({ empresa_id: e.andina, usuario_id: e.usuarios.adminAndina });
    const lista = await admin().get(`/bancos/${altura.banco}/preguntas`);
    expect(lista.body.datos.map((p: { id: string }) => p.id)).not.toContain(id);
    expect((await admin().patch(`/preguntas/${id}`, { dificultad: 'facil' })).status).toBe(404);
    expect((await admin().delete(`/preguntas/${id}`)).status).toBe(404);
    expect(
      (await admin().post(`/bancos/${altura.banco}/preguntas`, valida({ enunciado }))).status,
    ).toBe(201);
  });

  it('aislamiento: el admin de otra empresa no edita ni borra preguntas de Andina (404)', async () => {
    const id = loto.preguntas[0] ?? '';
    const otro = como(e.usuarios.adminArequipa);
    expect((await otro.patch(`/preguntas/${id}`, { dificultad: 'dificil' })).status).toBe(404);
    expect((await otro.delete(`/preguntas/${id}`)).status).toBe(404);
    const p = await bd.pregunta.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ dificultad: 'facil', eliminado_en: null });
  });

  it('CP-BAN-14: la empresa no cambia el banco de un curso general (403) y el superadmin sí', async () => {
    const id = sst.preguntas[0] ?? '';
    const antes = await bd.pregunta.findUniqueOrThrow({
      where: { id },
      include: { alternativas: true },
    });
    const crear = await admin().post(`/bancos/${sst.banco}/preguntas`, valida());
    const editar = await admin().patch(`/preguntas/${id}`, {
      enunciado: 'Enunciado cambiado por la empresa',
    });
    const borrar = await admin().delete(`/preguntas/${id}`);
    const importar = await admin().subir(
      `/bancos/${sst.banco}/importaciones`,
      await libroConFilas([fila('Pregunta importada por la empresa')]),
      'banco.xlsx',
    );
    for (const r of [crear, editar, borrar, importar]) {
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
    }
    const despues = await bd.pregunta.findUniqueOrThrow({
      where: { id },
      include: { alternativas: true },
    });
    expect(despues).toEqual(antes);
    expect(await bd.importacionBanco.count({ where: { banco_id: sst.banco } })).toBe(0);

    const r = await superadmin().patch(`/preguntas/${id}`, {
      enunciado: 'Pregunta SST corregida por NOVIT',
    });
    expect(r.status).toBe(200);
    expect((await bd.pregunta.findUniqueOrThrow({ where: { id } })).enunciado).toBe(
      'Pregunta SST corregida por NOVIT',
    );
    expect((await superadmin().post(`/bancos/${sst.banco}/preguntas`, valida())).status).toBe(201);
  });

  // ── Importación (RN-BAN-08 a RN-BAN-11) ─────────────────────────────────────

  it('CP-BAN-04: descarga la plantilla oficial; sin banco.importar, 403', async () => {
    const r = await admin().descargar('/bancos/plantilla.xlsx');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('spreadsheetml');
    expect(r.headers['content-disposition']).toContain('plantilla-banco-preguntas.xlsx');
    expect((r.body as Buffer).equals(plantillaOficial())).toBe(true);
    expect((await como(e.usuarios.supervisorLima).get('/bancos/plantilla.xlsx')).status).toBe(403);
  });

  /** Sube el archivo, espera la validación en cola y devuelve la vista previa. */
  async function vistaPrevia(bancoId: string, filas: string[][]) {
    const subida = await admin().subir(
      `/bancos/${bancoId}/importaciones`,
      await libroConFilas(filas),
      'preguntas-loto.xlsx',
    );
    expect(subida.status).toBe(202);
    expect(subida.body).toMatchObject({
      estado: 'validando',
      banco_id: bancoId,
      archivo: 'preguntas-loto.xlsx',
    });
    await colas.esperarVacia();
    const r = await admin().get(`/importaciones/${subida.body.id as string}`);
    expect(r.status).toBe(200);
    return r.body as {
      id: string;
      estado: string;
      filas_total: number;
      filas_validas: number;
      filas_repetidas: number;
      filas_error: number;
      filas: { nro_fila: number; estado: string; motivo: string | null }[];
    };
  }

  /** 6 filas: 3 válidas, 1 repetida (ya está en el banco), fila 5 sin respuesta y 1 con tipo «Abierta». */
  const seisFilas = (s: string) => [
    fila(`¿Cuándo inspeccionas el casco? ${s}`),
    fila(`¿Cuándo inspeccionas los lentes? ${s}`),
    fila('¿Qué significa LOTO?'),
    fila(`¿Cuándo inspeccionas los guantes? ${s}`, { respuesta: '' }),
    fila(`¿Cuándo inspeccionas las botas? ${s}`),
    fila(`¿Cuándo inspeccionas el arnés? ${s}`, { tipo: 'Abierta' }),
  ];

  it('CP-BAN-05: importación con filas válidas, repetida y con error; se importan solo las 3 válidas', async () => {
    const s = randomUUID().slice(0, 6);
    const antes = await contar(loto.banco);
    const vista = await vistaPrevia(loto.banco, seisFilas(s));
    expect(vista).toMatchObject({
      estado: 'lista',
      filas_total: 6,
      filas_validas: 3,
      filas_repetidas: 1,
      filas_error: 2,
    });
    // RN-BAN-09: la vista previa no guarda preguntas.
    expect(await contar(loto.banco)).toBe(antes);
    expect(vista.filas.find((f) => f.nro_fila === 5)).toMatchObject({
      estado: 'error',
      motivo: 'falta la respuesta correcta (columna H)',
    });
    expect(vista.filas.find((f) => f.nro_fila === 7)?.motivo).toBe(
      'el tipo no está en la lista (columna A)',
    );
    expect(vista.filas.find((f) => f.nro_fila === 4)?.estado).toBe('repetida');

    const r = await admin().post(`/importaciones/${vista.id}/confirmar`, {
      politica_repetidas: 'omitir',
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      estado: 'importada',
      politica_repetidas: 'omitir',
      resumen: { importadas: 3, reemplazadas: 0, omitidas: 1 },
    });
    expect(await contar(loto.banco)).toBe(antes + 3);
    const importadas = await bd.pregunta.findMany({ where: { importacion_id: vista.id } });
    expect(importadas).toHaveLength(3);
    expect(importadas.every((p) => p.origen === 'importacion')).toBe(true);
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { accion: 'banco.importar', entidad_id: vista.id },
    });
    expect(auditoria?.empresa_id).toBe(e.andina);
  });

  it('CP-BAN-06: reemplazar repetidas: se importan 4 y la repetida sustituye a la original (RN-BAN-06)', async () => {
    const curso = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Bloqueo LOTO reemplazo',
      preguntas: [{ enunciado: '¿Qué significa LOTO?' }],
    });
    const original = curso.preguntas[0] ?? '';
    const vista = await vistaPrevia(curso.banco, seisFilas(randomUUID().slice(0, 6)));
    expect(vista.filas_repetidas).toBe(1);
    const r = await admin().post(`/importaciones/${vista.id}/confirmar`, {
      politica_repetidas: 'reemplazar',
    });
    expect(r.status).toBe(200);
    expect(r.body.resumen).toEqual({ importadas: 4, reemplazadas: 1, omitidas: 0 });
    const vieja = await bd.pregunta.findUniqueOrThrow({
      where: { id: original },
      include: { alternativas: true },
    });
    // La original queda en borrado lógico, con sus alternativas: los intentos rendidos no cambian.
    expect(vieja.eliminado_en).not.toBeNull();
    expect(vieja.alternativas).toHaveLength(3);
    const vigentes = await bd.pregunta.findMany({
      where: { banco_id: curso.banco, eliminado_en: null },
    });
    expect(vigentes).toHaveLength(4);
    expect(vigentes.find((p) => p.enunciado === '¿Qué significa LOTO?')?.origen).toBe(
      'importacion',
    );
  });

  it('CP-BAN-07: un Excel cualquiera → 422 «El archivo no usa la plantilla oficial…» e importación fallida', async () => {
    const curso = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Banco para archivo malo',
    });
    const libro = new ExcelJS.Workbook();
    libro.addWorksheet('Hoja1').addRow(['Pregunta', 'Respuesta']);
    const r = await admin().subir(
      `/bancos/${curso.banco}/importaciones`,
      Buffer.from(await libro.xlsx.writeBuffer()),
      'cualquiera.xlsx',
    );
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({
      codigo: 'VALIDACION',
      mensaje: 'El archivo no usa la plantilla oficial. Descárgala de nuevo.',
      fields: [
        {
          campo: 'archivo',
          codigo: 'RN-BAN-08',
          mensaje: 'El archivo no usa la plantilla oficial. Descárgala de nuevo.',
        },
      ],
    });
    const importacion = await bd.importacionBanco.findFirstOrThrow({
      where: { banco_id: curso.banco },
    });
    expect(importacion.estado).toBe('fallida');
    const detalle = await admin().get(`/importaciones/${importacion.id}`);
    expect(detalle.body).toMatchObject({
      estado: 'fallida',
      mensaje: 'El archivo no usa la plantilla oficial. Descárgala de nuevo.',
    });
    // Un PDF con extensión cambiada tampoco.
    const pdf = await admin().subir(
      `/bancos/${curso.banco}/importaciones`,
      Buffer.from('%PDF-1.4'),
      'banco.pdf',
    );
    expect(pdf.status).toBe(422);
  });

  it('CP-BAN-08: descargar filas con error: las 2 filas y la columna «Error»', async () => {
    const curso = await crearCursoConBanco(bd, { empresa: e.andina, titulo: 'Banco con errores' });
    const vista = await vistaPrevia(curso.banco, seisFilas(randomUUID().slice(0, 6)));
    expect(vista.filas_error).toBe(2);
    const r = await admin().descargar(`/importaciones/${vista.id}/errores.xlsx`);
    expect(r.status).toBe(200);
    const libro = await abrirLibro(r.body as Buffer);
    const hoja = libro?.getWorksheet('Preguntas');
    expect(hoja?.getCell('J1').text).toBe('Error');
    expect(hoja?.getCell('J2').text).toBe('falta la respuesta correcta (columna H)');
    expect(hoja?.getCell('J3').text).toBe('el tipo no está en la lista (columna A)');
    expect(hoja?.getCell('A4').text).toBe('');
  });

  it('CP-BAN-09: la hoja Ejemplo no se importa (2 filas en Preguntas → se leen 2, no 5)', async () => {
    const curso = await crearCursoConBanco(bd, { empresa: e.andina, titulo: 'Banco de dos filas' });
    const s = randomUUID().slice(0, 6);
    const vista = await vistaPrevia(curso.banco, [
      fila(`Primera pregunta ${s}`),
      fila(`Segunda pregunta ${s}`),
    ]);
    expect(vista).toMatchObject({ estado: 'lista', filas_total: 2, filas_validas: 2 });
  });

  it('RN-BAN-10: un enunciado repetido dentro del archivo es error de la segunda fila', async () => {
    const curso = await crearCursoConBanco(bd, {
      empresa: e.andina,
      titulo: 'Banco con repetidas',
    });
    const vista = await vistaPrevia(curso.banco, [
      fila('¿Cuándo se usa el arnés?'),
      fila('¿cuando se usa  el ARNÉS?'),
    ]);
    expect(vista.filas.map((f) => [f.estado, f.motivo])).toEqual([
      ['valida', null],
      ['error', 'el enunciado se repite en la fila 2 (columna C)'],
    ]);
  });

  it('RN-BAN-08: más de 500 filas, hoja vacía o más de 5 MB → 422 sin registrar importación', async () => {
    const curso = await crearCursoConBanco(bd, { empresa: e.andina, titulo: 'Banco con límites' });
    const muchas = Array.from({ length: 501 }, (_, i) => fila(`Pregunta del límite ${i + 1}`));
    const r = await admin().subir(
      `/bancos/${curso.banco}/importaciones`,
      await libroConFilas(muchas),
      'grande.xlsx',
    );
    expect(r.status).toBe(422);
    expect(r.body.error.mensaje).toBe('La plantilla admite hasta 500 preguntas por archivo.');
    const vacia = await admin().subir(
      `/bancos/${curso.banco}/importaciones`,
      plantillaOficial(),
      'vacia.xlsx',
    );
    expect(vacia.body.error.mensaje).toBe('La hoja Preguntas no tiene filas para importar.');
    const pesado = await admin().subir(
      `/bancos/${curso.banco}/importaciones`,
      Buffer.alloc(5 * 1024 * 1024 + 1),
      'pesado.xlsx',
    );
    expect(pesado.status).toBe(422);
    expect(pesado.body.error.mensaje).toBe('El archivo pasa de 5 MB.');
    expect(await bd.importacionBanco.count({ where: { banco_id: curso.banco } })).toBe(0);
  });

  it('08: solo lista → importada | cancelada; cualquier otra transición responde 409 TRANSICION_INVALIDA', async () => {
    const curso = await crearCursoConBanco(bd, { empresa: e.andina, titulo: 'Banco de estados' });
    const s = randomUUID().slice(0, 6);
    const una = await vistaPrevia(curso.banco, [fila(`Pregunta para cancelar ${s}`)]);
    const cancelada = await admin().post(`/importaciones/${una.id}/cancelar`);
    expect(cancelada.status).toBe(200);
    expect(cancelada.body.estado).toBe('cancelada');
    for (const accion of ['confirmar', 'cancelar']) {
      const r = await admin().post(`/importaciones/${una.id}/${accion}`, {});
      expect(r.status).toBe(409);
      expect(r.body.error).toEqual({
        codigo: 'TRANSICION_INVALIDA',
        mensaje: 'La importación no puede pasar a ese estado.',
      });
    }
    expect(await contar(curso.banco)).toBe(0);
    const otra = await vistaPrevia(curso.banco, [fila(`Pregunta para importar ${s}`)]);
    expect((await admin().post(`/importaciones/${otra.id}/confirmar`, {})).status).toBe(200);
    expect((await admin().post(`/importaciones/${otra.id}/confirmar`, {})).status).toBe(409);
    expect((await admin().post(`/importaciones/${otra.id}/cancelar`)).status).toBe(409);
    expect(await contar(curso.banco)).toBe(1);
  });

  it('Idempotency-Key: repetirla devuelve la misma importación; si no es UUID, 422', async () => {
    const curso = await crearCursoConBanco(bd, { empresa: e.andina, titulo: 'Banco idempotente' });
    const archivo = await libroConFilas([fila(`Pregunta idempotente ${randomUUID().slice(0, 6)}`)]);
    const clave = randomUUID();
    const r1 = await admin().subir(
      `/bancos/${curso.banco}/importaciones`,
      archivo,
      'a.xlsx',
      clave,
    );
    const r2 = await admin().subir(
      `/bancos/${curso.banco}/importaciones`,
      archivo,
      'a.xlsx',
      clave,
    );
    expect(r1.status).toBe(202);
    expect(r2.status).toBe(202);
    expect(r1.body.id).toBe(clave);
    expect(r2.body.id).toBe(clave);
    expect(await bd.importacionBanco.count({ where: { banco_id: curso.banco } })).toBe(1);
    const mala = await admin().subir(
      `/bancos/${curso.banco}/importaciones`,
      archivo,
      'a.xlsx',
      'no-es-uuid',
    );
    expect(mala.status).toBe(422);
    expect(campo(mala.body, 'Idempotency-Key')).toBe('La clave de idempotencia debe ser un UUID.');
    await colas.esperarVacia();
  });

  it('aislamiento: otra empresa no ve, confirma ni descarga la importación de Andina (404)', async () => {
    const curso = await crearCursoConBanco(bd, { empresa: e.andina, titulo: 'Banco privado' });
    const vista = await vistaPrevia(curso.banco, [
      fila(`Pregunta privada ${randomUUID().slice(0, 6)}`),
    ]);
    const otro = como(e.usuarios.adminArequipa);
    expect((await otro.get(`/importaciones/${vista.id}`)).status).toBe(404);
    expect((await otro.post(`/importaciones/${vista.id}/confirmar`, {})).status).toBe(404);
    expect((await otro.post(`/importaciones/${vista.id}/cancelar`)).status).toBe(404);
    expect((await otro.get(`/importaciones/${vista.id}/errores.xlsx`)).status).toBe(404);
    expect((await como(e.usuarios.supervisorLima).get(`/importaciones/${vista.id}`)).status).toBe(
      403,
    );
  });

  it('el superadmin importa al banco del catálogo general (la cola usa el nivel «todo»)', async () => {
    const curso = await crearCursoConBanco(bd, {
      empresa: null,
      titulo: 'Banco general importado',
    });
    const subida = await superadmin().subir(
      `/bancos/${curso.banco}/importaciones`,
      await libroConFilas([fila(`Pregunta general ${randomUUID().slice(0, 6)}`)]),
      'general.xlsx',
    );
    expect(subida.status).toBe(202);
    await colas.esperarVacia();
    const r = await superadmin().post(`/importaciones/${subida.body.id as string}/confirmar`, {});
    expect(r.status).toBe(200);
    expect(await contar(curso.banco)).toBe(1);
  });

  it('#149: si la cola falla, la importación y su archivo se deshacen y no queda «validando»', async () => {
    const curso = await crearCursoConBanco(bd, { empresa: e.andina, titulo: 'Banco sin cola' });
    const espia = vi.spyOn(colas, 'encolar').mockRejectedValueOnce(new Error('cola caída'));
    try {
      const r = await admin().subir(
        `/bancos/${curso.banco}/importaciones`,
        await libroConFilas([fila(`Pregunta sin cola ${randomUUID().slice(0, 6)}`)]),
        'sin-cola.xlsx',
      );
      expect(r.status).toBe(500);
    } finally {
      espia.mockRestore();
    }
    expect(await bd.importacionBanco.count({ where: { banco_id: curso.banco } })).toBe(0);
  });

  it('RN-BAN-10 (JOB): si el archivo ya no se puede leer, la importación pasa a «fallida»', async () => {
    const curso = await crearCursoConBanco(bd, { empresa: e.andina, titulo: 'Banco sin archivo' });
    const importacion = await bd.importacionBanco.create({
      data: {
        banco_id: curso.banco,
        usuario_id: e.usuarios.adminAndina,
        archivo_key: `importaciones-banco/${randomUUID()}/no-existe.xlsx`,
        estado: 'validando',
        politica_repetidas: 'omitir',
      },
    });
    await app.get(ImportacionesBancoService).procesar({ id: importacion.id });
    const r = await admin().get(`/importaciones/${importacion.id}`);
    expect(r.body).toMatchObject({ estado: 'fallida', filas: [] });
  });
});
