import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { CalificacionesService } from '../src/certificacion/calificaciones/calificaciones.service.js';
import type { AlcanceSolicitud } from '../src/seguridad/sesion.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// T-81 (#436; P-178 #433, punto 5): GET /usuarios/{id} con sus matrículas y su avance, y avance_pct
// en GET /usuarios. Contra PostgreSQL real, con la RLS de #52 y la API como novit_api (#142). Cubre
// CP-USR-26, CP-USR-27 y RN-SEG-08.

type Servidor = Parameters<typeof request>[0];
interface MatriculaApi {
  id: string;
  curso: { id: string; titulo: string };
  estado: { codigo: string; etiqueta: string };
  avance_pct: number;
}

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

describe('T-81 · «Ver perfil» de un usuario con su avance (#436)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let sst: CursoCreado;
  let alt: CursoCreado;
  let loto: CursoCreado;
  let epp: CursoCreado;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    const categoria = await crearCategoria(bd, 'Seguridad');
    const curso = (titulo: string, obligatorio = false) =>
      crearCurso(bd, { categoria, titulo: `${titulo} ${e.sufijo}`, obligatorio });
    sst = await curso('A SST', true);
    alt = await curso('B Altura');
    loto = await curso('C LOTO');
    epp = await curso('D EPP');
    const rosa = { empresa: e.andina, usuario: e.usuarios.rosaLima };
    // Rosa: SST por vencer con su recertificación abierta, Altura en curso, LOTO cerrado.
    const deSst = await crearMatricula(bd, {
      ...rosa,
      curso: sst.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 16,
    });
    const codigo = `FS-${sst.codigo}-2026-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
    await bd.certificado.create({
      data: {
        empresa_id: e.andina,
        matricula_id: deSst,
        usuario_id: rosa.usuario,
        curso_id: sst.id,
        codigo,
        nota: 16,
        emitido_en: new Date('2026-02-01T00:00:00Z'),
        vence_en: new Date('2027-02-01T00:00:00Z'),
        estado: 'por_vencer',
        pdf_key: `certificados/prueba/${codigo}.pdf`,
        hash_verificacion: 'a'.repeat(64),
      },
    });
    await crearMatricula(bd, {
      ...rosa,
      curso: sst.id,
      estado: 'en_curso',
      origen: 'recertificacion',
      avance: 20,
      fecha_limite: '2027-01-31',
    });
    await crearMatricula(bd, {
      ...rosa,
      curso: alt.id,
      estado: 'en_curso',
      avance: 43,
      fecha_limite: '2027-01-15',
    });
    await crearMatricula(bd, { ...rosa, curso: loto.id, estado: 'cerrado', avance: 10 });
    await crearMatricula(bd, {
      empresa: e.arequipa,
      usuario: e.usuarios.joseArequipa,
      curso: epp.id,
      estado: 'no_iniciado',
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
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const pedir = (ruta: string, quien: string) =>
    request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, quien);

  const avances = async (quien: string) => {
    const r = await pedir('/usuarios?por_pagina=100', quien);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return new Map(
      (r.body.datos as { id: string; avance_pct: number | null }[]).map((u) => [
        u.id,
        u.avance_pct,
      ]),
    );
  };

  it('CP-USR-26: trae datos, una fila por curso como Calificaciones y el avance promedio', async () => {
    const r = await pedir(`/usuarios/${e.usuarios.rosaLima}`, e.usuarios.adminAndina);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      id: e.usuarios.rosaLima,
      sede: { nombre: 'Planta Lima' },
      avance_pct: 72, // (100 + 43) ÷ 2 = 71.5
    });
    const matriculas = r.body.matriculas as MatriculaApi[];
    // Primero lo que requiere acción; sin la matrícula cerrada de LOTO.
    expect(matriculas.map((m) => m.curso.id)).toEqual([sst.id, alt.id]);
    expect(matriculas[0]).toMatchObject({
      estado: { codigo: 'por_vencer', etiqueta: 'Por vencer' },
      obligatorio: true,
      avance_pct: 100,
      nota_final: 16,
      fecha_limite: '2027-01-31',
      vence_en: '2027-02-01',
      certificado_revocado: false,
      recertificacion: { estado: { codigo: 'en_curso', etiqueta: 'En curso' }, avance_pct: 20 },
    });
    expect(matriculas[1]).toMatchObject({
      estado: { codigo: 'en_curso' },
      obligatorio: false,
      avance_pct: 43,
      nota_final: null,
      fecha_limite: '2027-01-15',
      vence_en: null,
      recertificacion: null,
    });
    const texto = JSON.stringify(r.body);
    for (const secreto of ['pin_hash', 'password_hash', 'totp'])
      expect(texto).not.toContain(secreto);
  });

  it('CP-USR-26: GET /usuarios trae el mismo avance, y null para quien no tiene cursos', async () => {
    const mapa = await avances(e.usuarios.adminAndina);
    expect(mapa.get(e.usuarios.rosaLima)).toBe(72);
    expect(mapa.get(e.usuarios.elenaCallao)).toBeNull();
    const elena = await pedir(`/usuarios/${e.usuarios.elenaCallao}`, e.usuarios.adminAndina);
    expect(elena.body).toMatchObject({ avance_pct: null, matriculas: [] });
  });

  it('CP-USR-27, RN-SEG-08: fuera de la empresa, la sede o la aseguradora responde 404, igual que si no existe', async () => {
    const casos: [string, string][] = [
      [e.usuarios.adminAndina, e.usuarios.joseArequipa],
      [e.usuarios.adminArequipa, e.usuarios.rosaLima],
      [e.usuarios.supervisorLima, e.usuarios.elenaCallao],
      [e.usuarios.supervisorLima, e.usuarios.joseArequipa],
      [e.usuarios.adminSur, e.usuarios.rosaLima],
      [e.usuarios.adminAndina, randomUUID()],
    ];
    for (const [quien, aQuien] of casos) {
      const r = await pedir(`/usuarios/${aQuien}`, quien);
      expect(r.status).toBe(404);
      expect(r.body).toEqual({
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
      });
    }
  });

  it('CP-USR-27, RN-SEG-08: supervisor de su sede, admin de la aseguradora y superadmin lo ven; el trabajador, 403', async () => {
    for (const quien of [
      e.usuarios.supervisorLima,
      e.usuarios.adminFeSeguros,
      e.usuarios.superadmin,
    ]) {
      const r = await pedir(`/usuarios/${e.usuarios.rosaLima}`, quien);
      expect(r.status).toBe(200);
      expect(r.body.avance_pct).toBe(72);
      expect(r.body.matriculas).toHaveLength(2);
    }
    const propio = await pedir(`/usuarios/${e.usuarios.rosaLima}`, e.usuarios.rosaLima);
    expect(propio.status).toBe(403);

    const deSupervisor = await avances(e.usuarios.supervisorLima);
    expect(deSupervisor.get(e.usuarios.rosaLima)).toBe(72);
    expect(deSupervisor.has(e.usuarios.elenaCallao)).toBe(false);
    expect((await avances(e.usuarios.adminArequipa)).get(e.usuarios.joseArequipa)).toBe(0);
  });

  it('T-81: las mismas consultas con una persona o con doce (sin N+1)', async () => {
    const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      const u = await bd.usuario.create({
        data: {
          empresa_id: e.andina,
          tipo_documento: 'ce',
          nro_documento: `${e.sufijo}${String(i).padStart(2, '0')}`.toUpperCase(),
          nombres: 'Trabajador',
          apellido_paterno: 'Quispe',
          debe_cambiar_password: false,
          estado: 'activo',
          origen: 'manual',
          roles: { create: { rol_id: rol.id } },
        },
      });
      await crearMatricula(bd, {
        empresa: e.andina,
        usuario: u.id,
        curso: epp.id,
        estado: 'en_curso',
        avance: 50,
      });
      ids.push(u.id);
    }
    const alcance = { alcance: 'empresa', empresa_id: e.andina } as AlcanceSolicitud;
    const contar = async (personas: string[]) => {
      let consultas = 0;
      const contador = bd.$extends({
        query: {
          $allModels: {
            $allOperations: ({ args, query }) => {
              consultas += 1;
              return query(args);
            },
          },
        },
      });
      const filas = await app
        .get(CalificacionesService, { strict: false })
        .filas(
          contador as unknown as Parameters<CalificacionesService['filas']>[0],
          alcance,
          undefined,
          undefined,
          personas,
        );
      expect(filas.map((f) => f.usuario_id).sort()).toEqual([...personas].sort());
      return consultas;
    };
    const una = await contar(ids.slice(0, 1));
    expect(await contar(ids)).toBe(una);
    expect(await contar([])).toBe(0);
  });
});
