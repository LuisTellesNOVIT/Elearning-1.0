import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { MENSAJES_MATRICULA } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import {
  crearCategoria,
  crearCurso,
  crearIntento,
  crearMatricula,
  type CursoCreado,
} from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T03 (#63) contra PostgreSQL real, con la RLS de #52 y la API conectada como novit_api (#142).
// Cubre RN-PRO-01, RN-PRO-03, RN-PRO-10, RN-RUT-03, RN-CER-07, RN-CUR-04, RN-EVA-04, RN-CUR-05 y
// RN-SEG-08, los casos CP-PRO-07, CP-PRO-11 y CP-SEG-22 (GET /me/matriculas) y los casos propuestos
// CP-PRO-16, CP-CUR-11 y CP-CUR-12 (#163, P-85: pendientes de aprobación de NOVIT).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface CursoCatalogo {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
  obligatorio: boolean;
  propio: boolean;
  categoria: { id: string; nombre: string };
  puede_inscribirse: boolean;
  bloqueo: { bloqueado: boolean; mensaje: string | null };
  mi_matricula: { id: string; estado: string; estado_visible: { etiqueta: string } } | null;
}

interface MatriculaLista {
  id: string;
  estado: string;
  origen: string;
  obligatorio: boolean;
  avance_pct: number;
  nota_final: number | null;
  nota_minima: number;
  version_curso: number;
  puede_rendir_desde: string | null;
  estado_visible: { codigo: string; etiqueta: string };
  curso: { id: string; codigo: string; titulo: string };
}

describe('HU-T03 · Mis cursos y catálogo (#63)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let seguridad: string;
  let emergencias: string;
  /** Norma: trabajadora de Andina (Planta Lima). Juan: trabajador de Andina. */
  let norma: string;
  let juan: string;
  /** Supervisor de Planta Lima sin el rol trabajador (CP-SEG-22). */
  let supervisorSolo: string;
  type Clave =
    | 'sst'
    | 'epp'
    | 'alt'
    | 'loto'
    | 'inc'
    | 'rcp'
    | 'propio'
    | 'borrador'
    | 'borradorPropio'
    | 'archivado'
    | 'otraEmpresa'
    | 'libre'
    | 'libre2'
    | 'libre3';
  const c = {} as Record<Clave, CursoCreado>;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    seguridad = await crearCategoria(bd, 'Seguridad');
    emergencias = await crearCategoria(bd, 'Emergencias');

    const rolDe = async (clave: string) =>
      (await bd.rol.findUniqueOrThrow({ where: { clave } })).id;
    const usuario = async (
      nombres: string,
      paterno: string,
      roles: { clave: string; sede?: string }[],
    ) => {
      const u = await bd.usuario.create({
        data: {
          empresa_id: e.andina,
          sede_id: e.sedes.lima,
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
    norma = await usuario('Norma', 'Quispe', [{ clave: 'trabajador' }]);
    juan = await usuario('Juan', 'Pérez', [{ clave: 'trabajador' }]);
    supervisorSolo = await usuario('Luis', 'Rojas', [{ clave: 'supervisor', sede: e.sedes.lima }]);
    // RN-EVA-04: la nota mínima de Andina se copia en las matrículas de cursos generales.
    await bd.empresa.update({ where: { id: e.andina }, data: { nota_minima: 13 } });

    const s = e.sufijo;
    const general = (titulo: string, extra: Partial<Parameters<typeof crearCurso>[1]> = {}) =>
      crearCurso(bd, { categoria: seguridad, titulo: `${titulo} ${s}`, ...extra });
    c.sst = await general('Seguridad y Salud en el Trabajo (SST)', {
      obligatorio: true,
      evaluacion: {},
      modulos: [4, 3],
    });
    c.epp = await general('Uso correcto de EPP', { obligatorio: true });
    c.alt = await general('Trabajos en altura', { version: 3 });
    c.loto = await general('Riesgo eléctrico y bloqueo LOTO');
    c.inc = await general('Prevención y control de incendios', {
      categoria: emergencias,
      obligatorio: true,
      evaluacion: { espera_horas: 24 },
    });
    c.rcp = await general('Primeros auxilios y RCP', { categoria: emergencias });
    c.propio = await crearCurso(bd, {
      categoria: seguridad,
      titulo: `Inducción Andina AND1 ${s}`,
      empresa: e.andina,
      evaluacion: { nota_minima: 16 },
      version: 2,
    });
    c.borrador = await general('Curso en borrador', { estado: 'borrador' });
    c.borradorPropio = await crearCurso(bd, {
      categoria: seguridad,
      titulo: `Borrador Andina ${s}`,
      empresa: e.andina,
      estado: 'borrador',
    });
    c.archivado = await general('Curso archivado', { estado: 'archivado', modulos: [2] });
    c.otraEmpresa = await crearCurso(bd, {
      categoria: seguridad,
      titulo: `Curso de Arequipa ${s}`,
      empresa: e.arequipa,
    });
    c.libre = await general('Manejo defensivo');
    c.libre2 = await general('Ergonomía en oficinas');
    c.libre3 = await general('Orden y limpieza 5S');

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
      usuarioId === null ? r : r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => conSesion(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object) =>
        conSesion(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
    };
  };

  const catalogo = async (usuario: string, query = '') => {
    const r = await como(usuario).get(`/cursos${query}`);
    expect(r.status).toBe(200);
    return r.body as {
      datos: CursoCatalogo[];
      total: number;
      categorias: { id: string }[];
      recomendados: string[];
    };
  };
  const misCursos = async (usuario: string) => {
    const r = await como(usuario).get('/me/matriculas');
    expect(r.status).toBe(200);
    return r.body as { datos: MatriculaLista[]; total: number };
  };
  const ids = (lista: { id: string }[]) => lista.map((x) => x.id);
  const mios = (lista: CursoCatalogo[]) => lista.filter((x) => x.titulo.endsWith(e.sufijo));

  // ── Sesión y roles ──────────────────────────────────────────────────────────

  it('sin sesión, el catálogo y Mis cursos responden 401', async () => {
    expect((await como(null).get('/cursos')).status).toBe(401);
    expect((await como(null).get('/me/matriculas')).status).toBe(401);
    expect((await como(null).post('/me/matriculas', { curso_id: c.libre.id })).status).toBe(401);
  });

  it('CP-SEG-22: un supervisor sin el rol trabajador recibe 403 en /me/matriculas; con el rol trabajador ve sus propios cursos', async () => {
    const r = await como(supervisorSolo).get('/me/matriculas');
    expect(r.status).toBe(403);
    expect(r.body.error.codigo).toBe('SIN_PERMISO');
    expect(
      (await como(supervisorSolo).post('/me/matriculas', { curso_id: c.libre.id })).status,
    ).toBe(403);

    // Pedro Salazar: supervisor de Planta Lima y trabajador (escenario de HU-A02).
    const mat = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: e.usuarios.supervisorLima,
      curso: c.loto.id,
      estado: 'en_curso',
      avance: 20,
    });
    const usuarios = await como(e.usuarios.supervisorLima).get('/usuarios');
    expect(usuarios.status).toBe(200);
    const propios = await misCursos(e.usuarios.supervisorLima);
    expect(ids(propios.datos)).toEqual([mat]);
  });

  it('RN-SEG-08: los 5 roles leen el catálogo; el supervisor sin rol trabajador no puede inscribirse', async () => {
    for (const u of [
      norma,
      supervisorSolo,
      e.usuarios.adminAndina,
      e.usuarios.adminFeSeguros,
      e.usuarios.superadmin,
    ]) {
      const r = await catalogo(u);
      expect(ids(r.datos)).toContain(c.libre.id);
    }
    const sup = await catalogo(supervisorSolo);
    expect(sup.datos.every((x) => !x.puede_inscribirse && x.mi_matricula === null)).toBe(true);
  });

  // ── CP-CUR-12 (propuesto) y RN-SEG-08: visibilidad ───────────────────────────

  it('CP-CUR-12 (propuesto): el catálogo muestra solo los publicados generales y propios; borrador y otra empresa responden 404', async () => {
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: juan,
      curso: c.archivado.id,
      estado: 'en_curso',
      avance: 50,
    });
    const r = await catalogo(norma);
    const vistos = ids(r.datos);
    expect(vistos).toEqual(expect.arrayContaining([c.sst.id, c.propio.id, c.libre.id]));
    for (const oculto of [c.borrador, c.borradorPropio, c.archivado, c.otraEmpresa]) {
      expect(vistos).not.toContain(oculto.id);
    }
    expect(r.datos.every((x) => x.estado === 'publicado')).toBe(true);
    expect(r.datos.find((x) => x.id === c.propio.id)?.propio).toBe(true);
    expect(r.datos.find((x) => x.id === c.sst.id)?.propio).toBe(false);

    for (const id of [c.borrador.id, c.otraEmpresa.id, c.archivado.id]) {
      const d = await como(norma).get(`/cursos/${id}`);
      expect(d.status).toBe(404);
      expect(d.body.error.codigo).toBe('NO_ENCONTRADO');
    }
    expect((await como(norma).get('/cursos/no-es-un-id')).status).toBe(404);

    // RN-CUR-04: Juan sigue con su curso archivado desde Mis cursos.
    const deJuan = await misCursos(juan);
    expect(deJuan.datos.map((m) => m.curso.id)).toContain(c.archivado.id);
    const detalle = await como(juan).get(`/cursos/${c.archivado.id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.body.estado).toBe('archivado');
    expect(detalle.body.mi_matricula.estado).toBe('en_curso');
    expect(detalle.body.modulos[0].lecciones).toHaveLength(2);
    expect(detalle.body.puede_inscribirse).toBe(false);
  });

  it('RN-SEG-08: un trabajador de otra empresa no ve los cursos propios de Andina ni sus matrículas', async () => {
    const r = await catalogo(e.usuarios.joseArequipa);
    expect(ids(r.datos)).toContain(c.otraEmpresa.id);
    expect(ids(r.datos)).not.toContain(c.propio.id);
    expect((await como(e.usuarios.joseArequipa).get(`/cursos/${c.propio.id}`)).status).toBe(404);
    const inscribir = await como(e.usuarios.joseArequipa).post('/me/matriculas', {
      curso_id: c.propio.id,
    });
    expect(inscribir.status).toBe(404);
    const propios = await misCursos(e.usuarios.joseArequipa);
    expect(propios.datos.every((m) => m.curso.id !== c.archivado.id)).toBe(true);
  });

  it('RN-SEG-08: el admin de empresa ve sus borradores con ?estado=borrador, no los del catálogo general; el trabajador recibe 403', async () => {
    const r = await catalogo(e.usuarios.adminAndina, '?estado=borrador');
    expect(ids(r.datos)).toContain(c.borradorPropio.id);
    expect(ids(r.datos)).not.toContain(c.borrador.id);
    const sa = await catalogo(e.usuarios.superadmin, '?estado=borrador');
    expect(ids(sa.datos)).toEqual(expect.arrayContaining([c.borrador.id, c.borradorPropio.id]));
    const archivados = await catalogo(e.usuarios.adminAndina, '?estado=archivado');
    expect(ids(archivados.datos)).not.toContain(c.archivado.id);

    const tr = await como(norma).get('/cursos?estado=borrador');
    expect(tr.status).toBe(403);
    expect(tr.body.error.codigo).toBe('SIN_PERMISO');
    expect((await como(norma).get('/cursos?estado=otro')).status).toBe(422);

    // Detalle: el AE abre su borrador; el del catálogo general, no.
    expect((await como(e.usuarios.adminAndina).get(`/cursos/${c.borradorPropio.id}`)).status).toBe(
      200,
    );
    expect((await como(e.usuarios.adminAndina).get(`/cursos/${c.borrador.id}`)).status).toBe(404);
    expect((await como(e.usuarios.superadmin).get(`/cursos/${c.borrador.id}`)).status).toBe(200);
  });

  it('RN-SEG-08: la aseguradora ve los propios de sus empresas; otra aseguradora no', async () => {
    const fe = await catalogo(e.usuarios.adminFeSeguros);
    expect(ids(fe.datos)).toEqual(expect.arrayContaining([c.propio.id, c.otraEmpresa.id]));
    const sur = await catalogo(e.usuarios.adminSur);
    expect(ids(sur.datos)).not.toContain(c.propio.id);
    expect(ids(sur.datos)).toContain(c.libre.id);
  });

  // ── CP-CUR-11 (propuesto): búsqueda y filtros ───────────────────────────────

  it('CP-CUR-11 (propuesto): busca sin mayúsculas ni tildes, filtra por categoría y marca Continuar o Inscribirme', async () => {
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: norma,
      curso: c.sst.id,
      estado: 'en_curso',
      avance: 42.86,
    });
    const altura = await catalogo(norma, '?q=ALTURA');
    expect(mios(altura.datos).map((x) => x.id)).toEqual([c.alt.id]);
    const prevencion = await catalogo(norma, '?q=prevencion');
    expect(mios(prevencion.datos).map((x) => x.id)).toEqual([c.inc.id]);
    const porCodigo = await catalogo(norma, `?q=${c.loto.codigo.toLowerCase()}`);
    expect(ids(porCodigo.datos)).toEqual([c.loto.id]);

    const emerg = await catalogo(norma, `?categoria_id=${emergencias}`);
    expect(ids(emerg.datos).sort()).toEqual([c.inc.id, c.rcp.id].sort());
    const todos = await catalogo(norma);
    expect(ids(todos.categorias)).toEqual(expect.arrayContaining([seguridad, emergencias]));
    expect(ids(todos.datos)).toEqual(
      expect.arrayContaining(
        [c.sst, c.epp, c.alt, c.loto, c.inc, c.rcp, c.propio].map((x) => x.id),
      ),
    );
    expect(todos.total).toBe(todos.datos.length);

    const sst = todos.datos.find((x) => x.id === c.sst.id);
    expect(sst?.mi_matricula?.estado_visible.etiqueta).toBe('En curso');
    expect(sst?.puede_inscribirse).toBe(false);
    // Los no obligatorios sin matrícula ofrecen «Inscribirme»; los obligatorios, no (#154).
    for (const libre of [c.alt, c.loto, c.rcp, c.propio]) {
      expect(todos.datos.find((x) => x.id === libre.id)?.puede_inscribirse).toBe(true);
    }
    for (const obligatorio of [c.epp, c.inc]) {
      const x = todos.datos.find((y) => y.id === obligatorio.id);
      expect(x?.obligatorio).toBe(true);
      expect(x?.puede_inscribirse).toBe(false);
    }
    // RN-RUT-04: el campo de bloqueo viaja aunque todavía no haya rutas (etapa 3).
    expect(todos.datos.every((x) => !x.bloqueo.bloqueado)).toBe(true);
  });

  // ── RN-RUT-05 (T-85 #440): «Recomendados para tu puesto» ────────────────────

  describe('RN-RUT-05 · Recomendados para tu puesto (T-85 #440, P-178 #433)', () => {
    let ana: string;
    let puesto: string;
    let rutas: Record<'primera' | 'segunda', string>;

    const ruta = async (
      nombre: string,
      cursos: CursoCreado[],
      asignacion: { tipo: 'puesto' | 'sede' | 'usuario'; objetivo_id: string },
      estado: 'activa' | 'borrador' | 'archivada' = 'activa',
      empresa = e.andina,
    ) => {
      const r = await bd.ruta.create({
        data: {
          empresa_id: empresa,
          nombre: `${nombre} ${e.sufijo}`,
          estado,
          cursos: { create: cursos.map((x, i) => ({ curso_id: x.id, orden: i + 1 })) },
        },
      });
      await bd.rutaAsignacion.create({ data: { ruta_id: r.id, ...asignacion } });
      return r.id;
    };
    const crearPuesto = async (nombre: string, empresa = e.andina) =>
      (
        await bd.puesto.create({
          data: {
            empresa_id: empresa,
            nombre: `${nombre} ${e.sufijo}`,
            nivel: 'operativo',
            alto_riesgo: true,
          },
        })
      ).id;

    beforeAll(async () => {
      puesto = await crearPuesto('Soldador');
      const otro = await crearPuesto('Almacenero');
      ana = (
        await bd.usuario.create({
          data: {
            empresa_id: e.andina,
            sede_id: e.sedes.lima,
            puesto_id: puesto,
            tipo_documento: 'dni',
            nro_documento: String(Math.floor(10_000_000 + Math.random() * 89_999_999)),
            nombres: 'Ana',
            apellido_paterno: 'Flores',
            estado: 'activo',
            origen: 'manual',
            debe_cambiar_password: false,
          },
        })
      ).id;
      await bd.usuarioRol.create({
        data: {
          usuario_id: ana,
          rol_id: (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id,
        },
      });
      const delPuesto = { tipo: 'puesto', objetivo_id: puesto } as const;
      rutas = {
        primera: await ruta('Soldadura', [c.rcp, c.alt, c.archivado], delPuesto),
        segunda: await ruta('Planta', [c.alt, c.propio], delPuesto),
      };
      // Nada de esto cuenta: otro puesto, la sede, su persona, y rutas que no están activas.
      await ruta('Almacén', [c.loto], { tipo: 'puesto', objetivo_id: otro });
      await ruta('Sede', [c.libre], { tipo: 'sede', objetivo_id: e.sedes.lima });
      await ruta('Personal', [c.libre2], { tipo: 'usuario', objetivo_id: ana });
      await ruta('Borrador', [c.libre3], delPuesto, 'borrador');
      await ruta('Archivada', [c.epp], delPuesto, 'archivada');
    });

    afterAll(async () => {
      await bd.ruta.updateMany({
        where: { empresa_id: e.andina, nombre: { endsWith: e.sufijo } },
        data: { estado: 'archivada' },
      });
    });

    it('CP-CUR-21: los cursos publicados de las rutas activas de mi puesto, sin repetir y en el orden de las rutas', async () => {
      const r = await catalogo(ana);
      expect(r.recomendados).toEqual([c.rcp.id, c.alt.id, c.propio.id]);
      expect(ids(r.datos)).toEqual(expect.arrayContaining(r.recomendados));
    });

    it('CP-CUR-21: con una búsqueda solo lista los que están en la respuesta', async () => {
      expect((await catalogo(ana, '?q=altura')).recomendados).toEqual([c.alt.id]);
      expect((await catalogo(ana, `?categoria_id=${emergencias}`)).recomendados).toEqual([
        c.rcp.id,
      ]);
    });

    it('CP-CUR-21: sin puesto, sin el rol trabajador o en otra empresa, vacío (RN-SEG-08)', async () => {
      for (const u of [norma, supervisorSolo, e.usuarios.adminAndina, e.usuarios.adminArequipa]) {
        expect((await catalogo(u)).recomendados).toEqual([]);
      }
    });

    it('RN-SEG-08: la ruta de otra empresa para un puesto del mismo nombre no recomienda nada', async () => {
      await ruta(
        'Ajena',
        [c.sst],
        { tipo: 'puesto', objetivo_id: e.puestos.soldadorArequipa },
        'activa',
        e.arequipa,
      );
      expect((await catalogo(ana)).recomendados).not.toContain(c.sst.id);
    });

    it('CP-CUR-21: al archivar la ruta sus cursos dejan de recomendarse', async () => {
      await bd.ruta.update({ where: { id: rutas.primera }, data: { estado: 'archivada' } });
      expect((await catalogo(ana)).recomendados).toEqual([c.alt.id, c.propio.id]);
    });
  });

  // ── CP-PRO-11 y RN-PRO-10: autoinscripción ──────────────────────────────────

  it('CP-PRO-11: se inscribe solo en un curso general no obligatorio; la segunda vez responde 409; borrador y otra empresa no crean matrícula', async () => {
    const r = await como(norma).post('/me/matriculas', { curso_id: c.rcp.id });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      origen: 'autoinscripcion',
      estado: 'no_iniciado',
      avance_pct: 0,
      obligatorio: false,
      // RN-EVA-04: curso general → nota mínima de la empresa.
      nota_minima: 13,
      version_curso: 1,
      fecha_limite: null,
      estado_visible: { codigo: 'no_iniciado', etiqueta: 'No iniciado' },
    });
    const otra = await como(norma).post('/me/matriculas', { curso_id: c.rcp.id });
    expect(otra.status).toBe(409);
    expect(otra.body.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_MATRICULA.yaMatriculado,
    });
    for (const curso of [c.borrador, c.otraEmpresa]) {
      const x = await como(norma).post('/me/matriculas', { curso_id: curso.id });
      expect(x.status).toBe(404);
      expect(x.body.error.codigo).toBe('NO_ENCONTRADO');
    }
    const filas = await bd.matricula.findMany({
      where: {
        usuario_id: norma,
        curso_id: { in: [c.rcp.id, c.borrador.id, c.otraEmpresa.id] },
      },
    });
    expect(filas).toHaveLength(1);
    expect(filas[0]?.origen).toBe('autoinscripcion');
  });

  it('RN-EVA-04 y RN-CUR-05: en un curso propio copia la nota mínima de la evaluación y la versión del curso', async () => {
    const r = await como(juan).post('/me/matriculas', { curso_id: c.propio.id });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ nota_minima: 16, version_curso: 2 });
    const alt = await como(juan).post('/me/matriculas', { curso_id: c.alt.id });
    expect(alt.body).toMatchObject({ nota_minima: 13, version_curso: 3 });
  });

  it('RN-PRO-10 (#154): un curso obligatorio no admite autoinscripción; RN-CUR-04: uno archivado tampoco', async () => {
    const obligatorio = await como(juan).post('/me/matriculas', { curso_id: c.epp.id });
    expect(obligatorio.status).toBe(409);
    expect(obligatorio.body.error.mensaje).toBe(MENSAJES_MATRICULA.obligatorio);
    const archivado = await como(norma).post('/me/matriculas', { curso_id: c.archivado.id });
    expect(archivado.status).toBe(409);
    expect(archivado.body.error.mensaje).toBe(MENSAJES_MATRICULA.archivado);
    expect(
      await bd.matricula.count({ where: { usuario_id: norma, curso_id: c.archivado.id } }),
    ).toBe(0);
  });

  it('RN-RUT-03: con el curso aprobado y vigente no se crea otra matrícula', async () => {
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: juan,
      curso: c.libre2.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 17,
    });
    const r = await como(juan).post('/me/matriculas', { curso_id: c.libre2.id });
    expect(r.status).toBe(409);
    expect(r.body.error.mensaje).toBe(MENSAJES_MATRICULA.yaAprobado);
  });

  it('CP-PRO-07: una sola matrícula abierta por curso; la cerrada convive con una nueva', async () => {
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: juan,
      curso: c.loto.id,
      estado: 'en_curso',
      origen: 'autoinscripcion',
    });
    const repetida = await como(juan).post('/me/matriculas', { curso_id: c.loto.id });
    expect(repetida.status).toBe(409);
    expect(await bd.matricula.count({ where: { usuario_id: juan, curso_id: c.loto.id } })).toBe(1);

    // Otro trabajador con su matrícula cerrada (baja, #10) vuelve y se inscribe: conserva la cerrada.
    const cerrada = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: e.usuarios.elenaCallao,
      curso: c.loto.id,
      estado: 'cerrado',
      avance: 35,
    });
    const nueva = await como(e.usuarios.elenaCallao).post('/me/matriculas', {
      curso_id: c.loto.id,
    });
    expect(nueva.status).toBe(201);
    const filas = await bd.matricula.findMany({
      where: { usuario_id: e.usuarios.elenaCallao, curso_id: c.loto.id },
      orderBy: { creado_en: 'asc' },
    });
    expect(filas.map((f) => f.estado)).toEqual(['cerrado', 'no_iniciado']);
    expect(filas[0]?.id).toBe(cerrada);
  });

  it('RN-PRO-01: dos inscripciones a la vez crean una sola matrícula y la otra responde 409', async () => {
    const [a, b] = await Promise.all([
      como(e.usuarios.rosaLima).post('/me/matriculas', { curso_id: c.libre3.id }),
      como(e.usuarios.rosaLima).post('/me/matriculas', { curso_id: c.libre3.id }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(
      await bd.matricula.count({
        where: { usuario_id: e.usuarios.rosaLima, curso_id: c.libre3.id },
      }),
    ).toBe(1);
  });

  it('POST /me/matriculas valida el cuerpo: sin curso_id responde 422', async () => {
    const r = await como(norma).post('/me/matriculas', {});
    expect(r.status).toBe(422);
    expect(r.body.error.codigo).toBe('VALIDACION');
  });

  // ── CP-PRO-16 (propuesto): Mis cursos ───────────────────────────────────────

  it('CP-PRO-16 (propuesto): Mis cursos con avance entero, estado visible y marca Obligatorio; sin las cerradas', async () => {
    const ana = await bd.usuario.create({
      data: {
        empresa_id: e.andina,
        tipo_documento: 'dni',
        nro_documento: String(Math.floor(10_000_000 + Math.random() * 89_999_999)),
        nombres: 'Ana',
        apellido_paterno: 'Huamán',
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    await bd.usuarioRol.create({
      data: {
        usuario_id: ana.id,
        rol_id: (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id,
      },
    });
    const m = (
      curso: CursoCreado,
      d: Omit<Parameters<typeof crearMatricula>[1], 'empresa' | 'usuario' | 'curso'>,
    ) => crearMatricula(bd, { empresa: e.andina, usuario: ana.id, curso: curso.id, ...d });
    await m(c.sst, { estado: 'en_curso', avance: (3 / 7) * 100, fecha_limite: '2027-01-31' });
    await m(c.epp, { estado: 'no_iniciado' });
    await m(c.alt, { estado: 'aprobado', avance: 100, nota_final: 16 });
    await m(c.loto, { estado: 'completado', avance: 100 });
    const inc = await m(c.inc, { estado: 'completado', avance: 100 });
    const enviado = new Date(Date.now() - 2 * 3_600_000);
    await crearIntento(bd, {
      evaluacion: c.inc.evaluacion ?? '',
      matricula: inc,
      nro: 1,
      nota: 12,
      enviado_en: enviado,
    });
    await m(c.rcp, { estado: 'cerrado', avance: 60 });
    await m(c.libre, { estado: 'en_curso', origen: 'autoinscripcion', avance: 10 });

    const r = await misCursos(ana.id);
    const por = (curso: CursoCreado) => r.datos.find((x) => x.curso.id === curso.id);
    expect(por(c.sst)).toMatchObject({
      avance_pct: 43,
      estado_visible: { etiqueta: 'En curso' },
      obligatorio: true,
      fecha_limite: '2027-01-31',
    });
    expect(por(c.epp)).toMatchObject({
      avance_pct: 0,
      estado_visible: { etiqueta: 'No iniciado' },
    });
    expect(por(c.alt)).toMatchObject({ estado_visible: { etiqueta: 'Aprobado' }, nota_final: 16 });
    expect(por(c.loto)).toMatchObject({
      avance_pct: 100,
      estado_visible: { etiqueta: 'En curso' },
    });
    const desaprobado = por(c.inc);
    expect(desaprobado?.estado_visible.etiqueta).toBe('Desaprobado');
    expect(desaprobado?.estado).toBe('completado');
    expect(new Date(desaprobado?.puede_rendir_desde ?? 0).getTime()).toBe(
      enviado.getTime() + 24 * 3_600_000,
    );
    expect(por(c.rcp)).toBeUndefined();
    // #154: obligatorio si el curso lo es y lo asignó la empresa; la autoinscripción no lo es.
    expect(por(c.epp)?.obligatorio).toBe(true);
    expect(por(c.alt)?.obligatorio).toBe(false);
    expect(por(c.libre)?.obligatorio).toBe(false);
    expect(r.total).toBe(6);
    // Primero lo que está en curso, al final lo aprobado.
    expect(r.datos.at(-1)?.curso.id).toBe(c.alt.id);

    // Juan no ve las matrículas de Ana (propio).
    const deJuan = await misCursos(juan);
    expect(deJuan.datos.every((x) => !ids(r.datos).includes(x.id))).toBe(true);
  });

  // ── OpenAPI ─────────────────────────────────────────────────────────────────

  it('los endpoints de HU-T03 están en OpenAPI', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    const rutas = Object.keys((r.body as { paths: Record<string, unknown> }).paths);
    expect(rutas).toEqual(
      expect.arrayContaining(['/v1/cursos', '/v1/cursos/{id}', '/v1/me/matriculas']),
    );
  });
});
