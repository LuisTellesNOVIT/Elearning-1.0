import { claveDeMarca } from './datos-acceso.js';
import 'reflect-metadata';
import { createHash, randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { fechaDeLima } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-A01 (#71): GET /tablero contra PostgreSQL real, con la RLS de #52 y la API como novit_api.
// Cubre RN-REP-04 (la función única de cumplimiento), RN-SEG-08 (alcance por rol), la parte del
// Tablero de CP-REP-03, CP-REP-04 y CP-REP-05, y el caso propuesto CP-REP-06 (P-108 #206, pendiente
// de aprobación de NOVIT), con las propuestas de P-96, P-97, P-99 y P-127 #228.

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface Cumplimiento {
  asignados: number;
  cumplen: number;
  porcentaje: number | null;
}
interface Uso {
  activos: number;
  con_cuenta: number;
  por_activar: number;
  bloqueados: number;
  ingreso_7d: number;
  ingreso_30d: number;
}
interface Tablero {
  fecha_corte: string;
  alcance: string;
  empresa: { id: string; razon_social: string } | null;
  usuarios: Uso;
  aprobaciones: { mes: number; mes_anterior: number; horas_mes: number };
  cumplimiento: Cumplimiento;
  trabajadores: { trabajadores: number; al_dia: number };
  vencimientos: { vencidos: number; por_vencer: number };
  por_sede: ({
    sede_id: string | null;
    nombre: string;
    empresa_id: string | null;
    empresa: string | null;
  } & Cumplimiento)[];
  cursos_criticos: ({ curso_id: string; titulo: string; alto_riesgo: boolean } & Cumplimiento)[];
  por_empresa: ({
    empresa_id: string;
    razon_social: string;
    usuarios: Uso;
    trabajadores: { trabajadores: number; al_dia: number };
    vencimientos: { vencidos: number; por_vencer: number };
  } & Cumplimiento)[];
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const isoDia = (d: Date) => d.toISOString().slice(0, 10);
const HOY = fechaDeLima(new Date());
const masDias = (n: number) => isoDia(new Date(HOY.getTime() + n * 86_400_000));

describe('HU-A01 · Tablero (#71)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let categoria: string;
  /** CP-REP-03 y alcance (CP-REP-06). */
  let e: Escenario;
  /** CP-REP-04. */
  let e4: Escenario;
  /** CP-REP-05. */
  let e5: Escenario;
  let sst: CursoCreado;
  let rcp: CursoCreado;
  let rolTrabajador: string;

  const trabajador = async (
    empresa: string,
    sede: string | null,
    nombres: string,
    estado: 'activo' | 'inactivo' | 'pre_matriculado' = 'activo',
  ) => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        sede_id: sede,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: 'Prueba',
        estado,
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    return u.id;
  };

  const certificar = async (
    matricula: string,
    estado: 'vigente' | 'por_vencer' | 'vencido' | 'revocado',
    emitido = '2025-12-20',
  ) => {
    const m = await bd.matricula.findUniqueOrThrow({
      where: { id: matricula },
      include: { curso: { select: { codigo: true } } },
    });
    const codigo = `FS-${m.curso.codigo}-2026-${Array.from({ length: 8 }, () => CROCKFORD[randomInt(0, 32)]).join('')}`;
    const emitidoEn = new Date(`${emitido}T00:00:00Z`);
    return (
      await bd.certificado.create({
        data: {
          empresa_id: m.empresa_id,
          matricula_id: m.id,
          usuario_id: m.usuario_id,
          curso_id: m.curso_id,
          codigo,
          nota: 16,
          emitido_en: emitidoEn,
          vence_en: new Date(emitidoEn.getTime() + 365 * 86_400_000),
          estado,
          pdf_key: `certificados/prueba/${codigo}.pdf`,
          hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
        },
      })
    ).id;
  };

  /** Matrícula aprobada con su certificado en ese estado. */
  const conCertificado = async (
    empresa: string,
    usuario: string,
    curso: string,
    estado: 'vigente' | 'por_vencer' | 'vencido',
  ) => {
    const m = await crearMatricula(bd, {
      empresa,
      usuario,
      curso,
      estado: estado === 'vencido' ? 'vencido' : 'aprobado',
      avance: 100,
      nota_final: 16,
    });
    await certificar(m, estado);
    return m;
  };

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
    categoria = await crearCategoria(bd, 'Tablero');
    [e, e4, e5] = [await crearEscenario(bd), await crearEscenario(bd), await crearEscenario(bd)];
    sst = await crearCurso(bd, { categoria, titulo: `SST ${e.sufijo}`, obligatorio: true });
    rcp = await crearCurso(bd, { categoria, titulo: `RCP ${e.sufijo}`, obligatorio: false });

    // CP-REP-03: 10 pares de trabajador activo y SST (5 en Planta Lima, 5 en Planta Callao): 6
    // Aprobado, 1 Por vencer, 1 Vencido, 1 En curso y 1 No iniciado.
    const estados = [
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'por_vencer',
      'vencido',
      'en_curso',
      'no_iniciado',
    ] as const;
    for (const [i, estado] of estados.entries()) {
      const sede = i < 5 ? e.sedes.lima : e.sedes.callao;
      const u = await trabajador(e.andina, sede, `Trabajador ${i + 1}`);
      if (estado === 'en_curso' || estado === 'no_iniciado') {
        await crearMatricula(bd, { empresa: e.andina, usuario: u, curso: sst.id, estado });
      } else {
        await conCertificado(e.andina, u, sst.id, estado);
      }
    }
    // Las 3 que no cuentan: una matrícula cerrada, una de un usuario inactivo y una de un curso no
    // obligatorio.
    const cerrada = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: await trabajador(e.andina, e.sedes.lima, 'Cerrada'),
      curso: sst.id,
      estado: 'cerrado',
    });
    await certificar(cerrada, 'vigente');
    await conCertificado(
      e.andina,
      await trabajador(e.andina, e.sedes.lima, 'Inactivo', 'inactivo'),
      sst.id,
      'vigente',
    );
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: e.usuarios.rosaLima,
      curso: rcp.id,
      estado: 'en_curso',
    });
    // Otra empresa de FeSeguros (Constructora Arequipa): José con SST vencido. Y Minera del Sur, de
    // otra aseguradora, con SST aprobado.
    await conCertificado(e.arequipa, e.usuarios.joseArequipa, sst.id, 'vencido');
    await conCertificado(
      e.mineraSur,
      await trabajador(e.mineraSur, null, 'Minero'),
      sst.id,
      'vigente',
    );

    const config = configuracionDePrueba({ DATABASE_URL: url });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
  }, 180_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const pedir = (usuarioId: string | null, consulta = '') => {
    const r = request(servidor).get(`/v1/tablero${consulta}`);
    return usuarioId === null ? r : r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
  };
  const tableroDe = async (usuarioId: string, consulta = '') => {
    const r = await pedir(usuarioId, consulta);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as Tablero;
  };
  const sede = (t: Tablero, id: string | null) => t.por_sede.find((s) => s.sede_id === id);

  it('CP-REP-03 (Tablero): 70 %; la cerrada, el inactivo y el curso no obligatorio no cuentan; cada sede con la misma fórmula', async () => {
    const t = await tableroDe(e.usuarios.adminAndina);
    expect(t.alcance).toBe('empresa');
    expect(t.empresa).toEqual({ id: e.andina, razon_social: 'Empresa Andina S.A.C.' });
    expect(t.fecha_corte).toBe(isoDia(HOY));
    expect(t.cumplimiento).toEqual({ asignados: 10, cumplen: 7, porcentaje: 70 });
    // De mayor a menor cumplimiento: Lima 5 de 5, Callao 2 de 5.
    expect(t.por_sede).toEqual([
      {
        sede_id: e.sedes.lima,
        nombre: 'Planta Lima',
        empresa_id: e.andina,
        empresa: 'Empresa Andina S.A.C.',
        asignados: 5,
        cumplen: 5,
        porcentaje: 100,
        trabajadores: { trabajadores: 5, al_dia: 5 },
        vencimientos: { vencidos: 0, por_vencer: 0 },
      },
      {
        sede_id: e.sedes.callao,
        nombre: 'Planta Callao',
        empresa_id: e.andina,
        empresa: 'Empresa Andina S.A.C.',
        asignados: 5,
        cumplen: 2,
        porcentaje: 40,
        trabajadores: { trabajadores: 5, al_dia: expect.any(Number) as number },
        vencimientos: { vencidos: 1, por_vencer: 1 },
      },
    ]);
    // T-169 (#617): los usuarios no dados de baja de la empresa, la misma cuenta de Clientes (P-127).
    const activos = await bd.usuario.count({
      where: { empresa_id: e.andina, eliminado_en: null, estado: { not: 'inactivo' } },
    });
    expect(t.usuarios.activos).toBe(activos);
    expect(t.usuarios.con_cuenta + t.usuarios.por_activar + t.usuarios.bloqueados).toBe(activos);
    // Vencidos y por vencer (RN-CER-04): uno de cada uno; RCP de Rosa (no obligatorio) no suma.
    expect(t.vencimientos).toEqual({ vencidos: 1, por_vencer: 1 });
    expect(t.cursos_criticos).toEqual([
      {
        curso_id: sst.id,
        titulo: sst.titulo,
        alto_riesgo: false,
        asignados: 10,
        cumplen: 7,
        porcentaje: 70,
      },
    ]);
  });

  it('CP-REP-06 (propuesto) y RN-SEG-08: la supervisora ve solo Planta Lima', async () => {
    const t = await tableroDe(e.usuarios.supervisorLima);
    expect(t.alcance).toBe('sede');
    expect(t.cumplimiento).toEqual({ asignados: 5, cumplen: 5, porcentaje: 100 });
    expect(t.por_sede.map((s) => s.sede_id)).toEqual([e.sedes.lima]);
    // T-169 (#617): el supervisor cuenta solo a los usuarios de sus sedes (RN-SEG-08).
    expect(t.usuarios.activos).toBe(
      await bd.usuario.count({
        where: { sede_id: e.sedes.lima, eliminado_en: null, estado: { not: 'inactivo' } },
      }),
    );
    expect(t.vencimientos).toEqual({ vencidos: 0, por_vencer: 0 });
    // Su propia empresa por empresa_id: igual. Otra empresa: 404.
    expect(
      (await tableroDe(e.usuarios.supervisorLima, `?empresa_id=${e.andina}`)).cumplimiento
        .asignados,
    ).toBe(5);
    expect((await pedir(e.usuarios.supervisorLima, `?empresa_id=${e.arequipa}`)).status).toBe(404);
  });

  it('CP-REP-06 (propuesto): el admin de FeSeguros ve el consolidado de sus empresas y una de ellas con empresa_id', async () => {
    const t = await tableroDe(e.usuarios.adminFeSeguros);
    expect(t.alcance).toBe('aseguradora');
    expect(t.empresa).toBeNull();
    // T-169 (#617): el total de usuarios es la suma de sus empresas.
    expect(t.usuarios.activos).toBe(t.por_empresa.reduce((s, x) => s + x.usuarios.activos, 0));
    // Andina 7 de 10 y Arequipa 0 de 1; sin Minera del Sur (otra aseguradora).
    expect(t.cumplimiento).toEqual({ asignados: 11, cumplen: 7, porcentaje: 64 });
    expect(t.vencimientos).toEqual({ vencidos: 2, por_vencer: 1 });
    expect(sede(t, e.sedes.cayma)).toMatchObject({
      nombre: 'Obra Cayma',
      empresa: 'Constructora Arequipa S.A.',
      porcentaje: 0,
    });

    const andina = await tableroDe(e.usuarios.adminFeSeguros, `?empresa_id=${e.andina}`);
    expect(andina.empresa?.id).toBe(e.andina);
    expect(andina.cumplimiento).toEqual({ asignados: 10, cumplen: 7, porcentaje: 70 });
    // Con una empresa, sin tabla por empresa.
    expect(andina.por_empresa).toEqual([]);
  });

  it('T-69 (#410) y CP-REP-12: el consolidado del admin de FeSeguros trae el cumplimiento de cada una de sus empresas, de mayor a menor', async () => {
    const t = await tableroDe(e.usuarios.adminFeSeguros);
    // Solo sus empresas (RN-SEG-08): Andina 7 de 10 y Arequipa 0 de 1; sin Minera del Sur.
    expect(t.por_empresa.map((p) => p.razon_social)).toEqual([
      'Empresa Andina S.A.C.',
      'Constructora Arequipa S.A.',
    ]);
    expect(t.por_empresa[0]).toMatchObject({
      empresa_id: e.andina,
      asignados: 10,
      cumplen: 7,
      porcentaje: 70,
    });
    expect(t.por_empresa[1]).toMatchObject({
      empresa_id: e.arequipa,
      asignados: 1,
      cumplen: 0,
      porcentaje: 0,
    });
    // La suma por empresa es el consolidado (misma función de RN-REP-04).
    expect(t.por_empresa.reduce((n, p) => n + p.asignados, 0)).toBe(t.cumplimiento.asignados);
    expect(t.por_empresa.reduce((n, p) => n + p.cumplen, 0)).toBe(t.cumplimiento.cumplen);
    expect(t.por_empresa.reduce((n, p) => n + p.vencimientos.vencidos, 0)).toBe(
      t.vencimientos.vencidos,
    );
    // El admin de empresa y la supervisora no reciben la tabla.
    expect((await tableroDe(e.usuarios.adminAndina)).por_empresa).toEqual([]);
    expect((await tableroDe(e.usuarios.supervisorLima)).por_empresa).toEqual([]);
  });

  it('T-69 (#410): una empresa sin cursos obligatorios asignados aparece al final con porcentaje null', async () => {
    const nueva = await bd.empresa.create({
      data: {
        aseguradora_id: (await bd.empresa.findUniqueOrThrow({ where: { id: e.andina } }))
          .aseguradora_id,
        razon_social: `Agrícola Sin Cursos ${e.sufijo}`,
        ruc: `20${String(randomInt(100_000_000, 999_999_999))}`,
        rubro: 'mineria',
        origen: 'manual',
        estado: 'activa',
      },
    });
    const t = await tableroDe(e.usuarios.adminFeSeguros);
    // Primero las que tienen asignados; al final las sin asignados, por razón social.
    const nulos = t.por_empresa.findIndex((p) => p.porcentaje === null);
    expect(nulos).toBeGreaterThan(0);
    expect(t.por_empresa.slice(nulos).every((p) => p.porcentaje === null)).toBe(true);
    const sinAsignados = t.por_empresa.slice(nulos).map((p) => p.razon_social);
    expect(sinAsignados).toEqual([...sinAsignados].sort((a, b) => a.localeCompare(b, 'es')));
    expect(t.por_empresa.find((p) => p.empresa_id === nueva.id)).toMatchObject({
      empresa_id: nueva.id,
      asignados: 0,
      cumplen: 0,
      porcentaje: null,
      trabajadores: { trabajadores: 0, al_dia: 0 },
    });
  });

  it('CP-REP-06 (propuesto): una empresa de otra aseguradora o inexistente responde 404 NO_ENCONTRADO', async () => {
    for (const id of [e.mineraSur, '00000000-0000-4000-8000-000000000000']) {
      const r = await pedir(e.usuarios.adminFeSeguros, `?empresa_id=${id}`);
      expect(r.status).toBe(404);
      expect(r.body.error.codigo).toBe('NO_ENCONTRADO');
    }
    // El admin de Andina no ve Arequipa (misma aseguradora): 404, no sus datos.
    const otra = await pedir(e.usuarios.adminAndina, `?empresa_id=${e.arequipa}`);
    expect(otra.status).toBe(404);
    expect(otra.body.error.codigo).toBe('NO_ENCONTRADO');
    // El admin de Arequipa solo ve lo suyo.
    const arequipa = await tableroDe(e.usuarios.adminArequipa);
    expect(arequipa.cumplimiento).toEqual({ asignados: 1, cumplen: 0, porcentaje: 0 });
  });

  it('RN-SEG-08: el superadmin consolida la compañía elegida y elige cualquier empresa', async () => {
    const sur = await tableroDe(e.usuarios.superadmin, `?empresa_id=${e.mineraSur}`);
    expect(sur.cumplimiento).toEqual({ asignados: 1, cumplen: 1, porcentaje: 100 });
    // Su trabajador no tiene sede: «Sin sede», de su empresa.
    expect(sur.por_sede).toEqual([
      expect.objectContaining({
        sede_id: null,
        nombre: 'Sin sede',
        empresa: 'Minera del Sur S.A.',
      }),
    ]);
    const r = await pedir(e.usuarios.superadmin).set(
      'X-Marca',
      await claveDeMarca(bd, e.feseguros),
    );
    const todo = r.body as Tablero;
    expect(todo.alcance).toBe('todo');
    expect(todo.cumplimiento.asignados).toBe(11);
    // La fila de la otra aseguradora no entra (antes de T-173 #626 sumaba 12).
    expect(JSON.stringify(todo)).not.toContain('Minera del Sur');
  });

  it('CP-REP-06 (propuesto) y RN-SEG-08: el trabajador recibe 403 SIN_PERMISO; sin sesión, 401', async () => {
    const r = await pedir(e.usuarios.rosaLima);
    expect(r.status).toBe(403);
    expect(r.body.error.codigo).toBe('SIN_PERMISO');
    expect((await pedir(null)).status).toBe(401);
  });

  it('VALIDACION: empresa_id que no es un identificador responde 422', async () => {
    const r = await pedir(e.usuarios.adminFeSeguros, '?empresa_id=andina');
    expect(r.status).toBe(422);
    expect(r.body.error.codigo).toBe('VALIDACION');
  });

  it('CP-REP-04: 2 al día de 4 (el aprobado y el que aún está en plazo); 5 cursos críticos, con empate a favor del alto riesgo', async () => {
    const curso = async (letra: string, alto_riesgo = false) => {
      const c = await crearCurso(bd, {
        categoria,
        titulo: `Curso ${letra} ${e4.sufijo}`,
        obligatorio: true,
      });
      if (alto_riesgo) await bd.curso.update({ where: { id: c.id }, data: { alto_riesgo } });
      return c;
    };
    // 4 trabajadores con un curso obligatorio.
    const base = await curso('Base');
    const lima = e4.sedes.lima;
    await conCertificado(
      e4.andina,
      await trabajador(e4.andina, lima, 'Aprobado'),
      base.id,
      'vigente',
    );
    await conCertificado(
      e4.andina,
      await trabajador(e4.andina, lima, 'Vencido'),
      base.id,
      'vencido',
    );
    await crearMatricula(bd, {
      empresa: e4.andina,
      usuario: await trabajador(e4.andina, lima, 'Atrasado'),
      curso: base.id,
      estado: 'en_curso',
      fecha_limite: masDias(-1),
    });
    await crearMatricula(bd, {
      empresa: e4.andina,
      usuario: await trabajador(e4.andina, lima, 'EnPlazo'),
      curso: base.id,
      estado: 'en_curso',
      fecha_limite: masDias(1),
    });
    const t = await tableroDe(e4.usuarios.adminAndina);
    expect(t.trabajadores).toEqual({ trabajadores: 4, al_dia: 2 });

    // 7 cursos obligatorios más, con otros trabajadores de Callao: A 0 %, B 50 %, C 50 % (alto
    // riesgo), D 100 %, E 25 %, F 75 %, G 100 %.
    const plan: [string, number, number, boolean][] = [
      ['A', 0, 2, false],
      ['B', 1, 2, false],
      ['C', 2, 4, true],
      ['D', 2, 2, false],
      ['E', 1, 4, false],
      ['F', 3, 4, false],
      ['G', 1, 1, false],
    ];
    const ids: Record<string, string> = { Base: base.id };
    const otros = await Promise.all(
      [1, 2, 3, 4].map((i) => trabajador(e4.andina, e4.sedes.callao, `Callao ${i}`)),
    );
    for (const [letra, cumplen, total, alto] of plan) {
      const c = await curso(letra, alto);
      ids[letra] = c.id;
      for (let i = 0; i < total; i += 1) {
        await conCertificado(e4.andina, otros[i] ?? '', c.id, i < cumplen ? 'vigente' : 'vencido');
      }
    }
    const criticos = (await tableroDe(e4.usuarios.adminAndina)).cursos_criticos;
    // A 0 %, E 25 %, C 50 % (alto riesgo) antes que B 50 %, y luego Base (1 de 4 = 25 %)...
    // Base tiene 25 % como E: ordenados por título entre iguales sin alto riesgo.
    expect(criticos).toHaveLength(5);
    expect(criticos.map((c) => c.porcentaje)).toEqual([0, 25, 25, 50, 50]);
    expect(criticos[0]?.curso_id).toBe(ids.A);
    expect(
      criticos
        .slice(1, 3)
        .map((c) => c.curso_id)
        .sort(),
    ).toEqual([ids.Base, ids.E].sort());
    expect(criticos[3]).toMatchObject({ curso_id: ids.C, alto_riesgo: true });
    expect(criticos[4]?.curso_id).toBe(ids.B);
  });

  it('CP-REP-05 (Tablero): con dos matrículas de SST, Juan cuenta una vez: 100 %, 100 %, 50 % y 100 %', async () => {
    const lima = e5.sedes.lima;
    const norma = await trabajador(e5.andina, lima, 'Norma');
    const juan = await trabajador(e5.andina, lima, 'Juan');
    await conCertificado(e5.andina, norma, sst.id, 'vigente');
    const anterior = await crearMatricula(bd, {
      empresa: e5.andina,
      usuario: juan,
      curso: sst.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 16,
    });
    const certAnterior = await certificar(anterior, 'por_vencer');
    const recert = await crearMatricula(bd, {
      empresa: e5.andina,
      usuario: juan,
      curso: sst.id,
      estado: 'no_iniciado',
      origen: 'recertificacion',
    });
    const cumplimiento = async () => (await tableroDe(e5.usuarios.adminAndina)).cumplimiento;

    expect(await cumplimiento()).toEqual({ asignados: 2, cumplen: 2, porcentaje: 100 });
    // Juan empieza la recertificación, sin aprobarla.
    await bd.matricula.update({ where: { id: recert }, data: { estado: 'en_curso' } });
    expect(await cumplimiento()).toEqual({ asignados: 2, cumplen: 2, porcentaje: 100 });
    // Su certificado vence sin que haya aprobado: 1 de 2, no 1 de 3.
    await bd.certificado.update({ where: { id: certAnterior }, data: { estado: 'vencido' } });
    await bd.matricula.update({ where: { id: anterior }, data: { estado: 'vencido' } });
    expect(await cumplimiento()).toEqual({ asignados: 2, cumplen: 1, porcentaje: 50 });
    expect((await tableroDe(e5.usuarios.adminAndina)).vencimientos.vencidos).toBe(1);
    // Aprueba la recertificación: certificado nuevo vigente.
    await bd.matricula.update({ where: { id: recert }, data: { estado: 'aprobado' } });
    await certificar(recert, 'vigente', isoDia(HOY));
    expect(await cumplimiento()).toEqual({ asignados: 2, cumplen: 2, porcentaje: 100 });
  });

  it('P-97 y P-127 #228 (propuestas): un revocado no cumple; un pre_matriculado sí cuenta en el universo', async () => {
    const t0 = (await tableroDe(e5.usuarios.adminAndina)).cumplimiento;
    const nuevo = await trabajador(e5.andina, e5.sedes.callao, 'Pre', 'pre_matriculado');
    await crearMatricula(bd, {
      empresa: e5.andina,
      usuario: nuevo,
      curso: sst.id,
      estado: 'no_iniciado',
    });
    const revocado = await trabajador(e5.andina, e5.sedes.callao, 'Revocado');
    const m = await crearMatricula(bd, {
      empresa: e5.andina,
      usuario: revocado,
      curso: sst.id,
      estado: 'aprobado',
    });
    await certificar(m, 'revocado');
    const t = await tableroDe(e5.usuarios.adminAndina);
    expect(t.cumplimiento).toEqual({
      asignados: t0.asignados + 2,
      cumplen: t0.cumplen,
      porcentaje: Math.round((t0.cumplen / (t0.asignados + 2)) * 100),
    });
  });

  it('OpenAPI: GET /tablero con su filtro empresa_id, el token y las respuestas 401, 403 y 404', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    const doc = r.body as {
      paths: Record<
        string,
        {
          get: {
            security?: unknown[];
            parameters?: { name: string }[];
            responses: Record<string, unknown>;
          };
        }
      >;
    };
    const ruta = doc.paths['/v1/tablero']?.get;
    expect(ruta?.security).toEqual([{ bearer: [] }]);
    expect(ruta?.parameters?.map((p) => p.name)).toEqual(['empresa_id']);
    expect(Object.keys(ruta?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401', '403', '404', '422']),
    );
  });
});
