import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import { crearCategoria, crearCurso } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// T-49 (#340, P-161 #339): GET /gestion/scorm contra PostgreSQL, con la RLS (#52) y la API conectada
// como novit_api. Cubre CP-CUR-18, RN-CUR-10 y RN-SEG-08 (aislamiento entre empresas y permisos).

type Servidor = Parameters<typeof request>[0];

interface Fila {
  id: string;
  curso: { id: string; codigo: string; titulo: string };
  leccion: { id: string; titulo: string; modulo_orden: number; orden: number };
  version_scorm: string | null;
  bytes: number;
  subido_en: string;
  estado: { codigo: string; etiqueta: string };
  error: string | null;
  empresa: string | null;
}
interface Lista {
  datos: Fila[];
  total: number;
  page: number;
  por_pagina: number;
  cursos: { id: string; nombre: string }[];
}

const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const hash = () => randomUUID().replaceAll('-', '').padEnd(64, '0');

describe('T-49 · Contenido SCORM del admin (#340, P-161)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let altura: string;
  let espacios: string;
  let ajeno: string;
  let general: string;
  let eliminado: string;
  let paqueteListo: string;

  /** Lección SCORM con su ZIP y su paquete (como los deja HU-A03 y el procesamiento de T-19). */
  const leccionScorm = async (d: {
    curso: string;
    empresa: string | null;
    modulo: number;
    orden: number;
    titulo: string;
    estado: 'procesando' | 'listo' | 'error';
    version?: 'v1_2' | 'v2004';
    error?: string;
    bytes?: number;
  }) => {
    const modulo =
      (await bd.modulo.findFirst({ where: { curso_id: d.curso, orden: d.modulo } })) ??
      (await bd.modulo.create({
        data: { curso_id: d.curso, titulo: `Módulo ${d.modulo}`, orden: d.modulo },
      }));
    const recurso = await bd.recurso.create({
      data: {
        empresa_id: d.empresa,
        tipo: 'scorm',
        s3_key: `scorm/${randomUUID()}.zip`,
        nombre: `${d.titulo}.zip`,
        mime: 'application/zip',
        bytes: BigInt(d.bytes ?? 12 * 1024 * 1024),
      },
    });
    const paquete = await bd.paqueteScorm.create({
      data: {
        recurso_id: recurso.id,
        version_scorm: d.version ?? 'v1_2',
        punto_entrada: d.estado === 'listo' ? 'index.html' : '',
        estado: d.estado,
        error: d.error ?? null,
      },
    });
    await bd.leccion.create({
      data: {
        modulo_id: modulo.id,
        titulo: d.titulo,
        tipo: 'scorm',
        duracion_min: 15,
        orden: d.orden,
        recurso_id: recurso.id,
        permite_offline: false,
        hash_contenido: hash(),
      },
    });
    return paquete.id;
  };

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Seguridad');
    const curso = (empresa: string | null, titulo: string, modulos: number[] = []) =>
      crearCurso(bd, { categoria, empresa, titulo: `${titulo} ${e.sufijo}`, modulos });

    // Empresa Andina: dos cursos con SCORM y una lección de texto que no se lista.
    altura = (await curso(e.andina, 'Trabajos en altura', [1])).id;
    paqueteListo = await leccionScorm({
      curso: altura,
      empresa: e.andina,
      modulo: 1,
      orden: 2,
      titulo: 'Simulación de rescate',
      estado: 'listo',
      version: 'v2004',
      bytes: 48_234_112,
    });
    await leccionScorm({
      curso: altura,
      empresa: e.andina,
      modulo: 2,
      orden: 1,
      titulo: 'Arnés y línea de vida',
      estado: 'error',
      error: 'El ZIP no tiene imsmanifest.xml en la raíz.',
    });
    espacios = (await curso(e.andina, 'Espacios confinados')).id;
    await leccionScorm({
      curso: espacios,
      empresa: e.andina,
      modulo: 1,
      orden: 1,
      titulo: 'Medición de gases',
      estado: 'procesando',
    });
    // Curso eliminado de Andina: no se lista.
    eliminado = (await curso(e.andina, 'Curso eliminado')).id;
    await leccionScorm({
      curso: eliminado,
      empresa: e.andina,
      modulo: 1,
      orden: 1,
      titulo: 'Lección de un curso eliminado',
      estado: 'listo',
    });
    await bd.curso.update({ where: { id: eliminado }, data: { eliminado_en: new Date() } });

    // Otra empresa (Constructora Arequipa) y el catálogo general.
    ajeno = (await curso(e.arequipa, 'Excavaciones')).id;
    await leccionScorm({
      curso: ajeno,
      empresa: e.arequipa,
      modulo: 1,
      orden: 1,
      titulo: 'Entibado de zanjas',
      estado: 'listo',
    });
    general = (await curso(null, 'Uso de extintores')).id;
    await leccionScorm({
      curso: general,
      empresa: null,
      modulo: 1,
      orden: 1,
      titulo: 'Clases de fuego',
      estado: 'listo',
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
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string) => (ruta: string) =>
    request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId);

  it('CP-CUR-18: el admin ve los paquetes de su empresa con curso, lección, versión, tamaño, fecha y estado', async () => {
    const r = await como(e.usuarios.adminAndina)('/gestion/scorm');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const lista = r.body as Lista;
    expect(lista.total).toBe(3);
    expect(lista.page).toBe(1);
    expect(lista.por_pagina).toBe(50);
    // Orden: curso por título, módulo y lección.
    expect(lista.datos.map((f) => f.leccion.titulo)).toEqual([
      'Medición de gases',
      'Simulación de rescate',
      'Arnés y línea de vida',
    ]);
    const listo = lista.datos.find((f) => f.id === paqueteListo);
    expect(listo).toMatchObject({
      curso: { id: altura, titulo: `Trabajos en altura ${e.sufijo}` },
      leccion: { titulo: 'Simulación de rescate', modulo_orden: 1, orden: 2 },
      version_scorm: '2004',
      bytes: 48_234_112,
      estado: { codigo: 'listo', etiqueta: 'Listo' },
      error: null,
      empresa: null,
    });
    expect(Number.isNaN(Date.parse(listo?.subido_en ?? ''))).toBe(false);
    const conError = lista.datos.find((f) => f.leccion.titulo === 'Arnés y línea de vida');
    expect(conError).toMatchObject({
      version_scorm: null,
      estado: { codigo: 'error', etiqueta: 'Con error' },
      error: 'El ZIP no tiene imsmanifest.xml en la raíz.',
    });
    expect(lista.datos.find((f) => f.leccion.titulo === 'Medición de gases')?.estado.codigo).toBe(
      'procesando',
    );
    // El filtro lista solo los cursos con SCORM de la empresa, sin el eliminado ni el general.
    expect(lista.cursos.map((c) => c.id)).toEqual([espacios, altura]);
  });

  it('CP-CUR-18: el filtro por curso deja solo sus paquetes', async () => {
    const r = await como(e.usuarios.adminAndina)(`/gestion/scorm?curso_id=${altura}`);
    expect(r.status).toBe(200);
    const lista = r.body as Lista;
    expect(lista.total).toBe(2);
    expect(lista.datos.every((f) => f.curso.id === altura)).toBe(true);
    expect(lista.cursos).toHaveLength(2);
  });

  it('RN-SEG-08: aislamiento entre empresas; un curso ajeno, general o eliminado responde 404', async () => {
    const arequipa = (await como(e.usuarios.adminArequipa)('/gestion/scorm')).body as Lista;
    expect(arequipa.datos.map((f) => f.curso.id)).toEqual([ajeno]);
    expect(arequipa.cursos.map((c) => c.id)).toEqual([ajeno]);

    for (const id of [ajeno, general, eliminado, randomUUID()]) {
      const r = await como(e.usuarios.adminAndina)(`/gestion/scorm?curso_id=${id}`);
      expect(r.status, id).toBe(404);
      expect(r.body.error.codigo).toBe('NO_ENCONTRADO');
    }
  });

  it('RN-SEG-08: el superadmin ve los de todas las empresas y el catálogo general, con la empresa', async () => {
    for (const [id, empresa] of [
      [altura, 'Empresa Andina S.A.C.'],
      [ajeno, 'Constructora Arequipa S.A.'],
      [general, 'Catálogo general'],
    ] as const) {
      const r = await como(e.usuarios.superadmin)(`/gestion/scorm?curso_id=${id}`);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const lista = r.body as Lista;
      expect(lista.total).toBeGreaterThan(0);
      expect(lista.datos.every((f) => f.curso.id === id && f.empresa === empresa)).toBe(true);
    }
  });

  it('RN-SEG-08: supervisor, trabajador y admin de aseguradora reciben 403 SIN_PERMISO', async () => {
    for (const u of [e.usuarios.supervisorLima, e.usuarios.rosaLima, e.usuarios.adminFeSeguros]) {
      const r = await como(u)('/gestion/scorm');
      expect(r.status, u).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
    }
  });

  it('paginación de 50 y filtros inválidos con 422 VALIDACION', async () => {
    const extenso = (
      await crearCurso(bd, {
        categoria,
        empresa: e.andina,
        titulo: `Curso extenso ${e.sufijo}`,
      })
    ).id;
    for (let i = 1; i <= 51; i++) {
      await leccionScorm({
        curso: extenso,
        empresa: e.andina,
        modulo: 1,
        orden: i,
        titulo: `Paquete ${String(i).padStart(2, '0')}`,
        estado: 'listo',
      });
    }
    const p1 = (await como(e.usuarios.adminAndina)(`/gestion/scorm?curso_id=${extenso}`))
      .body as Lista;
    expect(p1.total).toBe(51);
    expect(p1.datos).toHaveLength(50);
    const p2 = (await como(e.usuarios.adminAndina)(`/gestion/scorm?curso_id=${extenso}&page=2`))
      .body as Lista;
    expect(p2.page).toBe(2);
    expect(p2.datos.map((f) => f.leccion.titulo)).toEqual(['Paquete 51']);

    for (const q of ['curso_id=abc', 'page=0']) {
      const r = await como(e.usuarios.adminAndina)(`/gestion/scorm?${q}`);
      expect(r.status, q).toBe(422);
      expect(r.body.error.codigo).toBe('VALIDACION');
    }
  });
});
