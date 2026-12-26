import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T02 (#62): GET /me/inicio contra PostgreSQL real, con la RLS de #52 y la API como novit_api.
// Cubre RN-PRO-03 (avance entero), RN-CER-07 (estado visible), RN-SEG-08 (solo lo propio) y los
// casos propuestos CP-PRO-14 y CP-PRO-15 (#163, P-85: pendientes de aprobación de NOVIT), con las
// propuestas de #154 (obligatorio) y #155 (qué muestra Inicio en la etapa 1).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface MatriculaInicio {
  id: string;
  estado: string;
  obligatorio: boolean;
  avance_pct: number;
  fecha_limite: string | null;
  estado_visible: { codigo: string; etiqueta: string };
  curso: { id: string; titulo: string };
}

interface Inicio {
  pendientes: MatriculaInicio[];
  continuar: {
    matricula: MatriculaInicio;
    leccion: {
      id: string;
      titulo: string;
      tipo: string;
      modulo: { titulo: string; orden: number };
    } | null;
    resumen: { lecciones: number; completadas: number; minutos_faltan: number };
    actividad_en: string;
  } | null;
  situacion: {
    por_terminar: { curso_id: string; titulo: string; avance_pct: number }[];
    certificados_vigentes: number;
    proximo_vencimiento: string | null;
  };
}

describe('HU-T02 · Inicio del trabajador (#62)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let norma: string;
  let juan: string;
  let nuevo: string;
  let supervisorSolo: string;
  const c = {} as Record<'sst' | 'epp' | 'alt' | 'rcp' | 'loto' | 'inc', CursoCreado>;
  const m = {} as Record<'sst' | 'epp' | 'alt' | 'rcp' | 'inc', string>;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Seguridad');

    const rolDe = async (clave: string) =>
      (await bd.rol.findUniqueOrThrow({ where: { clave } })).id;
    const usuario = async (nombres: string, paterno: string, rol: string, sede?: string) => {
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
      await bd.usuarioRol.create({
        data: { usuario_id: u.id, rol_id: await rolDe(rol), sede_id: sede ?? null },
      });
      return u.id;
    };
    norma = await usuario('Norma', 'Quispe', 'trabajador');
    juan = await usuario('Juan', 'Pérez', 'trabajador');
    nuevo = await usuario('Carlos', 'Huamán', 'trabajador');
    supervisorSolo = await usuario('Luis', 'Rojas', 'supervisor', e.sedes.lima);

    const s = e.sufijo;
    const curso = (titulo: string, obligatorio: boolean, modulos = [2, 3]) =>
      crearCurso(bd, { categoria, titulo: `${titulo} ${s}`, obligatorio, modulos });
    c.sst = await curso('Seguridad y Salud en el Trabajo (SST)', true);
    c.epp = await curso('Uso correcto de EPP', true);
    c.alt = await curso('Trabajos en altura', true);
    c.rcp = await curso('Primeros auxilios y RCP', false);
    c.loto = await curso('Riesgo eléctrico y bloqueo LOTO', true);
    c.inc = await curso('Prevención y control de incendios', true);

    const de = (
      usuarioId: string,
      cc: CursoCreado,
      d: Partial<Parameters<typeof crearMatricula>[1]>,
    ) =>
      crearMatricula(bd, {
        empresa: e.andina,
        usuario: usuarioId,
        curso: cc.id,
        estado: 'en_curso',
        ...d,
      });
    // CP-PRO-14: Norma.
    m.sst = await de(norma, c.sst, { avance: 40, fecha_limite: '2027-01-31' });
    m.epp = await de(norma, c.epp, { estado: 'no_iniciado', fecha_limite: '2027-01-15' });
    m.alt = await de(norma, c.alt, { estado: 'aprobado', avance: 100, nota_final: 16 });
    m.rcp = await de(norma, c.rcp, { origen: 'autoinscripcion', avance: 20 });
    // Un curso obligatorio por autoinscripción no es obligatorio para ella (#154); cerrado no se ve.
    m.inc = await de(norma, c.inc, { estado: 'cerrado', fecha_limite: '2026-12-20' });
    // Juan, de la misma empresa, con LOTO obligatorio no_iniciado y actividad más reciente.
    await de(juan, c.loto, { estado: 'no_iniciado', fecha_limite: '2026-12-31' });
    const mJuanSst = await de(juan, c.sst, { avance: 10 });

    const avance = async (matricula: string, leccion: string, minutosAtras: number) => {
      const cuando = new Date(Date.now() - minutosAtras * 60_000);
      await bd.progresoLeccion.create({
        data: {
          matricula_id: matricula,
          leccion_id: leccion,
          estado: 'en_curso',
          posicion_seg: 0,
          pct_visto: 30,
          creado_en: cuando,
          actualizado_en: cuando,
        },
      });
    };
    const leccion = (cc: CursoCreado, i: number) => cc.lecciones[i] ?? '';
    // SST: la última vez fue hace 2 días; RCP: hace 1 hora (la última lección que abrió es la 2.1).
    await avance(m.sst, leccion(c.sst, 0), 2 * 24 * 60);
    await avance(m.rcp, leccion(c.rcp, 0), 3 * 60);
    await avance(m.rcp, leccion(c.rcp, 2), 60);
    // Actividad de Juan más reciente que la de Norma: no debe colarse.
    await avance(mJuanSst, leccion(c.sst, 4), 1);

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

  const pedir = (usuarioId: string | null) => {
    const r = request(servidor).get('/v1/me/inicio');
    return usuarioId === null ? r : r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
  };
  const inicioDe = async (usuarioId: string) => {
    const r = await pedir(usuarioId);
    expect(r.status).toBe(200);
    return r.body as Inicio;
  };

  it('CP-PRO-14 (propuesto): pendientes obligatorios por fecha límite y «Continúa donde lo dejaste» con la última lección', async () => {
    const r = await inicioDe(norma);
    // EPP (15/01/2027) y luego SST (31/01/2027); sin ALT (aprobado), RCP (autoinscripción), INC (cerrado).
    expect(r.pendientes.map((x) => x.id)).toEqual([m.epp, m.sst]);
    expect(r.pendientes.map((x) => x.fecha_limite)).toEqual(['2027-01-15', '2027-01-31']);
    expect(r.pendientes.every((x) => x.obligatorio)).toBe(true);
    // RN-PRO-03 y RN-CER-07: avance entero y estado visible, los mismos de Mis cursos.
    expect(r.pendientes[1]).toMatchObject({
      avance_pct: 40,
      estado_visible: { codigo: 'en_curso', etiqueta: 'En curso' },
    });
    expect(r.pendientes[0]?.estado_visible).toEqual({
      codigo: 'no_iniciado',
      etiqueta: 'No iniciado',
    });

    expect(r.continuar?.matricula.id).toBe(m.rcp);
    expect(r.continuar?.matricula.curso.id).toBe(c.rcp.id);
    expect(r.continuar?.matricula.avance_pct).toBe(20);
    expect(r.continuar?.leccion).toEqual({
      id: c.rcp.lecciones[2],
      titulo: 'Lección 2.1',
      tipo: 'texto',
      modulo: { titulo: 'Módulo 2', orden: 2 },
      duracion_min: expect.any(Number) as number,
    });
    // T-159 (#598): lo hecho del curso y «Cómo estoy», solo con lo propio.
    expect(r.continuar?.resumen).toMatchObject({ lecciones: 5, completadas: 0 });
    expect(r.situacion.por_terminar).toHaveLength(3);
    // T-168 (#615): cada curso trae su id para abrirlo desde la ventana.
    expect(r.situacion.por_terminar.map((c) => c.curso_id)).toContain(
      r.continuar?.matricula.curso.id,
    );
    expect(r.situacion).toMatchObject({ certificados_vigentes: 0, proximo_vencimiento: null });
    expect(Date.now() - new Date(r.continuar?.actividad_en ?? 0).getTime()).toBeGreaterThan(
      59 * 60_000,
    );
  });

  it('RN-SEG-08: Norma no ve el curso LOTO de Juan ni su actividad; Juan ve solo lo suyo', async () => {
    const r = await inicioDe(norma);
    const cursos = [...r.pendientes.map((x) => x.curso.id), r.continuar?.matricula.curso.id];
    expect(cursos).not.toContain(c.loto.id);
    expect(r.continuar?.leccion?.id).not.toBe(c.sst.lecciones[4]);

    const deJuan = await inicioDe(juan);
    expect(deJuan.pendientes.map((x) => x.curso.id)).toEqual([c.loto.id, c.sst.id]);
    expect(deJuan.continuar?.matricula.curso.id).toBe(c.sst.id);
    expect(deJuan.continuar?.leccion?.id).toBe(c.sst.lecciones[4]);
  });

  it('RN-SEG-08: un trabajador de otra empresa no ve nada de Andina', async () => {
    const r = await inicioDe(e.usuarios.joseArequipa);
    const todos = [...r.pendientes.map((x) => x.curso.id), r.continuar?.matricula.curso.id];
    for (const cc of Object.values(c)) expect(todos).not.toContain(cc.id);
  });

  it('CP-PRO-15 (propuesto): sin matrículas no hay pendientes ni curso para continuar', async () => {
    expect(await inicioDe(nuevo)).toEqual({
      pendientes: [],
      continuar: null,
      certificados_por_vencer: [],
      situacion: { por_terminar: [], certificados_vigentes: 0, proximo_vencimiento: null },
      repasos: [],
      practicas: [],
    });
  });

  it('una matrícula en_curso sin avance guardado se continúa desde el curso (sin lección)', async () => {
    const otro = await crearCurso(bd, {
      categoria,
      titulo: `Orden y limpieza 5S ${e.sufijo}`,
      modulos: [1],
    });
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: nuevo,
      curso: otro.id,
      estado: 'en_curso',
    });
    const r = await inicioDe(nuevo);
    expect(r.pendientes).toEqual([]);
    expect(r.continuar?.matricula.curso.id).toBe(otro.id);
    expect(r.continuar?.leccion).toBeNull();
  });

  it('roles: sin sesión 401; sin el rol trabajador 403 SIN_PERMISO; con él, 200 (decisión #58)', async () => {
    expect((await pedir(null)).status).toBe(401);
    const r = await pedir(supervisorSolo);
    expect(r.status).toBe(403);
    expect(r.body.error.codigo).toBe('SIN_PERMISO');
    for (const admin of [e.usuarios.adminFeSeguros, e.usuarios.superadmin]) {
      expect((await pedir(admin)).status).toBe(403);
    }
    // El admin de Andina que también es trabajador ve su propio Inicio.
    expect((await pedir(e.usuarios.adminAndina)).status).toBe(200);
  });
});
