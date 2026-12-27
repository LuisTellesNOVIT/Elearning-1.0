import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { MENSAJE_PRERREQUISITO_INVALIDO, MENSAJES_RUTA } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import {
  MatriculaRutasService,
  TEMA_MATRICULA_RUTAS,
} from '../src/rutas/matricula-rutas.service.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { claveDeMarca } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-A07 (#80): rutas de aprendizaje del lado admin contra PostgreSQL real, con la RLS de #52 y la
// API como novit_api (#142). Cubre RN-RUT-01 a RN-RUT-04, RN-PRO-01, RN-PRO-10 y los casos
// CP-RUT-01 a CP-RUT-11, con las respuestas de P-109 (#208), P-110 (#209), P-111 (#210) y la
// propuesta de P-143 (#276).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface Ruta {
  id: string;
  estado: string;
  cursos: { curso_id: string; orden: number; prerrequisito_curso_id: string | null }[];
}

interface Asignacion {
  id: string;
  tipo: string;
  objetivo: { id: string; nombre: string };
  plazo_dias: number | null;
  proceso: string;
  matriculas_creadas: number;
  matriculas_omitidas: number;
  omitidas: { usuario_id: string; nombre: string; curso: string; regla: string; motivo: string }[];
}

describe('HU-A07 · Rutas de aprendizaje (#80)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let colas: ColasMemoria;
  let categoria: string;
  let rolTrabajador: string;
  let n = 0;

  /** T-173 (#626): el superadmin trabaja con una compañía a la vez. */
  let marca: string;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    marca = await claveDeMarca(bd, e.feseguros);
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
    colas = app.get<ColasMemoria>(SERVICIO_COLAS);
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (quien: string | null) => {
    const con = (r: request.Test) =>
      quien === null
        ? r
        : r.set({
            [CABECERA_USUARIO_PRUEBA]: quien,
            ...(quien === e.usuarios.superadmin ? { 'X-Marca': marca } : {}),
          });
    return {
      get: (ruta: string) => con(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo: object = {}) =>
        con(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo: object) =>
        con(request(servidor).patch(`/v1${ruta}`)).send(cuerpo),
      put: (ruta: string, cuerpo: object) => con(request(servidor).put(`/v1${ruta}`)).send(cuerpo),
      delete: (ruta: string) => con(request(servidor).delete(`/v1${ruta}`)),
    };
  };
  const maria = () => como(e.usuarios.adminAndina);

  const curso = (extra: Partial<Parameters<typeof crearCurso>[1]> = {}): Promise<CursoCreado> => {
    n += 1;
    return crearCurso(bd, { categoria, titulo: `Curso ${String(n)} ${e.sufijo}`, ...extra });
  };

  const puesto = async (nombre: string, empresa = e.andina) =>
    (
      await bd.puesto.create({
        data: {
          empresa_id: empresa,
          nombre: `${nombre} ${String(++n)}`,
          nivel: 'operativo',
          alto_riesgo: true,
        },
      })
    ).id;

  /** Trabajador de Andina con el rol trabajador, en el puesto, la sede y el área indicados. */
  const trabajador = async (
    nombres: string,
    d: {
      puesto: string;
      sede?: string;
      area?: string | null;
      estado?: 'activo' | 'inactivo' | 'pre_matriculado' | 'invitado' | 'bloqueado';
      empresa?: string;
      rol?: boolean;
    },
  ) => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: d.empresa ?? e.andina,
        sede_id: d.sede ?? e.sedes.lima,
        area_id: d.area ?? null,
        puesto_id: d.puesto,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: 'Prueba',
        apellido_materno: e.sufijo,
        celular: `+519${String(randomInt(10_000_000, 99_999_999))}`,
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

  const cursosDe = (...ids: string[]) => ids.map((curso_id) => ({ curso_id }));

  /** Ruta de Andina activa con los cursos (y prerrequisitos) indicados. */
  const rutaActiva = async (
    cursos: { curso_id: string; prerrequisito_curso_id?: string | null }[],
  ): Promise<Ruta> => {
    const r = await maria().post('/rutas', { nombre: `Inducción ${String(++n)}`, cursos });
    expect(r.status).toBe(201);
    const a = await maria().patch(`/rutas/${r.body.id as string}`, { estado: 'activa' });
    expect(a.status).toBe(200);
    return a.body as Ruta;
  };

  const asignar = async (ruta: string, cuerpo: object) => {
    const r = await maria().post(`/rutas/${ruta}/asignaciones`, cuerpo);
    await colas.esperarVacia();
    return r;
  };

  const matriculas = (usuarios: string[]) =>
    bd.matricula.findMany({
      where: { usuario_id: { in: usuarios } },
      select: { usuario_id: true, curso_id: true, origen: true, estado: true, fecha_limite: true },
    });

  const asignacionesDe = async (ruta: string): Promise<Asignacion[]> => {
    const r = await maria().get(`/rutas/${ruta}/asignaciones`);
    expect(r.status).toBe(200);
    return r.body.datos as Asignacion[];
  };

  // ── RN-RUT-01 · editor ──────────────────────────────────────────────────────

  it('CP-RUT-01: sin cursos, con 31 o con SST dos veces responde 422 y no se guarda; con 1 y con 30, sí', async () => {
    const lista = await Promise.all(Array.from({ length: 31 }, () => curso()));
    const ids = lista.map((c) => c.id);
    const antes = await bd.ruta.count({ where: { empresa_id: e.andina } });
    const casos: [object[], string][] = [
      [[], MENSAJES_RUTA.sinCursos],
      [cursosDe(...ids), MENSAJES_RUTA.maximoCursos],
      [cursosDe(ids[0] as string, ids[0] as string), MENSAJES_RUTA.cursoRepetido],
    ];
    for (const [cursos, mensaje] of casos) {
      const r = await maria().post('/rutas', { nombre: 'Mal armada', cursos });
      expect(r.status).toBe(422);
      expect(r.body.error.codigo).toBe('VALIDACION');
      expect(r.body.error.fields).toEqual([{ campo: 'cursos', codigo: 'RN-RUT-01', mensaje }]);
    }
    expect(await bd.ruta.count({ where: { empresa_id: e.andina } })).toBe(antes);

    const una = await maria().post('/rutas', { nombre: 'Una', cursos: cursosDe(ids[0] as string) });
    expect(una.status).toBe(201);
    expect(una.body).toMatchObject({ estado: 'borrador', duracion_min: 60, asignaciones: 0 });
    const treinta = await maria().post('/rutas', {
      nombre: 'Treinta',
      cursos: cursosDe(...ids.slice(0, 30)),
    });
    expect(treinta.status).toBe(201);
    expect((treinta.body as Ruta).cursos.map((c) => c.orden)).toEqual(
      Array.from({ length: 30 }, (_, i) => i + 1),
    );
    // Editar también respeta el límite.
    const editar = await maria().patch(`/rutas/${una.body.id as string}`, { cursos: [] });
    expect(editar.status).toBe(422);
    expect(await bd.rutaCurso.count({ where: { ruta_id: una.body.id as string } })).toBe(1);
  });

  it('RN-RUT-01: solo cursos publicados del catálogo general o propios; de otra empresa, 404', async () => {
    const borrador = await curso({ estado: 'borrador', empresa: e.andina });
    const deArequipa = await curso({ empresa: e.arequipa });
    const propio = await curso({ empresa: e.andina });
    const r1 = await maria().post('/rutas', { nombre: 'X', cursos: cursosDe(borrador.id) });
    expect(r1.status).toBe(422);
    expect(r1.body.error.fields[0].mensaje).toBe(MENSAJES_RUTA.cursoNoPublicado);
    const r2 = await maria().post('/rutas', { nombre: 'X', cursos: cursosDe(deArequipa.id) });
    expect(r2.status).toBe(404);
    expect(r2.body.error.codigo).toBe('NO_ENCONTRADO');
    const r3 = await maria().post('/rutas', { nombre: 'X', cursos: cursosDe(propio.id) });
    expect(r3.status).toBe(201);
    expect(r3.body.cursos[0].curso.propio).toBe(true);
  });

  it('CP-RUT-08: el prerrequisito debe ser un curso anterior de la misma ruta (422)', async () => {
    const [sst, alt, loto] = [await curso(), await curso(), await curso()];
    const base = await maria().post('/rutas', {
      nombre: 'Prerrequisitos',
      cursos: cursosDe(sst.id, alt.id),
    });
    const id = base.body.id as string;
    const intentos = [
      [{ curso_id: sst.id, prerrequisito_curso_id: alt.id }, { curso_id: alt.id }],
      [{ curso_id: sst.id }, { curso_id: alt.id, prerrequisito_curso_id: loto.id }],
    ];
    for (const cursos of intentos) {
      const r = await maria().patch(`/rutas/${id}`, { cursos });
      expect(r.status).toBe(422);
      expect(r.body.error.fields).toEqual([
        { campo: 'cursos', codigo: 'RN-RUT-04', mensaje: MENSAJE_PRERREQUISITO_INVALIDO },
      ]);
    }
    const ok = await maria().patch(`/rutas/${id}`, {
      cursos: [{ curso_id: sst.id }, { curso_id: alt.id, prerrequisito_curso_id: sst.id }],
    });
    expect(ok.status).toBe(200);
    expect((ok.body as Ruta).cursos).toEqual([
      expect.objectContaining({ curso_id: sst.id, orden: 1, prerrequisito_curso_id: null }),
      expect.objectContaining({ curso_id: alt.id, orden: 2, prerrequisito_curso_id: sst.id }),
    ]);
  });

  it('08 (P-111 #210): borrador → activa → archivada → activa; otra transición, 409 TRANSICION_INVALIDA', async () => {
    const c = await curso();
    const r = await maria().post('/rutas', { nombre: 'Estados', cursos: cursosDe(c.id) });
    const id = r.body.id as string;
    expect((await maria().patch(`/rutas/${id}`, { estado: 'archivada' })).body.error.codigo).toBe(
      'TRANSICION_INVALIDA',
    );
    expect((await maria().patch(`/rutas/${id}`, { estado: 'activa' })).body.estado).toBe('activa');
    const volver = await maria().patch(`/rutas/${id}`, { estado: 'borrador' });
    expect(volver.status).toBe(409);
    expect(volver.body.error).toMatchObject({
      codigo: 'TRANSICION_INVALIDA',
      mensaje: MENSAJES_RUTA.transicionInvalida,
    });
    expect((await maria().patch(`/rutas/${id}`, { estado: 'archivada' })).body.estado).toBe(
      'archivada',
    );
    expect((await maria().patch(`/rutas/${id}`, { estado: 'activa' })).body.estado).toBe('activa');
    const auditoria = await bd.registroAuditoria.count({
      where: { entidad: 'ruta', entidad_id: id, accion: 'ruta.cambiar_estado' },
    });
    expect(auditoria).toBe(3);
  });

  // ── RN-RUT-02 y RN-RUT-03 · asignación en cola ─────────────────────────────

  it('CP-RUT-02: asignar al puesto matricula, al terminar la cola, a los 3 activos en los 2 cursos con origen ruta; el inactivo no', async () => {
    const electricista = await puesto('Electricista');
    const activos = [
      await trabajador('Ana', { puesto: electricista }),
      await trabajador('Beto', { puesto: electricista }),
      await trabajador('Carla', { puesto: electricista }),
    ];
    const inactivo = await trabajador('Dante', { puesto: electricista, estado: 'inactivo' });
    const [sst, alt] = [await curso(), await curso()];
    const ruta = await rutaActiva(cursosDe(sst.id, alt.id));

    const r = await maria().post(`/rutas/${ruta.id}/asignaciones`, {
      tipo: 'puesto',
      objetivo_id: electricista,
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ tipo: 'puesto', plazo_dias: null, proceso: 'en_cola' });
    await colas.esperarVacia();

    const filas = await matriculas([...activos, inactivo]);
    expect(filas).toHaveLength(6);
    expect(filas.every((f) => f.origen === 'ruta' && f.estado === 'no_iniciado')).toBe(true);
    expect(filas.some((f) => f.usuario_id === inactivo)).toBe(false);
    const [a] = await asignacionesDe(ruta.id);
    expect(a).toMatchObject({
      proceso: 'procesada',
      matriculas_creadas: 6,
      matriculas_omitidas: 0,
    });
    expect(a?.objetivo.id).toBe(electricista);
  });

  it('CP-RUT-03: quien cambia de puesto o llega nuevo (alta manual) también se matricula', async () => {
    const electricista = await puesto('Electricista');
    const soldador = await puesto('Soldador');
    const [sst, alt] = [await curso(), await curso()];
    const ruta = await rutaActiva(cursosDe(sst.id, alt.id));
    await asignar(ruta.id, { tipo: 'puesto', objetivo_id: electricista });

    const cambia = await trabajador('Edgar', { puesto: soldador });
    const p = await maria().patch(`/usuarios/${cambia}`, { puesto_id: electricista });
    expect(p.body).toMatchObject({ puesto: { id: electricista } });
    expect(p.status).toBe(200);
    await colas.esperarVacia();
    expect((await matriculas([cambia])).map((m) => m.curso_id).sort()).toEqual(
      [sst.id, alt.id].sort(),
    );

    const alta = await maria().post('/usuarios', {
      tipo_documento: 'dni',
      nro_documento: String(randomInt(10_000_000, 99_999_999)),
      nombres: 'Flor',
      apellido_paterno: 'Nueva',
      apellido_materno: 'Llegada',
      celular: `9${String(randomInt(10_000_000, 99_999_999))}`,
      sede_id: e.sedes.lima,
      puesto_id: electricista,
    });
    expect(alta.body.error).toBeUndefined();
    expect(alta.status).toBe(201);
    await colas.esperarVacia();
    // Queda matriculada sin esperar a que active su cuenta (P-110, #209).
    const nueva = alta.body.usuario.id as string;
    expect(alta.body.usuario.estado).toBe('invitado');
    expect((await matriculas([nueva])).map((m) => m.origen)).toEqual(['ruta', 'ruta']);
    const [a] = await asignacionesDe(ruta.id);
    expect(a?.matriculas_creadas).toBe(4);
  });

  it('CP-RUT-05: área, sede y persona matriculan una sola vez por curso; los inactivos no', async () => {
    const operario = await puesto('Operario');
    const mantenimiento = (
      await bd.area.create({ data: { empresa_id: e.andina, nombre: `Mantenimiento ${e.sufijo}` } })
    ).id;
    const unidad = (
      await bd.sede.create({
        data: { empresa_id: e.andina, nombre: `Unidad Minera Sur ${e.sufijo}` },
      })
    ).id;
    const delArea = await trabajador('Gina', { puesto: operario, area: mantenimiento });
    const ambos = await trabajador('Hugo', { puesto: operario, area: mantenimiento, sede: unidad });
    const deLaSede = await trabajador('Iris', { puesto: operario, sede: unidad });
    const inactivo = await trabajador('Jorge', {
      puesto: operario,
      sede: unidad,
      estado: 'inactivo',
    });
    const juan = await trabajador('Juan', { puesto: operario, sede: e.sedes.callao });
    const otro = await trabajador('Karen', { puesto: operario, sede: e.sedes.callao });
    const [sst, alt] = [await curso(), await curso()];
    const ruta = await rutaActiva(cursosDe(sst.id, alt.id));
    for (const cuerpo of [
      { tipo: 'area', objetivo_id: mantenimiento },
      { tipo: 'sede', objetivo_id: unidad },
      { tipo: 'usuario', objetivo_id: juan },
    ]) {
      expect((await asignar(ruta.id, cuerpo)).status).toBe(201);
    }
    const filas = await matriculas([delArea, ambos, deLaSede, inactivo, juan, otro]);
    const por = (u: string) => filas.filter((f) => f.usuario_id === u).length;
    expect([por(delArea), por(ambos), por(deLaSede), por(juan)]).toEqual([2, 2, 2, 2]);
    expect(por(inactivo)).toBe(0);
    expect(por(otro)).toBe(0);
    // Hugo coincide con el área y la sede: la segunda corrida lo omite (RN-PRO-01).
    const lista = await asignacionesDe(ruta.id);
    expect(lista.map((a) => [a.tipo, a.matriculas_creadas])).toEqual([
      ['area', 4],
      ['sede', 2],
      ['usuario', 2],
    ]);
    expect(lista[1]?.omitidas.map((o) => [o.usuario_id, o.regla, o.motivo])).toEqual([
      [ambos, 'RN-PRO-01', 'Ya está matriculado en este curso.'],
      [ambos, 'RN-PRO-01', 'Ya está matriculado en este curso.'],
    ]);
  });

  it('CP-RUT-06: no matricula en un curso aprobado y vigente; con SST vencido, sí; informa creadas y omitidas con el motivo', async () => {
    const electricista = await puesto('Electricista');
    const [sst, alt] = [await curso(), await curso()];
    const vigente = await trabajador('Lucía', { puesto: electricista });
    const vencido = await trabajador('Mario', { puesto: electricista });
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: vigente,
      curso: sst.id,
      estado: 'aprobado',
      nota_final: 17,
    });
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: vencido,
      curso: sst.id,
      estado: 'vencido',
      nota_final: 16,
    });
    const ruta = await rutaActiva(cursosDe(sst.id, alt.id));
    await asignar(ruta.id, { tipo: 'puesto', objetivo_id: electricista });

    const nuevas = (await matriculas([vigente, vencido])).filter((m) => m.origen === 'ruta');
    expect(nuevas.filter((m) => m.usuario_id === vigente).map((m) => m.curso_id)).toEqual([alt.id]);
    expect(
      nuevas
        .filter((m) => m.usuario_id === vencido)
        .map((m) => m.curso_id)
        .sort(),
    ).toEqual([sst.id, alt.id].sort());
    const [a] = await asignacionesDe(ruta.id);
    expect(a).toMatchObject({ matriculas_creadas: 3, matriculas_omitidas: 1 });
    expect(a?.omitidas).toEqual([
      expect.objectContaining({
        usuario_id: vigente,
        curso: sst.titulo,
        regla: 'RN-RUT-03',
        motivo: 'Ya aprobó este curso y sigue vigente.',
      }),
    ]);
  });

  it('CP-RUT-07: con plazo de 30 días, la fecha límite es el día de la matrícula + 30; sin plazo, nula', async () => {
    const soldador = await puesto('Soldador');
    const otro = await puesto('Soldador nocturno');
    const conPlazo = await trabajador('Nora', { puesto: soldador });
    const sinPlazo = await trabajador('Óscar', { puesto: otro });
    const c = await curso();
    const ruta = await rutaActiva(cursosDe(c.id));
    expect(
      (await asignar(ruta.id, { tipo: 'puesto', objetivo_id: soldador, plazo_dias: 30 })).body
        .plazo_dias,
    ).toBe(30);
    await asignar(ruta.id, { tipo: 'puesto', objetivo_id: otro });
    const hoyLima = new Date(
      `${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())}T00:00:00Z`,
    );
    const esperada = new Date(hoyLima.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
    const [m1] = await matriculas([conPlazo]);
    const [m2] = await matriculas([sinPlazo]);
    expect(m1?.fecha_limite?.toISOString().slice(0, 10)).toBe(esperada);
    expect(m2?.fecha_limite).toBeNull();
    // plazo inválido: 422.
    const malo = await maria().post(`/rutas/${ruta.id}/asignaciones`, {
      tipo: 'usuario',
      objetivo_id: sinPlazo,
      plazo_dias: 0,
    });
    expect(malo.status).toBe(422);
  });

  it('CP-RUT-09: quitar la asignación o archivar no cierra matrículas; el nuevo no se matricula y la archivada no se asigna (409)', async () => {
    const electricista = await puesto('Electricista');
    const tres = [
      await trabajador('Pía', { puesto: electricista }),
      await trabajador('Quique', { puesto: electricista }),
      await trabajador('Raúl', { puesto: electricista }),
    ];
    const c = await curso();
    const ruta = await rutaActiva(cursosDe(c.id));
    const a = await asignar(ruta.id, { tipo: 'puesto', objetivo_id: electricista });
    await bd.matricula.updateMany({
      where: { usuario_id: { in: tres } },
      data: { estado: 'en_curso' },
    });

    const quitar = await maria().delete(`/rutas/${ruta.id}/asignaciones/${a.body.id as string}`);
    expect(quitar.status).toBe(204);
    const nuevo = await trabajador('Sara', { puesto: electricista });
    await app.get(MatriculaRutasService).alCambiarUsuario(nuevo, 'usuario.creado');
    await colas.esperarVacia();
    expect(await matriculas([nuevo])).toEqual([]);

    expect((await maria().patch(`/rutas/${ruta.id}`, { estado: 'archivada' })).status).toBe(200);
    const otra = await maria().post(`/rutas/${ruta.id}/asignaciones`, {
      tipo: 'puesto',
      objetivo_id: electricista,
    });
    expect(otra.status).toBe(409);
    expect(otra.body.error).toEqual(
      expect.objectContaining({
        codigo: 'CONFLICTO',
        mensaje: 'Activa la ruta antes de asignarla.',
      }),
    );
    const filas = await matriculas(tres);
    expect(filas.map((f) => f.estado)).toEqual(['en_curso', 'en_curso', 'en_curso']);
    // Una ruta en borrador tampoco se asigna.
    const borrador = await maria().post('/rutas', { nombre: 'B', cursos: cursosDe(c.id) });
    expect(
      (
        await maria().post(`/rutas/${borrador.body.id as string}/asignaciones`, {
          tipo: 'puesto',
          objetivo_id: electricista,
        })
      ).status,
    ).toBe(409);
  });

  it('CP-RUT-10: pre-matriculados, invitados y bloqueados del puesto también se matriculan, sin esperar a que se activen', async () => {
    const electricista = await puesto('Electricista');
    const usuarios = [
      await trabajador('Tito', { puesto: electricista }),
      await trabajador('Úrsula', { puesto: electricista, estado: 'pre_matriculado' }),
      await trabajador('Vania', { puesto: electricista, estado: 'invitado' }),
      await trabajador('Walter', { puesto: electricista, estado: 'bloqueado' }),
    ];
    const sinRol = await trabajador('Ximena', { puesto: electricista, rol: false });
    const [sst, alt] = [await curso(), await curso()];
    const ruta = await rutaActiva(cursosDe(sst.id, alt.id));
    await asignar(ruta.id, { tipo: 'puesto', objetivo_id: electricista });
    const filas = await matriculas([...usuarios, sinRol]);
    expect(filas).toHaveLength(8);
    expect(filas.some((f) => f.usuario_id === sinRol)).toBe(false);
  });

  it('P-111 (#210): agregar un curso a una ruta activa matricula en él; activar otra vez una archivada vuelve a matricular', async () => {
    const electricista = await puesto('Electricista');
    const yolanda = await trabajador('Yolanda', { puesto: electricista });
    const [sst, alt] = [await curso(), await curso()];
    const ruta = await rutaActiva(cursosDe(sst.id));
    await asignar(ruta.id, { tipo: 'puesto', objetivo_id: electricista });
    const r = await maria().patch(`/rutas/${ruta.id}`, { cursos: cursosDe(sst.id, alt.id) });
    expect(r.status).toBe(200);
    await colas.esperarVacia();
    expect((await matriculas([yolanda])).map((m) => m.curso_id).sort()).toEqual(
      [sst.id, alt.id].sort(),
    );
    // Quitar un curso no cierra la matrícula.
    await maria().patch(`/rutas/${ruta.id}`, { cursos: cursosDe(sst.id) });
    expect(await matriculas([yolanda])).toHaveLength(2);

    // Archivada no matricula a quien llega; al activarla otra vez, sí.
    await maria().patch(`/rutas/${ruta.id}`, { estado: 'archivada' });
    const zoe = await trabajador('Zoe', { puesto: electricista });
    await app.get(MatriculaRutasService).alCambiarUsuario(zoe, 'usuario.creado');
    await colas.esperarVacia();
    expect(await matriculas([zoe])).toEqual([]);
    await maria().patch(`/rutas/${ruta.id}`, { estado: 'activa' });
    await colas.esperarVacia();
    expect((await matriculas([zoe])).map((m) => m.curso_id)).toEqual([sst.id]);
  });

  it('P-143 (#276): la misma ruta no se asigna dos veces al mismo destino (409)', async () => {
    const p = await puesto('Electricista');
    const c = await curso();
    const ruta = await rutaActiva(cursosDe(c.id));
    expect((await asignar(ruta.id, { tipo: 'puesto', objetivo_id: p })).status).toBe(201);
    const otra = await asignar(ruta.id, { tipo: 'puesto', objetivo_id: p });
    expect(otra.status).toBe(409);
    expect(otra.body.error.mensaje).toBe(MENSAJES_RUTA.asignacionRepetida);
  });

  it('la cola registra su tema y la corrida es idempotente (una segunda entrega no duplica)', async () => {
    const p = await puesto('Electricista');
    const u = await trabajador('Abel', { puesto: p });
    const c = await curso();
    const ruta = await rutaActiva(cursosDe(c.id));
    const a = await asignar(ruta.id, { tipo: 'puesto', objetivo_id: p });
    const servicio = app.get(MatriculaRutasService);
    const otra = await servicio.procesar({
      tipo: 'asignacion',
      asignacion_id: a.body.id as string,
    });
    expect(otra.get(a.body.id as string)?.creadas).toBe(0);
    expect(await matriculas([u])).toHaveLength(1);
    expect(TEMA_MATRICULA_RUTAS).toBe('rutas-matricula');
  });

  // ── RN-RUT-04 · prerrequisitos en el lado del trabajador ───────────────────

  it('CP-RUT-04: ALT bloqueado hasta aprobar SST en Mis cursos, catálogo, lección, progreso, intentos y autoinscripción (409); al aprobar se abre', async () => {
    const electricista = await puesto('Electricista');
    const juan = await trabajador('Juan', { puesto: electricista });
    const sst = await curso({
      titulo: `Seguridad y Salud en el Trabajo ${e.sufijo}`,
      modulos: [1],
    });
    const alt = await curso({
      titulo: `Trabajos en altura ${e.sufijo}`,
      modulos: [1],
      evaluacion: {},
    });
    const ruta = await rutaActiva([
      { curso_id: sst.id },
      { curso_id: alt.id, prerrequisito_curso_id: sst.id },
    ]);
    await asignar(ruta.id, { tipo: 'puesto', objetivo_id: electricista });
    const mensaje = `Primero aprueba ${sst.titulo}.`;
    const yo = como(juan);

    const mis = await yo.get('/me/matriculas');
    expect(mis.status).toBe(200);
    const tarjeta = (id: string) =>
      (mis.body.datos as { curso: { id: string }; bloqueo: object; id: string }[]).find(
        (d) => d.curso.id === id,
      );
    expect(tarjeta(alt.id)?.bloqueo).toEqual({ bloqueado: true, mensaje });
    expect(tarjeta(sst.id)?.bloqueo).toEqual({ bloqueado: false, mensaje: null });
    const detalle = await yo.get(`/cursos/${alt.id}`);
    expect(detalle.body.bloqueo).toEqual({ bloqueado: true, mensaje });

    const leccion = alt.lecciones[0] as string;
    const altMatricula = tarjeta(alt.id)?.id as string;
    for (const r of [
      await yo.get(`/lecciones/${leccion}/reproducir`),
      await yo.put(`/matriculas/${altMatricula}/lecciones/${leccion}/progreso`, {
        posicion_seg: 5,
      }),
      await yo.post(`/matriculas/${altMatricula}/intentos`),
    ]) {
      expect(r.status).toBe(409);
      expect(r.body.error).toMatchObject({ codigo: 'CONFLICTO', mensaje });
    }
    // Un supervisor de la empresa mira la lección sin matrícula: no se le bloquea.
    expect(
      (await como(e.usuarios.supervisorLima).get(`/lecciones/${leccion}/reproducir`)).status,
    ).toBe(200);

    // Aprueba SST: el bloqueo se levanta en el momento, sin job.
    await bd.matricula.updateMany({
      where: { usuario_id: juan, curso_id: sst.id },
      data: { estado: 'aprobado', nota_final: 18 },
    });
    expect((await yo.get(`/lecciones/${leccion}/reproducir`)).status).toBe(200);
    expect((await yo.get(`/cursos/${alt.id}`)).body.bloqueo).toEqual({
      bloqueado: false,
      mensaje: null,
    });
    // Un certificado vencido de SST no vuelve a bloquear.
    await bd.matricula.updateMany({
      where: { usuario_id: juan, curso_id: sst.id },
      data: { estado: 'vencido' },
    });
    expect((await yo.get(`/lecciones/${leccion}/reproducir`)).status).toBe(200);
  });

  it('RN-PRO-10 y RN-RUT-04: la autoinscripción en un curso bloqueado responde el mismo 409 y el catálogo no ofrece «Inscribirme»; sin ruta no se bloquea', async () => {
    const p = await puesto('Electricista');
    const conRuta = await trabajador('Beatriz', { puesto: p });
    const sinRuta = await trabajador('César', { puesto: await puesto('Otro') });
    const [previo, libre] = [await curso(), await curso()];
    // La ruta tiene el libre con prerrequisito; el trabajador no está matriculado en él.
    const ruta = await rutaActiva([
      { curso_id: previo.id },
      { curso_id: libre.id, prerrequisito_curso_id: previo.id },
    ]);
    await asignar(ruta.id, { tipo: 'puesto', objetivo_id: p });
    await bd.matricula.deleteMany({ where: { usuario_id: conRuta, curso_id: libre.id } });

    const catalogo = await como(conRuta).get('/cursos');
    const fila = (
      catalogo.body.datos as { id: string; bloqueo: object; puede_inscribirse: boolean }[]
    ).find((c) => c.id === libre.id);
    expect(fila).toMatchObject({
      bloqueo: { bloqueado: true, mensaje: `Primero aprueba ${previo.titulo}.` },
      puede_inscribirse: false,
    });
    const r = await como(conRuta).post('/me/matriculas', { curso_id: libre.id });
    expect(r.status).toBe(409);
    expect(r.body.error.mensaje).toBe(`Primero aprueba ${previo.titulo}.`);
    const libreSinRuta = await como(sinRuta).post('/me/matriculas', { curso_id: libre.id });
    expect(libreSinRuta.status).toBe(201);
  });

  // ── Roles y aislamiento ────────────────────────────────────────────────────

  it('CP-RUT-11: la ruta de otra empresa no se ve ni se asigna (404); supervisor y trabajador reciben 403', async () => {
    const c = await curso();
    const deArequipa = await como(e.usuarios.adminArequipa).post('/rutas', {
      nombre: 'Ruta de Arequipa',
      cursos: cursosDe(c.id),
    });
    expect(deArequipa.status).toBe(201);
    const id = deArequipa.body.id as string;
    await como(e.usuarios.adminArequipa).patch(`/rutas/${id}`, { estado: 'activa' });

    const lista = await maria().get('/rutas');
    expect((lista.body.datos as { id: string }[]).some((r) => r.id === id)).toBe(false);
    for (const r of [
      await maria().get(`/rutas/${id}`),
      await maria().patch(`/rutas/${id}`, { nombre: 'Mía' }),
      await maria().get(`/rutas/${id}/asignaciones`),
      await maria().post(`/rutas/${id}/asignaciones`, {
        tipo: 'puesto',
        objetivo_id: e.puestos.soldador,
      }),
    ]) {
      expect(r.status).toBe(404);
      expect(r.body.error.codigo).toBe('NO_ENCONTRADO');
    }
    // Un destino de otra empresa en una ruta propia también es 404.
    const propia = await rutaActiva(cursosDe(c.id));
    const ajeno = await maria().post(`/rutas/${propia.id}/asignaciones`, {
      tipo: 'puesto',
      objetivo_id: e.puestos.soldadorArequipa,
    });
    expect(ajeno.status).toBe(404);
    // Ni el admin de empresa ve la de otra al crear con empresa_id ajena.
    expect(
      (
        await maria().post('/rutas', {
          empresa_id: e.arequipa,
          nombre: 'X',
          cursos: cursosDe(c.id),
        })
      ).status,
    ).toBe(404);

    for (const quien of [
      e.usuarios.supervisorLima,
      e.usuarios.rosaLima,
      e.usuarios.adminFeSeguros,
    ]) {
      const r = await como(quien).post('/rutas', { nombre: 'X', cursos: cursosDe(c.id) });
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
      expect((await como(quien).get('/rutas')).status).toBe(403);
    }
    expect((await como(null).get('/rutas')).status).toBe(401);

    // El superadmin ve todas y crea indicando la empresa.
    const todas = await como(e.usuarios.superadmin).get('/rutas');
    expect((todas.body.datos as { id: string }[]).some((r) => r.id === id)).toBe(true);
    const sinEmpresa = await como(e.usuarios.superadmin).post('/rutas', {
      nombre: 'X',
      cursos: cursosDe(c.id),
    });
    expect(sinEmpresa.status).toBe(422);
    const conEmpresa = await como(e.usuarios.superadmin).post('/rutas', {
      empresa_id: e.arequipa,
      nombre: 'Del superadmin',
      cursos: cursosDe(c.id),
    });
    expect(conEmpresa.status).toBe(201);
    expect(conEmpresa.body.empresa_id).toBe(e.arequipa);
  });

  it('CP-RUT-11: el bloqueo y la matrícula por ruta no cruzan empresas', async () => {
    const pAndina = await puesto('Electricista');
    const pArequipa = await puesto('Electricista', e.arequipa);
    const deArequipa = await trabajador('Dora', {
      puesto: pArequipa,
      empresa: e.arequipa,
      sede: e.sedes.cayma,
    });
    const c = await curso();
    const ruta = await rutaActiva(cursosDe(c.id));
    await asignar(ruta.id, { tipo: 'puesto', objetivo_id: pAndina });
    expect(await matriculas([deArequipa])).toEqual([]);
    // Asignar a una persona de otra empresa: 404.
    const r = await maria().post(`/rutas/${ruta.id}/asignaciones`, {
      tipo: 'usuario',
      objetivo_id: deArequipa,
    });
    expect(r.status).toBe(404);
  });
});
