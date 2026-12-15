import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import { crearCategoria, crearCurso, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T11 (#85): «Mis rutas» del trabajador, GET /me/rutas, contra PostgreSQL real con la RLS de #52
// y la API como novit_api (#142). Cubre CP-RUT-12, CP-RUT-13, RN-RUT-04 (con dos prerrequisitos,
// P-143 #276), RN-SEG-08 y la propuesta de P-147 (#293).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface CursoDeRuta {
  id: string;
  titulo: string;
  orden: number;
  prerrequisito_curso_id: string | null;
  matricula_id: string | null;
  estado_visible: { codigo: string; etiqueta: string };
  avance_pct: number;
  fecha_limite: string | null;
  bloqueo: { bloqueado: boolean; mensaje: string | null };
}

interface MiRuta {
  id: string;
  nombre: string;
  duracion_min: number;
  cursos_aprobados: number;
  cursos_total: number;
  avance_pct: number;
  cursos: CursoDeRuta[];
}

describe('HU-T11 · Mis rutas (#85)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let colas: ColasMemoria;
  let categoria: string;
  let rolTrabajador: string;
  let n = 0;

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
    colas = app.get<ColasMemoria>(SERVICIO_COLAS);
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (quien: string | null) => {
    const con = (r: request.Test) => (quien === null ? r : r.set(CABECERA_USUARIO_PRUEBA, quien));
    return {
      get: (ruta: string) => con(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo: object = {}) =>
        con(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo: object) =>
        con(request(servidor).patch(`/v1${ruta}`)).send(cuerpo),
    };
  };

  const curso = (titulo: string, empresa: string | null = null): Promise<CursoCreado> => {
    n += 1;
    return crearCurso(bd, {
      categoria,
      titulo: `${titulo} ${String(n)} ${e.sufijo}`,
      empresa,
      modulos: [1],
    });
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

  const trabajador = async (nombres: string, d: { puesto: string; area?: string }) => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: e.andina,
        sede_id: e.sedes.lima,
        area_id: d.area ?? null,
        puesto_id: d.puesto,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: 'Quispe',
        apellido_materno: e.sufijo,
        celular: `+519${String(randomInt(10_000_000, 99_999_999))}`,
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    return u.id;
  };

  /** Ruta activa creada por el admin de la empresa, con sus cursos y prerrequisitos. */
  const rutaActiva = async (
    nombre: string,
    cursos: { curso_id: string; prerrequisito_curso_id?: string | null }[],
    admin = e.usuarios.adminAndina,
  ): Promise<string> => {
    const r = await como(admin).post('/rutas', { nombre: `${nombre} ${String(++n)}`, cursos });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const id = r.body.id as string;
    expect((await como(admin).patch(`/rutas/${id}`, { estado: 'activa' })).status).toBe(200);
    return id;
  };

  const asignar = async (ruta: string, cuerpo: object, admin = e.usuarios.adminAndina) => {
    const r = await como(admin).post(`/rutas/${ruta}/asignaciones`, cuerpo);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    await colas.esperarVacia();
  };

  const misRutas = async (quien: string): Promise<MiRuta[]> => {
    const r = await como(quien).get('/me/rutas');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.total).toBe((r.body.datos as MiRuta[]).length);
    return r.body.datos as MiRuta[];
  };

  const aprobar = (usuario: string, cursoId: string) =>
    bd.matricula.updateMany({
      where: { usuario_id: usuario, curso_id: cursoId },
      data: { estado: 'aprobado', nota_final: 18, avance_pct: 100 },
    });

  it('CP-RUT-12: ve solo la ruta activa, con avance 50 % y los cursos en orden: SST «Aprobado» y ALT «No iniciado», sin candado; no ve la archivada', async () => {
    const p = await puesto('Electricista');
    const juan = await trabajador('Juan', { puesto: p });
    const sst = await curso('Seguridad y Salud en el Trabajo');
    const alt = await curso('Trabajos en altura');
    const ruta = await rutaActiva('Inducción operativa', [
      { curso_id: sst.id },
      { curso_id: alt.id, prerrequisito_curso_id: sst.id },
    ]);
    await asignar(ruta, { tipo: 'puesto', objetivo_id: p, plazo_dias: 30 });
    const archivada = await rutaActiva('Ruta archivada', [{ curso_id: (await curso('LOTO')).id }]);
    await asignar(archivada, { tipo: 'usuario', objetivo_id: juan });
    await como(e.usuarios.adminAndina).patch(`/rutas/${archivada}`, { estado: 'archivada' });

    // Antes de aprobar SST: ALT con candado y avance 0 %.
    const [antes] = await misRutas(juan);
    expect(antes?.cursos[1]?.bloqueo).toEqual({
      bloqueado: true,
      mensaje: `Primero aprueba ${sst.titulo}.`,
    });
    expect(antes?.avance_pct).toBe(0);

    await aprobar(juan, sst.id);
    const rutas = await misRutas(juan);
    expect(rutas.map((r) => r.id)).toEqual([ruta]);
    const [r] = rutas;
    expect(r).toMatchObject({
      cursos_aprobados: 1,
      cursos_total: 2,
      avance_pct: 50,
      duracion_min: 120,
    });
    expect(r?.nombre).toMatch(/^Inducción operativa/);
    expect(r?.cursos.map((c) => [c.id, c.orden, c.estado_visible.etiqueta])).toEqual([
      [sst.id, 1, 'Aprobado'],
      [alt.id, 2, 'No iniciado'],
    ]);
    for (const c of r?.cursos ?? []) {
      expect(c.bloqueo).toEqual({ bloqueado: false, mensaje: null });
      expect(c.matricula_id).not.toBeNull();
      // RN-RUT-02 (P-110): la fecha límite de la asignación con plazo.
      expect(c.fecha_limite).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(r?.cursos[1]?.prerrequisito_curso_id).toBe(sst.id);
  });

  it('RN-RUT-04 y P-143 (#276): con dos prerrequisitos pendientes, «Primero aprueba A y B.»', async () => {
    const p = await puesto('Soldador');
    const ana = await trabajador('Ana', { puesto: p });
    const a = await curso('Inducción');
    const b = await curso('Primeros auxilios');
    const c = await curso('Espacios confinados');
    const r1 = await rutaActiva('Ruta uno', [
      { curso_id: a.id },
      { curso_id: c.id, prerrequisito_curso_id: a.id },
    ]);
    const r2 = await rutaActiva('Ruta dos', [
      { curso_id: b.id },
      { curso_id: c.id, prerrequisito_curso_id: b.id },
    ]);
    await asignar(r1, { tipo: 'puesto', objetivo_id: p });
    await asignar(r2, { tipo: 'usuario', objetivo_id: ana });

    const rutas = await misRutas(ana);
    expect(rutas.map((r) => r.id)).toEqual([r1, r2]);
    const candado = rutas.map((r) => r.cursos.find((x) => x.id === c.id)?.bloqueo);
    expect(candado[0]).toEqual(candado[1]);
    expect(candado[0]?.bloqueado).toBe(true);
    expect(candado[0]?.mensaje).toMatch(/^Primero aprueba .+ y .+\.$/);
    expect(candado[0]?.mensaje).toContain(a.titulo);
    expect(candado[0]?.mensaje).toContain(b.titulo);

    await aprobar(ana, a.id);
    const despues = (await misRutas(ana))[0]?.cursos.find((x) => x.id === c.id)?.bloqueo;
    expect(despues).toEqual({ bloqueado: true, mensaje: `Primero aprueba ${b.titulo}.` });
  });

  it('RN-RUT-02: la misma ruta asignada por puesto, área y a su nombre aparece una sola vez', async () => {
    const p = await puesto('Mecánico');
    const luz = await trabajador('Luz', { puesto: p, area: e.areas.operaciones });
    const ruta = await rutaActiva('Mantenimiento', [
      { curso_id: (await curso('Herramientas')).id },
    ]);
    await asignar(ruta, { tipo: 'puesto', objetivo_id: p });
    await asignar(ruta, { tipo: 'area', objetivo_id: e.areas.operaciones });
    await asignar(ruta, { tipo: 'usuario', objetivo_id: luz });
    expect((await misRutas(luz)).filter((r) => r.id === ruta)).toHaveLength(1);
  });

  it('P-147 (#293): «Vencido» no cuenta en el avance; sin matrícula visible, «No iniciado»; un curso eliminado no aparece', async () => {
    const p = await puesto('Operador');
    const rita = await trabajador('Rita', { puesto: p });
    const vencido = await curso('Extintores');
    const cerrado = await curso('Ergonomía');
    const eliminado = await curso('Curso eliminado');
    const ruta = await rutaActiva('Planta', [
      { curso_id: vencido.id },
      { curso_id: cerrado.id },
      { curso_id: eliminado.id },
    ]);
    await asignar(ruta, { tipo: 'puesto', objetivo_id: p });
    await bd.matricula.updateMany({
      where: { usuario_id: rita, curso_id: vencido.id },
      data: { estado: 'vencido', nota_final: 17, avance_pct: 100 },
    });
    await bd.matricula.updateMany({
      where: { usuario_id: rita, curso_id: cerrado.id },
      data: { estado: 'cerrado' },
    });
    await bd.curso.update({ where: { id: eliminado.id }, data: { eliminado_en: new Date() } });

    const [r] = await misRutas(rita);
    expect(r).toMatchObject({ cursos_aprobados: 0, cursos_total: 2, avance_pct: 0 });
    expect(r?.cursos.map((c) => [c.id, c.estado_visible.codigo, c.matricula_id === null])).toEqual([
      [vencido.id, 'vencido', false],
      [cerrado.id, 'no_iniciado', true],
    ]);
  });

  it('CP-RUT-13: sin rutas asignadas responde una lista vacía', async () => {
    const pepe = await trabajador('Pepe', { puesto: await puesto('Almacenero') });
    const r = await como(pepe).get('/me/rutas');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ datos: [], total: 0 });
  });

  it('RN-SEG-08: solo lo propio; las rutas de otro trabajador y de otra empresa no aparecen', async () => {
    const p = await puesto('Pintor');
    const propio = await trabajador('Carla', { puesto: p });
    const otro = await trabajador('Diego', { puesto: await puesto('Pintor') });
    const suya = await rutaActiva('Pintura', [{ curso_id: (await curso('Pinturas')).id }]);
    await asignar(suya, { tipo: 'puesto', objetivo_id: p });

    // Ruta de Arequipa asignada a toda su sede: José la ve; nadie de Andina.
    const deArequipa = await rutaActiva(
      'Arequipa',
      [{ curso_id: (await curso('Altura Arequipa', e.arequipa)).id }],
      e.usuarios.adminArequipa,
    );
    await asignar(
      deArequipa,
      { tipo: 'sede', objetivo_id: e.sedes.cayma },
      e.usuarios.adminArequipa,
    );

    expect((await misRutas(propio)).map((r) => r.id)).toEqual([suya]);
    expect((await misRutas(otro)).map((r) => r.id)).not.toContain(suya);
    const jose = (await misRutas(e.usuarios.joseArequipa)).map((r) => r.id);
    expect(jose).toContain(deArequipa);
    expect(jose).not.toContain(suya);
    for (const quien of [propio, otro, e.usuarios.rosaLima]) {
      expect((await misRutas(quien)).map((r) => r.id)).not.toContain(deArequipa);
    }
  });

  it('07 §5: solo el rol trabajador; sin sesión, 401', async () => {
    for (const quien of [
      e.usuarios.adminArequipa,
      e.usuarios.adminFeSeguros,
      e.usuarios.superadmin,
    ]) {
      const r = await como(quien).get('/me/rutas');
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
    }
    expect((await como(null).get('/me/rutas')).status).toBe(401);
    // Un supervisor que también es trabajador sí la usa (decisión #58).
    expect((await como(e.usuarios.supervisorLima).get('/me/rutas')).status).toBe(200);
  });
});
