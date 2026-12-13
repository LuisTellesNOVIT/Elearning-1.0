import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { MENSAJES_MATRICULA } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// T-26 (#233): POST /matriculas, la matrícula por la empresa (propuesta de P-82, #160), contra
// PostgreSQL real con la RLS de #52 y la API como novit_api (#142). Cubre RN-PRO-01, RN-RUT-03,
// RN-EVA-04, RN-CUR-04, RN-CUR-05, RN-USR-06 y RN-SEG-08, los casos CP-PRO-07 y CP-PRO-12 y la
// parte de CP-CUR-05 que matricula a otro trabajador en un curso archivado.

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface Resultado {
  creadas: number;
  matriculas: { id: string; usuario_id: string }[];
  omitidas: { usuario_id: string; nombre: string; regla: string; motivo: string }[];
}

describe('T-26 · Matrícula por la empresa: POST /matriculas (#233, P-82 #160)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let rolTrabajador: string;
  let n = 0;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Seguridad');
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
    // RN-EVA-04: cada empresa con su nota mínima para los cursos del catálogo general.
    await bd.empresa.update({ where: { id: e.andina }, data: { nota_minima: 13 } });
    await bd.empresa.update({ where: { id: e.arequipa }, data: { nota_minima: 15 } });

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

  const matricular = (quien: string | null, cuerpo: object) => {
    const r = request(servidor).post('/v1/matriculas');
    return (quien === null ? r : r.set(CABECERA_USUARIO_PRUEBA, quien)).send(cuerpo);
  };

  const curso = (extra: Partial<Parameters<typeof crearCurso>[1]> = {}): Promise<CursoCreado> => {
    n += 1;
    return crearCurso(bd, { categoria, titulo: `Curso ${n} ${e.sufijo}`, ...extra });
  };

  /** Trabajador de Andina (Planta Lima, Soldador) con el rol trabajador. */
  const trabajador = async (
    nombres: string,
    paterno: string,
    d: { empresa?: string; estado?: 'activo' | 'inactivo' | 'pre_matriculado'; rol?: boolean } = {},
  ) => {
    const empresa = d.empresa ?? e.andina;
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        sede_id: empresa === e.andina ? e.sedes.lima : e.sedes.cayma,
        puesto_id: empresa === e.andina ? e.puestos.soldador : e.puestos.soldadorArequipa,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: paterno,
        estado: d.estado ?? 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    if (d.rol !== false) {
      await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    }
    return u.id;
  };

  const matriculasDe = (usuario: string, cursoId: string) =>
    bd.matricula.findMany({
      where: { usuario_id: usuario, curso_id: cursoId },
      orderBy: { creado_en: 'asc' },
    });

  // ── Sesión, roles y permisos ────────────────────────────────────────────────

  it('sin sesión responde 401; sin matricula.gestionar, 403 (trabajador, supervisor y admin de aseguradora)', async () => {
    const c = await curso();
    const cuerpo = { curso_id: c.id, usuario_ids: [e.usuarios.rosaLima] };
    expect((await matricular(null, cuerpo)).status).toBe(401);
    for (const quien of [
      e.usuarios.rosaLima,
      e.usuarios.supervisorLima,
      e.usuarios.adminFeSeguros,
    ]) {
      const r = await matricular(quien, cuerpo);
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
    }
    expect(await matriculasDe(e.usuarios.rosaLima, c.id)).toHaveLength(0);
  });

  it('valida el envío: identificadores, de 1 a 1,000 trabajadores y la fecha límite (422)', async () => {
    const c = await curso();
    const campos = async (cuerpo: object) => {
      const r = await matricular(e.usuarios.adminAndina, cuerpo);
      expect(r.status).toBe(422);
      expect(r.body.error.codigo).toBe('VALIDACION');
      return (r.body.error.fields as { campo: string; mensaje: string }[]).map((f) => [
        f.campo,
        f.mensaje,
      ]);
    };
    expect(await campos({ curso_id: c.id, usuario_ids: [] })).toEqual([
      ['usuario_ids', 'Elige al menos un trabajador.'],
    ]);
    const mil = Array.from({ length: 1001 }, () => crypto.randomUUID());
    expect(await campos({ curso_id: c.id, usuario_ids: mil })).toEqual([
      ['usuario_ids', 'Puedes matricular hasta 1,000 trabajadores por envío.'],
    ]);
    expect(await campos({ curso_id: 'x', usuario_ids: ['y'] })).toEqual(
      expect.arrayContaining([['curso_id', 'Debe ser un identificador válido.']]),
    );
    for (const fecha of ['31/01/2027', '2027-02-30']) {
      expect(
        await campos({ curso_id: c.id, usuario_ids: [e.usuarios.rosaLima], fecha_limite: fecha }),
      ).toEqual([['fecha_limite', 'Escribe una fecha válida (AAAA-MM-DD).']]);
    }
  });

  // ── Creación: origen, estado, nota mínima y versión ────────────────────────────

  it('RN-EVA-04 y RN-CUR-05: crea en no_iniciado con origen admin, la nota mínima de la empresa, la versión del curso y la fecha límite', async () => {
    const general = await curso({ obligatorio: true, version: 3 });
    const juan = await trabajador('Juan', 'Pérez');
    const pre = await trabajador('Norma', 'Quispe', { estado: 'pre_matriculado' });
    const r = await matricular(e.usuarios.adminAndina, {
      curso_id: general.id,
      usuario_ids: [juan, pre, juan],
      fecha_limite: '2027-01-31',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const cuerpo = r.body as Resultado;
    expect(cuerpo.creadas).toBe(2);
    expect(cuerpo.omitidas).toEqual([]);
    for (const usuario of [juan, pre]) {
      const [m] = await matriculasDe(usuario, general.id);
      expect(m).toMatchObject({
        empresa_id: e.andina,
        origen: 'admin',
        estado: 'no_iniciado',
        version_curso: 3,
        intentos_usados: 0,
      });
      expect(Number(m?.nota_minima)).toBe(13);
      expect(Number(m?.avance_pct)).toBe(0);
      expect(m?.fecha_limite?.toISOString()).toBe('2027-01-31T00:00:00.000Z');
      expect(cuerpo.matriculas).toContainEqual({ id: m?.id, usuario_id: usuario });
    }
    // En Mis cursos del trabajador aparece como obligatorio asignado por la empresa (#154).
    const mis = await request(servidor).get('/v1/me/matriculas').set(CABECERA_USUARIO_PRUEBA, juan);
    const fila = (
      mis.body.datos as { curso: { id: string }; obligatorio: boolean; origen: string }[]
    ).find((d) => d.curso.id === general.id);
    expect(fila).toMatchObject({ obligatorio: true, origen: 'admin' });
  });

  it('RN-EVA-04: en un curso propio copia la nota mínima de su evaluación', async () => {
    const propio = await curso({ empresa: e.andina, evaluacion: { nota_minima: 16 } });
    const juan = await trabajador('Juan', 'Quispe');
    const r = await matricular(e.usuarios.adminAndina, {
      curso_id: propio.id,
      usuario_ids: [juan],
    });
    expect(r.status).toBe(201);
    const [m] = await matriculasDe(juan, propio.id);
    expect(Number(m?.nota_minima)).toBe(16);
    expect(m?.fecha_limite).toBeNull();
  });

  // ── CP-PRO-07 · Una sola matrícula activa por curso (RN-PRO-01) ───────────────

  it('CP-PRO-07: matricular otra vez a quien la tiene en curso responde 409 y la cerrada convive con una nueva', async () => {
    const sst = await curso({ obligatorio: true });
    const juan = await trabajador('Juan', 'Pérez');
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: juan,
      curso: sst.id,
      estado: 'en_curso',
      avance: 40,
    });
    const primera = await matricular(e.usuarios.adminAndina, {
      curso_id: sst.id,
      usuario_ids: [juan],
    });
    expect(primera.status).toBe(409);
    expect(primera.body.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Ya está matriculado en este curso.',
    });
    expect((await matriculasDe(juan, sst.id)).map((m) => m.estado)).toEqual(['en_curso']);

    const elena = await trabajador('Elena', 'Ccori');
    const cerrada = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: elena,
      curso: sst.id,
      estado: 'cerrado',
      avance: 35,
    });
    const segunda = await matricular(e.usuarios.adminAndina, {
      curso_id: sst.id,
      usuario_ids: [elena],
    });
    expect(segunda.status).toBe(201);
    expect((await matriculasDe(elena, sst.id)).map((m) => [m.id === cerrada, m.estado])).toEqual([
      [true, 'cerrado'],
      [false, 'no_iniciado'],
    ]);
  });

  it('RN-PRO-01: dos envíos a la vez para la misma persona crean una sola matrícula', async () => {
    const c = await curso();
    const juan = await trabajador('Juan', 'Rivas');
    const respuestas = await Promise.all(
      [1, 2, 3].map(() =>
        matricular(e.usuarios.adminAndina, { curso_id: c.id, usuario_ids: [juan] }),
      ),
    );
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await matriculasDe(juan, c.id)).toHaveLength(1);
  });

  it('RN-RUT-03: con una sola persona que lo aprobó y sigue vigente responde 409', async () => {
    const c = await curso();
    const juan = await trabajador('Juan', 'Soto');
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: juan,
      curso: c.id,
      estado: 'aprobado',
      nota_final: 17,
    });
    const r = await matricular(e.usuarios.adminAndina, { curso_id: c.id, usuario_ids: [juan] });
    expect(r.status).toBe(409);
    expect(r.body.error.mensaje).toBe('Ya aprobó este curso y sigue vigente.');
  });

  // ── CP-PRO-12 · Lote de matrículas con repetidos (decisión #104) ──────────────

  it('CP-PRO-12: de 200 trabajadores, crea 198 y omite con nombre y motivo al que la tiene en curso y al que la aprobó', async () => {
    const epp = await curso({ titulo: `Uso correcto de EPP ${e.sufijo}`, obligatorio: true });
    const dnis = new Set<string>();
    while (dnis.size < 200) dnis.add(String(randomInt(10_000_000, 99_999_999)));
    const lote = [...dnis].map((dni, i) => ({
      empresa_id: e.andina,
      sede_id: e.sedes.lima,
      puesto_id: e.puestos.soldador,
      tipo_documento: 'dni' as const,
      nro_documento: dni,
      nombres: `Trabajador ${String(i + 1).padStart(3, '0')}`,
      apellido_paterno: 'Lote',
      apellido_materno: e.sufijo,
      estado: 'activo' as const,
      origen: 'importacion' as const,
      debe_cambiar_password: false,
    }));
    const usuarios = await bd.usuario.createManyAndReturn({ data: lote, select: { id: true } });
    await bd.usuarioRol.createMany({
      data: usuarios.map((u) => ({ usuario_id: u.id, rol_id: rolTrabajador })),
    });
    const ids = usuarios.map((u) => u.id);
    const [enCurso, aprobado] = [ids[10] as string, ids[20] as string];
    const previa = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: enCurso,
      curso: epp.id,
      estado: 'en_curso',
      avance: 30,
    });
    const aprobada = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: aprobado,
      curso: epp.id,
      estado: 'aprobado',
      nota_final: 18,
    });

    const r = await matricular(e.usuarios.adminAndina, { curso_id: epp.id, usuario_ids: ids });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const cuerpo = r.body as Resultado;
    expect(cuerpo.creadas).toBe(198);
    expect(cuerpo.matriculas).toHaveLength(198);
    expect(cuerpo.omitidas).toEqual([
      {
        usuario_id: enCurso,
        nombre: `Trabajador 011 Lote ${e.sufijo}`,
        regla: 'RN-PRO-01',
        motivo: 'Ya está matriculado en este curso.',
      },
      {
        usuario_id: aprobado,
        nombre: `Trabajador 021 Lote ${e.sufijo}`,
        regla: 'RN-RUT-03',
        motivo: 'Ya aprobó este curso y sigue vigente.',
      },
    ]);
    expect(await bd.matricula.count({ where: { curso_id: epp.id, origen: 'admin' } })).toBe(200);
    expect((await matriculasDe(enCurso, epp.id)).map((m) => [m.id, m.estado])).toEqual([
      [previa, 'en_curso'],
    ]);
    expect((await matriculasDe(aprobado, epp.id)).map((m) => [m.id, m.estado])).toEqual([
      [aprobada, 'aprobado'],
    ]);
  });

  it('en un lote omite al trabajador de baja (RN-USR-06) y a quien no tiene el rol trabajador; con una sola persona, 409', async () => {
    const c = await curso();
    const baja = await trabajador('Carlos', 'Ramos', { estado: 'inactivo' });
    const sinRol = await trabajador('Luis', 'Rojas', { rol: false });
    const juan = await trabajador('Juan', 'Mendoza');
    const r = await matricular(e.usuarios.adminAndina, {
      curso_id: c.id,
      usuario_ids: [baja, sinRol, juan],
    });
    expect(r.status).toBe(201);
    const cuerpo = r.body as Resultado;
    expect(cuerpo.creadas).toBe(1);
    expect(cuerpo.omitidas.map((o) => [o.nombre, o.regla, o.motivo])).toEqual([
      ['Carlos Ramos', 'RN-USR-06', 'Está dado de baja.'],
      ['Luis Rojas', 'ROL_TRABAJADOR', 'No tiene el rol de trabajador.'],
    ]);
    const sola = await matricular(e.usuarios.adminAndina, { curso_id: c.id, usuario_ids: [baja] });
    expect(sola.status).toBe(409);
    expect(sola.body.error.mensaje).toBe('Está dado de baja.');
  });

  // ── RN-CUR-04 (CP-CUR-05): solo un curso publicado admite matrículas ──────────

  it('CP-CUR-05: un curso archivado rechaza la matrícula nueva con 409; uno en borrador, también', async () => {
    const archivado = await curso({ empresa: e.andina, estado: 'archivado' });
    const borrador = await curso({ empresa: e.andina, estado: 'borrador' });
    const juan = await trabajador('Juan', 'Paredes');
    const elena = await trabajador('Elena', 'Paredes');
    const r = await matricular(e.usuarios.adminAndina, {
      curso_id: archivado.id,
      usuario_ids: [juan, elena],
    });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_MATRICULA.archivado,
    });
    const b = await matricular(e.usuarios.adminAndina, {
      curso_id: borrador.id,
      usuario_ids: [juan],
    });
    expect(b.status).toBe(409);
    expect(b.body.error.mensaje).toBe('Publica el curso antes de matricular.');
    expect(await bd.matricula.count({ where: { usuario_id: { in: [juan, elena] } } })).toBe(0);
  });

  // ── RN-SEG-08: aislamiento por empresa ───────────────────────────────────────

  it('RN-SEG-08: el admin de empresa no matricula a trabajadores ni en cursos de otra empresa (404) y no crea nada', async () => {
    const general = await curso();
    const deArequipa = await curso({ empresa: e.arequipa });
    const deAndina = await curso({ empresa: e.andina });
    const juan = await trabajador('Juan', 'Huamán');
    const jose = e.usuarios.joseArequipa;

    const casos: [string, object][] = [
      // Trabajador de otra empresa, solo o dentro de un lote.
      [e.usuarios.adminAndina, { curso_id: general.id, usuario_ids: [jose] }],
      [e.usuarios.adminAndina, { curso_id: general.id, usuario_ids: [juan, jose] }],
      // Curso propio de otra empresa.
      [e.usuarios.adminAndina, { curso_id: deArequipa.id, usuario_ids: [juan] }],
      [e.usuarios.adminArequipa, { curso_id: deAndina.id, usuario_ids: [jose] }],
      // Inexistentes.
      [e.usuarios.adminAndina, { curso_id: crypto.randomUUID(), usuario_ids: [juan] }],
      [e.usuarios.adminAndina, { curso_id: general.id, usuario_ids: [crypto.randomUUID()] }],
    ];
    for (const [quien, cuerpo] of casos) {
      const r = await matricular(quien, cuerpo);
      expect(r.status, JSON.stringify(cuerpo)).toBe(404);
      expect(r.body.error).toMatchObject({
        codigo: 'NO_ENCONTRADO',
        mensaje: 'El recurso no existe.',
      });
    }
    expect(await bd.matricula.count({ where: { usuario_id: { in: [juan, jose] } } })).toBe(0);
  });

  it('RN-SEG-08: el superadmin matricula a trabajadores de varias empresas en un curso general, cada uno con la nota mínima de su empresa', async () => {
    const general = await curso();
    const juan = await trabajador('Juan', 'Flores');
    const jose = await trabajador('José', 'Condori', { empresa: e.arequipa });
    const r = await matricular(e.usuarios.superadmin, {
      curso_id: general.id,
      usuario_ids: [juan, jose],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect((r.body as Resultado).creadas).toBe(2);
    const [mJuan] = await matriculasDe(juan, general.id);
    const [mJose] = await matriculasDe(jose, general.id);
    expect([mJuan?.empresa_id, Number(mJuan?.nota_minima)]).toEqual([e.andina, 13]);
    expect([mJose?.empresa_id, Number(mJose?.nota_minima)]).toEqual([e.arequipa, 15]);

    // En un curso propio, solo los trabajadores de esa empresa.
    const deAndina = await curso({ empresa: e.andina });
    const fuera = await matricular(e.usuarios.superadmin, {
      curso_id: deAndina.id,
      usuario_ids: [jose],
    });
    expect(fuera.status).toBe(404);
  });

  it('GET /cursos/{id}/matriculas devuelve el estado del curso y su empresa para el botón «Matricular trabajadores»', async () => {
    const propio = await curso({ empresa: e.andina });
    const r = await request(servidor)
      .get(`/v1/cursos/${propio.id}/matriculas`)
      .set(CABECERA_USUARIO_PRUEBA, e.usuarios.adminAndina);
    expect(r.status).toBe(200);
    expect(r.body.curso).toMatchObject({ estado: 'publicado', empresa_id: e.andina });
  });
});
