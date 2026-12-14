import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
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

// HU-T13 (#86) contra PostgreSQL real, con la RLS y la API conectada como novit_api: lo que la PWA
// necesita para descargar un curso (RN-PRO-07, P-118 #217). No hay endpoints nuevos: GET /cursos/{id}
// y GET /lecciones/{id}/reproducir dicen qué lecciones permiten offline y cuánto pesan, y
// GET /me/matriculas cuántas se pueden descargar (CP-PRO-22).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface LeccionTemario {
  id: string;
  tipo: string;
  permite_offline: boolean;
}

describe('HU-T13 · Descargas para ver sin conexión (#86)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let curso: CursoCreado;
  let rosa: string;
  let jose: string;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    rosa = e.usuarios.rosaLima;
    jose = e.usuarios.joseArequipa;
    const categoria = await crearCategoria(bd, 'Seguridad');
    // CP-PRO-22: EPP con 5 lecciones: video, PDF y texto con permite_offline, un SCORM y un enlace
    // (el SCORM también marcado: igual no se descarga).
    curso = await crearCurso(bd, {
      categoria,
      titulo: `EPP ${e.sufijo} ${randomUUID().slice(0, 4)}`,
      modulos: [5],
    });
    const recurso = (tipo: 'video' | 'pdf' | 'scorm', mime: string, bytes: number) =>
      bd.recurso.create({
        data: {
          empresa_id: null,
          tipo,
          s3_key: `cursos/prueba/${randomUUID()}/archivo`,
          nombre: `archivo-${tipo}`,
          mime,
          bytes,
          duracion_seg: tipo === 'video' ? 120 : null,
        },
      });
    const video = await recurso('video', 'video/mp4', 5_000_000);
    const pdf = await recurso('pdf', 'application/pdf', 250_000);
    const scorm = await recurso('scorm', 'application/zip', 1_000);
    const [l1, l2, l3, l4, l5] = curso.lecciones;
    const cambiar = (id: string | undefined, data: object) =>
      bd.leccion.update({ where: { id: id ?? '' }, data });
    await cambiar(l1, { tipo: 'video', recurso_id: video.id, permite_offline: true });
    await cambiar(l2, { tipo: 'pdf', recurso_id: pdf.id, permite_offline: true });
    await cambiar(l3, { permite_offline: true });
    await cambiar(l4, {
      tipo: 'scorm',
      recurso_id: scorm.id,
      contenido_texto: null,
      permite_offline: true,
    });
    await cambiar(l5, { tipo: 'enlace', url: 'https://www.gob.pe/sunafil', contenido_texto: null });
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: rosa,
      curso: curso.id,
      estado: 'en_curso',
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

  const como = (usuarioId: string) => ({
    get: (ruta: string) =>
      request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId),
  });

  const leccion = (i: number): string => {
    const id = curso.lecciones[i];
    if (id === undefined) throw new Error(`El curso no tiene la lección ${i + 1}.`);
    return id;
  };

  it('RN-PRO-07: GET /cursos/{id} dice qué lecciones permiten offline', async () => {
    const r = await como(rosa).get(`/cursos/${curso.id}`);
    expect(r.status).toBe(200);
    const lecciones = (r.body.modulos as { lecciones: LeccionTemario[] }[]).flatMap(
      (m) => m.lecciones,
    );
    expect(lecciones.map((l) => [l.tipo, l.permite_offline])).toEqual([
      ['video', true],
      ['pdf', true],
      ['texto', true],
      ['scorm', true],
      ['enlace', false],
    ]);
  });

  it('CP-PRO-22: GET /me/matriculas cuenta 3 de 5 lecciones descargables (SCORM y enlace no)', async () => {
    const r = await como(rosa).get('/me/matriculas');
    expect(r.status).toBe(200);
    const mia = (r.body.datos as { curso: { id: string } }[]).find((m) => m.curso.id === curso.id);
    expect(mia?.curso).toMatchObject({ lecciones_total: 5, lecciones_descargables: 3 });
  });

  it('P-118: GET /lecciones/{id}/reproducir trae permite_offline y el tamaño para avisarlo antes de descargar', async () => {
    const video = await como(rosa).get(`/lecciones/${leccion(0)}/reproducir`);
    expect(video.status).toBe(200);
    expect(video.body.leccion.permite_offline).toBe(true);
    expect(video.body.video).toMatchObject({ bytes: 5_000_000, hls: null });
    expect(video.body.video.url).toMatch(/expira=\d+&firma=/);

    const pdf = await como(rosa).get(`/lecciones/${leccion(1)}/reproducir`);
    expect(pdf.body.archivo).toMatchObject({ bytes: 250_000, mime: 'application/pdf' });

    const enlace = await como(rosa).get(`/lecciones/${leccion(4)}/reproducir`);
    expect(enlace.body.leccion.permite_offline).toBe(false);
  });

  it('RN-SEG-08: un trabajador de otra empresa no obtiene las URL firmadas para descargar', async () => {
    const otro = await crearCurso(bd, {
      categoria: await crearCategoria(bd, 'Propio'),
      titulo: `Propio de Andina ${randomUUID().slice(0, 4)}`,
      empresa: e.andina,
      modulos: [1],
    });
    await bd.leccion.update({
      where: { id: otro.lecciones[0] ?? '' },
      data: { permite_offline: true },
    });
    expect((await como(jose).get(`/cursos/${otro.id}`)).status).toBe(404);
    expect((await como(jose).get(`/lecciones/${otro.lecciones[0] ?? ''}/reproducir`)).status).toBe(
      404,
    );
    const lista = await como(jose).get('/me/matriculas');
    expect(
      (lista.body.datos as { curso: { id: string } }[]).some((m) => m.curso.id === curso.id),
    ).toBe(false);
  });

  it('RN-PRO-07: con la matrícula cerrada la lección ya no se puede descargar (404) y no aparece en Mis cursos', async () => {
    const c = await crearCurso(bd, {
      categoria: await crearCategoria(bd, 'SST'),
      titulo: `SST ${randomUUID().slice(0, 4)}`,
      modulos: [1],
    });
    await crearMatricula(bd, { empresa: e.andina, usuario: rosa, curso: c.id, estado: 'cerrado' });
    expect((await como(rosa).get(`/lecciones/${c.lecciones[0] ?? ''}/reproducir`)).status).toBe(
      404,
    );
    const lista = await como(rosa).get('/me/matriculas');
    expect((lista.body.datos as { curso: { id: string } }[]).some((m) => m.curso.id === c.id)).toBe(
      false,
    );
  });
});
