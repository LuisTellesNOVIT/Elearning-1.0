import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { claveDeMarca } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T04 (#64) contra PostgreSQL real, con la RLS de #52 y la API conectada como novit_api (#142).
// Cubre RN-PRO-09, RN-SEG-08 y RN-CUR-04 en el detalle y las reseñas; los casos CP-PRO-05 y CP-PRO-06
// y los casos propuestos CP-CUR-13 y CP-PRO-17 (#163, P-85: pendientes de aprobación de NOVIT).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface Leccion {
  id: string;
  titulo: string;
  mi_progreso: string | null;
}
interface Detalle {
  id: string;
  modulos: { titulo: string; lecciones: Leccion[] }[];
  continuar_leccion_id: string | null;
  puede_resenar: boolean;
  mi_resena: { estrellas: number; comentario: string | null; estado: string } | null;
}
interface Resena {
  id: string;
  estrellas: number;
  comentario: string | null;
  autor: { nombre: string; cargo: string | null };
  propia: boolean;
}
interface ListaResenas {
  datos: Resena[];
  total: number;
  page: number;
  por_pagina: number;
  promedio: number | null;
  distribucion: { estrellas: number; cantidad: number }[];
}

describe('HU-T04 · Detalle del curso y reseña (#64)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  /** Trabajadores de Andina: Norma (Soldador), Juan (Gerente), Carla (sin puesto). */
  let norma: string;
  let juan: string;
  let carla: string;
  /** Supervisor de Planta Lima sin el rol trabajador. */
  let supervisorSolo: string;

  /** T-173 (#626): el superadmin trabaja con una compañía a la vez. */
  let marca: string;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    marca = await claveDeMarca(bd, e.feseguros);
    categoria = await crearCategoria(bd, 'Seguridad');
    const rolDe = async (clave: string) =>
      (await bd.rol.findUniqueOrThrow({ where: { clave } })).id;
    const usuario = async (
      nombres: string,
      paterno: string,
      puesto: string | null,
      roles: { clave: string; sede?: string }[] = [{ clave: 'trabajador' }],
    ) => {
      const u = await bd.usuario.create({
        data: {
          empresa_id: e.andina,
          sede_id: e.sedes.lima,
          puesto_id: puesto,
          tipo_documento: 'dni',
          nro_documento: String(Math.floor(10_000_000 + Math.random() * 89_999_999)),
          nombres,
          apellido_paterno: paterno,
          estado: 'activo',
          origen: 'manual',
          debe_cambiar_password: false,
        },
      });
      for (const r of roles) {
        await bd.usuarioRol.create({
          data: { usuario_id: u.id, rol_id: await rolDe(r.clave), sede_id: r.sede ?? null },
        });
      }
      return u.id;
    };
    norma = await usuario('Norma', 'Quispe', e.puestos.soldador);
    juan = await usuario('Juan', 'Pérez', e.puestos.gerente);
    carla = await usuario('Carla', 'Huamán', null);
    supervisorSolo = await usuario('Luis', 'Rojas', e.puestos.jefe, [
      { clave: 'supervisor', sede: e.sedes.lima },
    ]);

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

  const como = (usuarioId: string | null) => {
    const conSesion = (r: request.Test) =>
      usuarioId === null
        ? r
        : r.set({
            [CABECERA_USUARIO_PRUEBA]: usuarioId,
            ...(usuarioId === e.usuarios.superadmin ? { 'X-Marca': marca } : {}),
          });
    return {
      get: (ruta: string) => conSesion(request(servidor).get(`/v1${ruta}`)),
      put: (ruta: string, cuerpo?: object) =>
        conSesion(request(servidor).put(`/v1${ruta}`)).send(cuerpo),
    };
  };

  const curso = (titulo: string, extra: Partial<Parameters<typeof crearCurso>[1]> = {}) =>
    crearCurso(bd, { categoria, titulo: `${titulo} ${e.sufijo}`, ...extra });
  const matricular = (
    usuario: string,
    c: CursoCreado,
    estado: Parameters<typeof crearMatricula>[1]['estado'],
    avance = 0,
    empresa = e.andina,
  ) => crearMatricula(bd, { empresa, usuario, curso: c.id, estado, avance });
  const completar = async (matricula: string, lecciones: string[]) => {
    for (const leccion of lecciones) {
      await bd.progresoLeccion.create({
        data: {
          matricula_id: matricula,
          leccion_id: leccion,
          estado: 'completada',
          pct_visto: 100,
          completada_en: new Date(),
        },
      });
    }
  };
  const detalle = async (usuario: string, c: CursoCreado) => {
    const r = await como(usuario).get(`/cursos/${c.id}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as Detalle;
  };
  const resenas = async (usuario: string, c: CursoCreado, query = '') => {
    const r = await como(usuario).get(`/cursos/${c.id}/resenas${query}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as ListaResenas;
  };
  const resenar = (usuario: string, c: CursoCreado, cuerpo: object) =>
    como(usuario).put(`/cursos/${c.id}/resena`, cuerpo);
  const filasDe = (c: CursoCreado) =>
    bd.resenaCurso.findMany({
      where: { curso_id: c.id },
      select: { usuario_id: true, estrellas: true, comentario: true, estado: true },
    });

  // ── Sesión y roles ──────────────────────────────────────────────────────────

  it('sin sesión, la reseña y la lista responden 401', async () => {
    const c = await curso('Sin sesión');
    expect((await como(null).put(`/cursos/${c.id}/resena`, { estrellas: 4 })).status).toBe(401);
    expect((await como(null).get(`/cursos/${c.id}/resenas`)).status).toBe(401);
  });

  it('RN-SEG-08: solo el trabajador reseña; el admin de aseguradora no lee reseñas (403)', async () => {
    const c = await curso('Roles');
    const sinRol = await resenar(supervisorSolo, c, { estrellas: 4 });
    expect(sinRol.status).toBe(403);
    expect(sinRol.body.error.codigo).toBe('SIN_PERMISO');
    const aa = await como(e.usuarios.adminFeSeguros).get(`/cursos/${c.id}/resenas`);
    expect(aa.status).toBe(403);
    expect(aa.body.error.codigo).toBe('SIN_PERMISO');
    for (const u of [norma, supervisorSolo, e.usuarios.adminAndina, e.usuarios.superadmin]) {
      expect((await como(u).get(`/cursos/${c.id}/resenas`)).status).toBe(200);
    }
  });

  // ── CP-CUR-13 (propuesto) · Detalle del curso ───────────────────────────────

  it('CP-CUR-13 (propuesto): temario con avance por lección, reseñas publicadas con promedio 4.5 y «Continuar curso» en la lección 5', async () => {
    const sst = await curso('Seguridad y Salud en el Trabajo (SST)', { modulos: [4, 3, 3] });
    const mat = await matricular(norma, sst, 'en_curso', 40);
    await completar(mat, sst.lecciones.slice(0, 4));
    await bd.progresoLeccion.create({
      data: { matricula_id: mat, leccion_id: sst.lecciones[4] ?? '', estado: 'en_curso' },
    });
    for (const [u, estrellas, estado] of [
      [juan, 4, 'publicada'],
      [e.usuarios.rosaLima, 5, 'publicada'],
      [carla, 1, 'oculta'],
    ] as const) {
      await bd.resenaCurso.create({
        data: {
          usuario_id: u,
          curso_id: sst.id,
          estrellas,
          comentario: `Reseña ${estrellas}`,
          estado,
        },
      });
    }

    const d = await detalle(norma, sst);
    expect(d.modulos.map((m) => m.lecciones.length)).toEqual([4, 3, 3]);
    const lecciones = d.modulos.flatMap((m) => m.lecciones);
    expect(lecciones.map((l) => l.id)).toEqual(sst.lecciones);
    expect(lecciones.map((l) => l.mi_progreso)).toEqual([
      'completada',
      'completada',
      'completada',
      'completada',
      'en_curso',
      'pendiente',
      'pendiente',
      'pendiente',
      'pendiente',
      'pendiente',
    ]);
    expect(d.continuar_leccion_id).toBe(sst.lecciones[4]);
    expect(d.puede_resenar).toBe(true);
    expect(d.mi_resena).toBeNull();

    const r = await resenas(norma, sst);
    expect(r.total).toBe(2);
    expect(r.promedio).toBe(4.5);
    expect(r.datos.map((x) => x.estrellas).sort()).toEqual([4, 5]);
    expect(r.datos.map((x) => x.autor)).toEqual(
      expect.arrayContaining([
        { nombre: 'Juan Pérez', cargo: 'Gerente General' },
        { nombre: 'Rosa Quispe', cargo: 'Soldador' },
      ]),
    );
    expect(r.datos.some((x) => x.comentario === 'Reseña 1')).toBe(false);
    expect(r.distribucion.find((x) => x.estrellas === 1)?.cantidad).toBe(0);
  });

  it('CP-CUR-13 (propuesto): sin matrícula o para quien no es trabajador no hay avance ni «Continuar»', async () => {
    const c = await curso('Sin matrícula', { modulos: [2] });
    for (const u of [juan, supervisorSolo, e.usuarios.superadmin]) {
      const d = await detalle(u, c);
      expect(d.modulos[0]?.lecciones.map((l) => l.mi_progreso)).toEqual([null, null]);
      expect(d.continuar_leccion_id).toBeNull();
      expect(d.puede_resenar).toBe(false);
    }
  });

  it('«Continuar curso» con todas las lecciones completadas vuelve a la primera (P-90 #174)', async () => {
    const c = await curso('Completo', { modulos: [1, 1] });
    const mat = await matricular(norma, c, 'completado', 100);
    await completar(mat, c.lecciones);
    expect((await detalle(norma, c)).continuar_leccion_id).toBe(c.lecciones[0]);
  });

  // ── CP-PRO-05 · Reseña desde el detalle del curso ───────────────────────────

  it('CP-PRO-05: con avance 40 % publica 4 estrellas; aparece con nombre y cargo y un segundo intento la edita', async () => {
    const c = await curso('Uso correcto de EPP');
    await matricular(norma, c, 'en_curso', 40);

    const primera = await resenar(norma, c, { estrellas: 4, comentario: '  Muy práctico.  ' });
    expect(primera.status, JSON.stringify(primera.body)).toBe(200);
    expect(primera.body).toMatchObject({
      curso_id: c.id,
      estrellas: 4,
      comentario: 'Muy práctico.',
      estado: 'publicada',
      creada: true,
    });

    const lista = await resenas(juan, c);
    expect(lista.datos).toEqual([
      expect.objectContaining({
        estrellas: 4,
        comentario: 'Muy práctico.',
        autor: { nombre: 'Norma Quispe', cargo: 'Soldador' },
        propia: false,
      }),
    ]);
    expect((await resenas(norma, c)).datos[0]?.propia).toBe(true);

    const segunda = await resenar(norma, c, { estrellas: 5, comentario: 'Lo aplico en obra.' });
    expect(segunda.status).toBe(200);
    expect(segunda.body).toMatchObject({ id: primera.body.id, estrellas: 5, creada: false });
    expect(await filasDe(c)).toEqual([
      { usuario_id: norma, estrellas: 5, comentario: 'Lo aplico en obra.', estado: 'publicada' },
    ]);
    expect((await detalle(norma, c)).mi_resena).toMatchObject({
      estrellas: 5,
      comentario: 'Lo aplico en obra.',
      estado: 'publicada',
    });
  });

  it('CP-PRO-05: el autor sin puesto se muestra sin cargo', async () => {
    const c = await curso('Sin cargo');
    await matricular(carla, c, 'en_curso', 10);
    expect((await resenar(carla, c, { estrellas: 3 })).status).toBe(200);
    expect((await resenas(norma, c)).datos[0]?.autor).toEqual({
      nombre: 'Carla Huamán',
      cargo: null,
    });
  });

  // ── CP-PRO-06 · Reseña sin estrellas ────────────────────────────────────────

  it('CP-PRO-06: sin estrellas o fuera de 1 a 5 responde 422 «Elige de 1 a 5 estrellas.» y no guarda', async () => {
    const c = await curso('Sin estrellas');
    await matricular(norma, c, 'en_curso', 50);
    for (const cuerpo of [
      { comentario: 'Sin estrellas' },
      { estrellas: 0 },
      { estrellas: 6 },
      { estrellas: 3.5 },
      { estrellas: '4' },
      { estrellas: null },
    ]) {
      const r = await resenar(norma, c, cuerpo);
      expect(r.status, JSON.stringify(cuerpo)).toBe(422);
      expect(r.body.error.codigo).toBe('VALIDACION');
      expect(r.body.error.fields).toEqual([
        expect.objectContaining({ campo: 'estrellas', mensaje: 'Elige de 1 a 5 estrellas.' }),
      ]);
    }
    expect(await filasDe(c)).toEqual([]);
  });

  // ── CP-PRO-17 (propuesto) · Reseña sin avance o con comentario largo ────────

  it('CP-PRO-17 (propuesto): avance 0 % y sin matrícula responden 409; 601 caracteres 422; 600 se guarda y se edita', async () => {
    const sst = await curso('SST avance cero');
    const epp = await curso('EPP avance 30');
    await matricular(norma, sst, 'no_iniciado', 0);
    await matricular(norma, epp, 'en_curso', 30);

    const cero = await resenar(norma, sst, { estrellas: 5 });
    expect(cero.status).toBe(409);
    expect(cero.body.error).toEqual({
      codigo: 'CONFLICTO',
      mensaje: 'Podrás dejar tu reseña cuando avances en el curso.',
    });
    expect(await filasDe(sst)).toEqual([]);

    const larga = await resenar(norma, epp, { estrellas: 4, comentario: 'a'.repeat(601) });
    expect(larga.status).toBe(422);
    expect(larga.body.error.fields).toEqual([
      expect.objectContaining({
        campo: 'comentario',
        mensaje: 'El comentario admite hasta 600 caracteres.',
      }),
    ]);
    expect(await filasDe(epp)).toEqual([]);

    const justa = await resenar(norma, epp, { estrellas: 4, comentario: 'ñ'.repeat(600) });
    expect(justa.status, JSON.stringify(justa.body)).toBe(200);
    const sinComentario = await resenar(norma, epp, { estrellas: 3 });
    expect(sinComentario.status).toBe(200);
    expect(await filasDe(epp)).toEqual([
      { usuario_id: norma, estrellas: 3, comentario: null, estado: 'publicada' },
    ]);

    const deJuan = await resenar(juan, epp, { estrellas: 5 });
    expect(deJuan.status).toBe(409);
    expect(deJuan.body.error.codigo).toBe('CONFLICTO');
    expect((await filasDe(epp)).map((f) => f.usuario_id)).toEqual([norma]);
  });

  it('RN-PRO-09: una matrícula cerrada no permite reseñar; una aprobada sí', async () => {
    const cerrada = await curso('Cerrada');
    await matricular(norma, cerrada, 'cerrado', 80);
    expect((await resenar(norma, cerrada, { estrellas: 4 })).status).toBe(409);
    expect((await detalle(norma, cerrada)).puede_resenar).toBe(false);
    const aprobada = await curso('Aprobada');
    await matricular(norma, aprobada, 'aprobado', 100);
    expect((await resenar(norma, aprobada, { estrellas: 5 })).status).toBe(200);
  });

  it('RN-PRO-09: dos envíos a la vez dejan una sola reseña', async () => {
    const c = await curso('A la vez');
    await matricular(juan, c, 'en_curso', 20);
    const respuestas = await Promise.all([
      resenar(juan, c, { estrellas: 2 }),
      resenar(juan, c, { estrellas: 4 }),
      resenar(juan, c, { estrellas: 5 }),
    ]);
    expect(respuestas.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await filasDe(c)).toHaveLength(1);
  });

  it('editar una reseña oculta la mantiene oculta (P-90 #174)', async () => {
    const c = await curso('Oculta');
    await matricular(juan, c, 'en_curso', 20);
    await bd.resenaCurso.create({
      data: {
        usuario_id: juan,
        curso_id: c.id,
        estrellas: 1,
        comentario: 'Ofensivo',
        estado: 'oculta',
      },
    });
    const r = await resenar(juan, c, { estrellas: 2, comentario: 'Corregida' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: 'oculta', creada: false });
    expect((await resenas(norma, c)).total).toBe(0);
    expect((await detalle(juan, c)).mi_resena).toMatchObject({ estado: 'oculta', estrellas: 2 });
  });

  // ── RN-SEG-08 · Alcance y aislamiento entre empresas ────────────────────────

  it('RN-SEG-08: un curso de otra empresa o en borrador responde 404 en la reseña y en la lista', async () => {
    const ajeno = await crearCurso(bd, {
      categoria,
      titulo: `Curso de Arequipa ${e.sufijo}`,
      empresa: e.arequipa,
    });
    const borrador = await curso('Borrador', { estado: 'borrador' });
    for (const c of [ajeno, borrador]) {
      const put = await resenar(norma, c, { estrellas: 4 });
      expect(put.status).toBe(404);
      expect(put.body).toEqual({
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
      });
      expect((await como(norma).get(`/cursos/${c.id}/resenas`)).status).toBe(404);
    }
    expect((await como(norma).get('/cursos/no-es-un-id/resenas')).status).toBe(404);
  });

  it('RN-CUR-04: en un curso archivado reseña quien tiene matrícula; los demás reciben 404', async () => {
    const c = await curso('Archivado', { estado: 'archivado' });
    await matricular(norma, c, 'en_curso', 50);
    expect((await resenar(norma, c, { estrellas: 4 })).status).toBe(200);
    expect((await resenas(norma, c)).total).toBe(1);
    expect((await resenar(juan, c, { estrellas: 4 })).status).toBe(404);
    expect((await como(juan).get(`/cursos/${c.id}/resenas`)).status).toBe(404);
  });

  it('RN-SEG-08: en un curso general cada empresa ve solo las reseñas de sus trabajadores; el superadmin ve todas', async () => {
    const c = await curso('General compartido');
    await matricular(norma, c, 'en_curso', 50);
    await matricular(e.usuarios.joseArequipa, c, 'en_curso', 50, e.arequipa);
    expect((await resenar(norma, c, { estrellas: 5, comentario: 'De Andina' })).status).toBe(200);
    const jose = await resenar(e.usuarios.joseArequipa, c, {
      estrellas: 1,
      comentario: 'De Arequipa',
    });
    expect(jose.status).toBe(200);

    const andina = await resenas(juan, c);
    expect(andina.datos.map((r) => r.comentario)).toEqual(['De Andina']);
    expect(andina.promedio).toBe(5);
    const arequipa = await resenas(e.usuarios.adminArequipa, c);
    expect(arequipa.datos.map((r) => r.autor.nombre)).toEqual(['José Mamani']);
    expect(arequipa.promedio).toBe(1);
    const todas = await resenas(e.usuarios.superadmin, c);
    expect(todas.total).toBe(2);
    expect(todas.promedio).toBe(3);
  });

  it('las reseñas se paginan de la más reciente a la más antigua', async () => {
    const c = await curso('Paginado');
    const autores = [norma, juan, carla, e.usuarios.rosaLima, e.usuarios.elenaCallao];
    for (const [i, u] of autores.entries()) {
      await bd.resenaCurso.create({
        data: {
          usuario_id: u,
          curso_id: c.id,
          estrellas: 5,
          comentario: `n${i}`,
          estado: 'publicada',
          creado_en: new Date(Date.now() - (10 - i) * 60_000),
        },
      });
    }
    const p1 = await resenas(norma, c, '?page=1&por_pagina=2');
    expect(p1).toMatchObject({ total: 5, page: 1, por_pagina: 2, promedio: 5 });
    expect(p1.datos.map((r) => r.comentario)).toEqual(['n4', 'n3']);
    const p3 = await resenas(norma, c, '?page=3&por_pagina=2');
    expect(p3.datos.map((r) => r.comentario)).toEqual(['n0']);
    const mala = await como(norma).get(`/cursos/${c.id}/resenas?por_pagina=51`);
    expect(mala.status).toBe(422);
  });
});
