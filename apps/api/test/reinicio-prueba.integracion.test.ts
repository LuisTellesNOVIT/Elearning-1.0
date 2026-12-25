import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type { Configuracion } from '../src/configuracion/configuracion.js';
import { permiteReinicioPrueba } from '../src/matricula/permite-reinicio.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// T-151 (#586, RN-PRO-11): «Volver a empezar (solo pruebas)».

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';

describe('T-151 · POST /me/matriculas/reinicio (RN-PRO-11)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let config: Configuracion;
  let categoria: string;
  let n = 0;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Seguridad');
    config = configuracionDePrueba({ DATABASE_URL: url });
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

  const reiniciar = (quien: string, curso_id: string, extra: object = {}) =>
    request(servidor)
      .post('/v1/me/matriculas/reinicio')
      .set(CABECERA_USUARIO_PRUEBA, quien)
      .send({ curso_id, ...extra });
  const detalle = async (quien: string, id: string) =>
    (await request(servidor).get(`/v1/cursos/${id}`).set(CABECERA_USUARIO_PRUEBA, quien)).body as {
      puede_reiniciar: boolean;
      mi_matricula: { estado: string; avance_pct: number } | null;
    };
  const curso = (extra: Partial<Parameters<typeof crearCurso>[1]> = {}) => {
    n += 1;
    return crearCurso(bd, { categoria, titulo: `Reinicio ${n} ${e.sufijo}`, ...extra });
  };
  const matricula = (id: string) => bd.matricula.findUniqueOrThrow({ where: { id } });

  it('aprobado: cierra la matrícula, revoca el certificado y abre otra en 0 %, sin borrar nada', async () => {
    const c = await curso();
    const rosa = e.usuarios.rosaLima;
    const anterior = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: rosa,
      curso: c.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 18,
    });
    const certificado = await bd.certificado.create({
      data: {
        empresa_id: e.andina,
        matricula_id: anterior,
        usuario_id: rosa,
        curso_id: c.id,
        codigo: `FS-${c.codigo}-2026-${String(randomInt(10_000_000, 99_999_999))}`,
        nota: 18,
        emitido_en: new Date('2026-12-01'),
        vence_en: new Date('2027-12-01'),
        estado: 'vigente',
        pdf_key: 'certificados/prueba.pdf',
        hash_verificacion: 'a'.repeat(64),
      },
    });
    expect(await detalle(rosa, c.id)).toMatchObject({
      puede_reiniciar: true,
      mi_matricula: { estado: 'aprobado' },
    });

    const r = await reiniciar(rosa, c.id);
    expect(r.status).toBe(201);
    const { id } = r.body as { id: string };
    expect(id).not.toBe(anterior);
    expect((await matricula(anterior)).estado).toBe('cerrado');
    expect(await matricula(id)).toMatchObject({
      estado: 'no_iniciado',
      intentos_usados: 0,
      nota_final: null,
      origen: 'admin',
    });
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: certificado.id } })).estado).toBe(
      'revocado',
    );
    expect((await detalle(rosa, c.id)).mi_matricula).toMatchObject({
      estado: 'no_iniciado',
      avance_pct: 0,
    });
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { accion: 'matricula.reinicio_prueba', entidad_id: id },
    });
    expect(auditoria).not.toBeNull();
  });

  it('anula el intento abierto, y dos pulsaciones a la vez dejan una sola matrícula abierta', async () => {
    const c = await curso({ evaluacion: {} });
    const rosa = e.usuarios.rosaLima;
    const anterior = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: rosa,
      curso: c.id,
      estado: 'completado',
      avance: 100,
      origen: 'ruta',
    });
    const intento = await bd.intento.create({
      data: {
        evaluacion_id: c.evaluacion ?? '',
        matricula_id: anterior,
        nro: 1,
        preguntas_sorteadas: [],
        estado: 'en_curso',
        iniciado_en: new Date(),
      },
    });
    const dos = await Promise.all([reiniciar(rosa, c.id), reiniciar(rosa, c.id)]);
    for (const r of dos) expect([201, 409]).toContain(r.status);
    expect(dos.some((r) => r.status === 201)).toBe(true);
    const abiertas = await bd.matricula.findMany({
      where: { usuario_id: rosa, curso_id: c.id, estado: { not: 'cerrado' } },
    });
    expect(abiertas).toHaveLength(1);
    expect(abiertas[0]).toMatchObject({ estado: 'no_iniciado', origen: 'ruta' });
    expect((await bd.intento.findUniqueOrThrow({ where: { id: intento.id } })).estado).toBe(
      'anulado',
    );
  });

  it.each(['aprobado', 'desaprobado'] as const)(
    'T-157 · «Volver a rendir» desde %s: conserva las lecciones y habilita la evaluación',
    async (estado) => {
      const c = await curso({ evaluacion: {}, modulos: [2] });
      const rosa = e.usuarios.rosaLima;
      const anterior = await crearMatricula(bd, {
        empresa: e.andina,
        usuario: rosa,
        curso: c.id,
        estado,
        avance: 100,
      });
      const lecciones = await bd.leccion.findMany({ where: { modulo: { curso_id: c.id } } });
      expect(lecciones.length).toBeGreaterThan(0);
      await bd.progresoLeccion.createMany({
        data: lecciones.map((l) => ({
          matricula_id: anterior,
          leccion_id: l.id,
          estado: 'completada' as const,
          completada_en: new Date(),
        })),
      });
      const r = await reiniciar(rosa, c.id, { conservar_avance: true });
      expect(r.status).toBe(201);
      const { id } = r.body as { id: string };
      expect((await matricula(anterior)).estado).toBe('cerrado');
      const nueva = await matricula(id);
      expect(nueva).toMatchObject({ estado: 'completado', intentos_usados: 0, nota_final: null });
      expect(Number(nueva.avance_pct)).toBe(100);
      expect(await bd.progresoLeccion.count({ where: { matricula_id: id } })).toBe(
        lecciones.length,
      );
      expect((await reiniciar(rosa, c.id, { conservar_avance: 'sí' })).status).toBe(422);
    },
  );

  it('T-157 · con el curso a medias conserva el avance y no habilita la evaluación', async () => {
    const c = await curso();
    const rosa = e.usuarios.rosaLima;
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: rosa,
      curso: c.id,
      estado: 'en_curso',
      avance: 50,
    });
    const r = await reiniciar(rosa, c.id, { conservar_avance: true });
    const nueva = await matricula((r.body as { id: string }).id);
    expect(nueva.estado).not.toBe('completado');
    expect(Number(nueva.avance_pct)).toBe(50);
  });

  it('T-162 · RN-RUT-04: el curso reiniciado queda sin candado y reiniciar el previo no cierra el siguiente', async () => {
    const [previo, siguiente] = [await curso(), await curso({ modulos: [1] })];
    const rosa = e.usuarios.rosaLima;
    await bd.ruta.create({
      data: {
        empresa_id: e.andina,
        nombre: `Reinicio ${e.sufijo}`,
        estado: 'activa',
        cursos: {
          create: [
            { curso_id: previo.id, orden: 1 },
            { curso_id: siguiente.id, orden: 2, prerrequisito_curso_id: previo.id },
          ],
        },
        asignaciones: { create: { tipo: 'usuario', objetivo_id: rosa } },
      },
    });
    const candado = async () =>
      (
        (
          await request(servidor)
            .get(`/v1/cursos/${siguiente.id}`)
            .set(CABECERA_USUARIO_PRUEBA, rosa)
        ).body as { bloqueo: { bloqueado: boolean } }
      ).bloqueo.bloqueado;
    const leccion = await bd.leccion.findFirstOrThrow({
      where: { modulo: { curso_id: siguiente.id } },
    });
    const abrir = async () =>
      (
        await request(servidor)
          .get(`/v1/lecciones/${leccion.id}/reproducir`)
          .set(CABECERA_USUARIO_PRUEBA, rosa)
      ).status;
    const base = { empresa: e.andina, usuario: rosa };
    await crearMatricula(bd, { ...base, curso: siguiente.id, estado: 'no_iniciado' });
    expect(await candado()).toBe(true);
    expect(await abrir()).toBe(409);

    // Con el previo aprobado se abre, y reiniciar el previo no lo vuelve a cerrar.
    await crearMatricula(bd, {
      ...base,
      curso: previo.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 18,
    });
    expect(await candado()).toBe(false);
    expect((await reiniciar(rosa, previo.id)).status).toBe(201);
    expect(await candado()).toBe(false);

    // Sin el previo aprobado, «Volver a empezar» abre el curso.
    await bd.matricula.updateMany({
      where: { usuario_id: rosa, curso_id: previo.id },
      data: { nota_final: null },
    });
    expect(await candado()).toBe(true);
    expect((await reiniciar(rosa, siguiente.id)).status).toBe(201);
    expect(await candado()).toBe(false);
    expect(await abrir()).toBe(200);

    // En producción el candado se mantiene.
    const editable = config as { APP_ENTORNO?: string };
    const entorno = editable.APP_ENTORNO;
    editable.APP_ENTORNO = 'produccion';
    try {
      expect(await candado()).toBe(true);
      expect(await abrir()).toBe(409);
    } finally {
      editable.APP_ENTORNO = entorno;
    }
  });

  it('solo lo propio: sin matrícula del curso responde 404 y no toca la de otro', async () => {
    const c = await curso();
    const deRosa = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: e.usuarios.rosaLima,
      curso: c.id,
      estado: 'en_curso',
      avance: 50,
    });
    expect((await detalle(e.usuarios.elenaCallao, c.id)).puede_reiniciar).toBe(false);
    expect((await reiniciar(e.usuarios.elenaCallao, c.id)).status).toBe(404);
    expect((await matricula(deRosa)).estado).toBe('en_curso');
    expect((await reiniciar(e.usuarios.adminFeSeguros, c.id)).status).toBe(403);
    expect((await reiniciar(e.usuarios.rosaLima, 'x')).status).toBe(422);
  });

  it('en producción no existe: ni se ofrece ni responde', async () => {
    const c = await curso();
    const m = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: e.usuarios.rosaLima,
      curso: c.id,
      estado: 'en_curso',
      avance: 50,
    });
    const editable = config as { APP_ENTORNO?: string };
    const previo = editable.APP_ENTORNO;
    editable.APP_ENTORNO = 'produccion';
    try {
      expect((await detalle(e.usuarios.rosaLima, c.id)).puede_reiniciar).toBe(false);
      expect((await reiniciar(e.usuarios.rosaLima, c.id)).status).toBe(404);
      expect((await matricula(m)).estado).toBe('en_curso');
    } finally {
      editable.APP_ENTORNO = previo;
    }
    expect(permiteReinicioPrueba({ APP_ENTORNO: 'pruebas' })).toBe(true);
    expect(permiteReinicioPrueba({ APP_ENTORNO: 'produccion' })).toBe(false);
  });
});
