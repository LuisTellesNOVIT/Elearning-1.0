import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, MENSAJE_CONTENIDO_MUESTRA, type PrismaClient } from '@novit/db';
import { MENSAJES_FICHA } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import { ENTORNO_MUESTRA } from '../src/cursos/gestion/cursos-gestion.service.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// T-80 (#435; P-178 #433, puntos 2 y 12) contra PostgreSQL real, con la RLS de #52: la ficha del
// curso (RN-CUR-11, CP-CUR-19) en PATCH /cursos/{id}, GET /gestion/cursos/{id} y GET /cursos/{id}, y
// el «Historial de versiones» (GET /gestion/cursos/{id}/versiones, CP-CUR-20). Con el aislamiento
// entre empresas y los permisos por rol (RN-SEG-08).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

const codigoAleatorio = (prefijo: string) =>
  `${prefijo}${Array.from({ length: 6 - prefijo.length }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(0, 31)]).join('')}`;

describe('T-80 · Ficha del curso e historial de versiones (#435)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = (
      await bd.categoria.create({ data: { nombre: `Emergencias ${e.sufijo}`, orden: 98 } })
    ).id;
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

  const como = (usuarioId: string) => {
    const conSesion = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => conSesion(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object) =>
        conSesion(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo: object) =>
        conSesion(request(servidor).patch(`/v1${ruta}`)).send(cuerpo),
    };
  };

  const crearCurso = async (usuarioId: string) => {
    const r = await como(usuarioId).post('/cursos', {
      codigo: codigoAleatorio('F'),
      titulo: `Primeros auxilios ${randomUUID().slice(0, 8)}`,
      categoria_id: categoria,
      descripcion: 'Atención inicial de lesionados en el trabajo: escena, RCP y uso del DEA.',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { id: string; banco_id: string; version: number };
  };

  const agregarTexto = async (usuarioId: string, moduloId: string, n: number) => {
    const r = await como(usuarioId).post(`/modulos/${moduloId}/lecciones`, {
      titulo: `Lección ${String(n)}`,
      tipo: 'texto',
      duracion_min: 5,
      contenido_texto: `<p>Contenido de la lección ${String(n)}.</p>`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { version: number; version_nueva: boolean };
  };

  /** Curso publicado con un módulo y una lección de texto. */
  const cursoPublicado = async (usuarioId: string) => {
    const curso = await crearCurso(usuarioId);
    const m = await como(usuarioId).post(`/cursos/${curso.id}/modulos`, { titulo: 'Escena' });
    expect(m.status, JSON.stringify(m.body)).toBe(201);
    const moduloId = m.body.modulo.id as string;
    await agregarTexto(usuarioId, moduloId, 1);
    await bd.curso.update({
      where: { id: curso.id },
      data: { portada_url: '/muestra/cursos/rcp.jpg' },
    });
    await bd.evaluacion.create({
      data: {
        curso_id: curso.id,
        banco_id: curso.banco_id,
        cantidad_sorteo: 1,
        mostrar_respuestas: false,
      },
    });
    await bd.pregunta.create({
      data: {
        banco_id: curso.banco_id,
        tipo: 'verdadero_falso',
        dificultad: 'facil',
        enunciado: '¿Se evalúa la escena antes de atender al lesionado?',
        origen: 'manual',
      },
    });
    const p = await como(usuarioId).post(`/cursos/${curso.id}/publicar`);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    return { id: curso.id, moduloId };
  };

  /** Sube un archivo con el flujo real: subida firmada → PUT → confirmar. */
  const subir = async (
    usuarioId: string,
    cursoId: string,
    tipo: 'video' | 'pdf',
    contenido: Buffer,
  ): Promise<string> => {
    const pedido = await como(usuarioId).post('/recursos/subidas', {
      curso_id: cursoId,
      tipo,
      nombre: tipo === 'video' ? 'presentacion.mp4' : 'ficha.pdf',
      mime: tipo === 'video' ? 'video/mp4' : 'application/pdf',
      bytes: contenido.length,
    });
    expect(pedido.status, JSON.stringify(pedido.body)).toBe(201);
    const subida = pedido.body.subida as { url: string; encabezados: Record<string, string> };
    const put = await request(servidor).put(subida.url).set(subida.encabezados).send(contenido);
    expect(put.status).toBe(204);
    const confirmado = await como(usuarioId).post(`/recursos/${pedido.body.recurso.id}/confirmar`);
    expect(confirmado.status, JSON.stringify(confirmado.body)).toBe(200);
    return pedido.body.recurso.id as string;
  };

  const VIDEO = Buffer.from('....ftypisom presentación');

  it('CP-CUR-19 · RN-CUR-11: el admin guarda la ficha, el trabajador la ve y no crea versión', async () => {
    const admin = como(e.usuarios.adminAndina);
    const curso = await cursoPublicado(e.usuarios.adminAndina);
    const sinFicha = await como(e.usuarios.rosaLima).get(`/cursos/${curso.id}`);
    expect(sinFicha.status).toBe(200);
    // Sin dato no se muestra nada.
    expect(sinFicha.body).toMatchObject({
      instructor: null,
      aprendizajes: [],
      habilidades: [],
      video_presentacion: null,
    });

    const video = await subir(e.usuarios.adminAndina, curso.id, 'video', VIDEO);
    const r = await admin.patch(`/cursos/${curso.id}`, {
      instructor_nombre: '  Ing. Lucía   Paredes ',
      instructor_cargo: 'Instructora · Especialista SST',
      aprendizajes: ['Evaluar la escena antes de actuar', '', 'Aplicar RCP de alta calidad'],
      habilidades: ['Primeros auxilios', 'primeros AUXILIOS', 'Uso del DEA'],
      video_presentacion_recurso_id: video,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      version: 1,
      instructor_nombre: 'Ing. Lucía Paredes',
      instructor_cargo: 'Instructora · Especialista SST',
      aprendizajes: ['Evaluar la escena antes de actuar', 'Aplicar RCP de alta calidad'],
      habilidades: ['Primeros auxilios', 'Uso del DEA'],
      video_presentacion: { id: video, nombre: 'presentacion.mp4' },
    });
    expect(typeof r.body.video_presentacion.url).toBe('string');

    const editor = await admin.get(`/gestion/cursos/${curso.id}`);
    expect(editor.body.habilidades).toEqual(['Primeros auxilios', 'Uso del DEA']);

    const detalle = await como(e.usuarios.rosaLima).get(`/cursos/${curso.id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.body).toMatchObject({
      instructor: { nombre: 'Ing. Lucía Paredes', cargo: 'Instructora · Especialista SST' },
      aprendizajes: ['Evaluar la escena antes de actuar', 'Aplicar RCP de alta calidad'],
      habilidades: ['Primeros auxilios', 'Uso del DEA'],
    });
    expect(detalle.body.video_presentacion.url).toEqual(expect.any(String));

    // Datos generales: no crean versión (decisión #158) y quedan auditados.
    const fila = await bd.curso.findUniqueOrThrow({ where: { id: curso.id } });
    expect(fila.version).toBe(1);
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { entidad_id: curso.id, accion: 'curso.editar' },
      orderBy: { creado_en: 'desc' },
    });
    expect(auditoria?.despues).toMatchObject({ instructor_nombre: 'Ing. Lucía Paredes' });

    // Quitar: null y [] dejan la ficha sin dato; borrar el nombre borra el cargo.
    const quitar = await admin.patch(`/cursos/${curso.id}`, {
      instructor_nombre: '',
      aprendizajes: [],
      habilidades: [],
      video_presentacion_recurso_id: null,
    });
    expect(quitar.status, JSON.stringify(quitar.body)).toBe(200);
    expect(quitar.body).toMatchObject({
      instructor_nombre: null,
      instructor_cargo: null,
      aprendizajes: [],
      habilidades: [],
      video_presentacion: null,
    });
    const vacio = await como(e.usuarios.rosaLima).get(`/cursos/${curso.id}`);
    expect(vacio.body).toMatchObject({ instructor: null, video_presentacion: null });
  });

  it('RN-CUR-11: límites de la ficha y video que no es un video del curso: 422 con el campo', async () => {
    const admin = como(e.usuarios.adminAndina);
    const curso = await crearCurso(e.usuarios.adminAndina);
    const campo = async (cuerpo: object) => {
      const r = await admin.patch(`/cursos/${curso.id}`, cuerpo);
      expect(r.status, JSON.stringify(r.body)).toBe(422);
      expect(r.body.error.codigo).toBe('VALIDACION');
      return r.body.error.fields[0] as { campo: string; codigo: string; mensaje: string };
    };
    expect(
      await campo({ aprendizajes: Array.from({ length: 9 }, (_, i) => `Punto ${String(i)}`) }),
    ).toEqual({ campo: 'aprendizajes', codigo: 'RN-CUR-11', mensaje: MENSAJES_FICHA.aprendizajes });
    expect(await campo({ aprendizajes: ['a'.repeat(201)] })).toMatchObject({
      mensaje: MENSAJES_FICHA.aprendizaje,
    });
    expect(
      await campo({ habilidades: Array.from({ length: 11 }, (_, i) => `Habilidad ${String(i)}`) }),
    ).toMatchObject({ campo: 'habilidades', mensaje: MENSAJES_FICHA.habilidades });
    expect(await campo({ habilidades: ['h'.repeat(41)] })).toMatchObject({
      mensaje: MENSAJES_FICHA.habilidad,
    });
    expect(await campo({ instructor_nombre: 'n'.repeat(121) })).toMatchObject({
      campo: 'instructor_nombre',
      mensaje: MENSAJES_FICHA.instructorNombre,
    });
    expect(await campo({ instructor_cargo: 'Especialista SST' })).toMatchObject({
      campo: 'instructor_nombre',
      mensaje: MENSAJES_FICHA.cargoSinNombre,
    });
    // Un PDF no es un video de presentación.
    const pdf = await subir(e.usuarios.adminAndina, curso.id, 'pdf', Buffer.from('%PDF-1.7 ficha'));
    expect(await campo({ video_presentacion_recurso_id: pdf })).toEqual({
      campo: 'video_presentacion_recurso_id',
      codigo: 'RN-CUR-11',
      mensaje: MENSAJES_FICHA.video,
    });
    // Nada se guardó.
    const fila = await bd.curso.findUniqueOrThrow({ where: { id: curso.id } });
    expect(fila).toMatchObject({ instructor_nombre: null, aprendizajes: [], habilidades: [] });
  });

  it('RN-SEG-08: la ficha solo la edita quien gestiona el curso; el video de otra empresa no existe', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    // Trabajador: sin curso.gestionar.
    expect(
      (await como(e.usuarios.rosaLima).patch(`/cursos/${curso.id}`, { habilidades: ['RCP'] }))
        .status,
    ).toBe(403);
    // Admin de otra empresa: el curso no existe para él.
    expect(
      (await como(e.usuarios.adminArequipa).patch(`/cursos/${curso.id}`, { habilidades: ['RCP'] }))
        .status,
    ).toBe(404);
    // Un video subido en un curso de Arequipa no se puede usar en uno de Andina.
    const deArequipa = await crearCurso(e.usuarios.adminArequipa);
    const video = await subir(e.usuarios.adminArequipa, deArequipa.id, 'video', VIDEO);
    expect(
      (
        await como(e.usuarios.adminAndina).patch(`/cursos/${curso.id}`, {
          video_presentacion_recurso_id: video,
        })
      ).status,
    ).toBe(404);
    // Un curso del catálogo general lo edita solo el superadmin (decisión #21).
    const general = await crearCurso(e.usuarios.superadmin);
    expect(
      (await como(e.usuarios.adminAndina).patch(`/cursos/${general.id}`, { habilidades: ['RCP'] }))
        .status,
    ).toBe(403);
    expect(
      (await como(e.usuarios.superadmin).patch(`/cursos/${general.id}`, { habilidades: ['RCP'] }))
        .status,
    ).toBe(200);
  });

  it('CP-CUR-20: «Historial de versiones» con la versión y la fecha, de la más reciente a la primera', async () => {
    const admin = como(e.usuarios.adminAndina);
    const curso = await cursoPublicado(e.usuarios.adminAndina);
    const v1 = await admin.get(`/gestion/cursos/${curso.id}/versiones`);
    expect(v1.status, JSON.stringify(v1.body)).toBe(200);
    expect(v1.body.datos).toEqual([{ version: 1, fecha: expect.any(String), actual: true }]);

    // Agregar una lección a un curso publicado crea la versión 2 (RN-CUR-05); la ficha no.
    expect((await agregarTexto(e.usuarios.adminAndina, curso.moduloId, 2)).version).toBe(2);
    await admin.patch(`/cursos/${curso.id}`, { habilidades: ['RCP'] });
    const v2 = await admin.get(`/gestion/cursos/${curso.id}/versiones`);
    expect(v2.body.datos.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect(v2.body.datos[0]).toMatchObject({ version: 2, actual: true });
    expect(v2.body.datos[1]).toMatchObject({ version: 1, actual: false });
    const [fecha2, fecha1] = v2.body.datos.map((v: { fecha: string }) => Date.parse(v.fecha));
    expect(fecha2).toBeGreaterThanOrEqual(fecha1 as number);
    // La versión 1 lleva la fecha de la primera publicación.
    const publicacion = await bd.registroAuditoria.findFirstOrThrow({
      where: { entidad_id: curso.id, accion: 'curso.publicar' },
    });
    expect(v2.body.datos[1].fecha).toBe(publicacion.creado_en.toISOString());

    // El superadmin también lo ve.
    expect(
      (await como(e.usuarios.superadmin).get(`/gestion/cursos/${curso.id}/versiones`)).status,
    ).toBe(200);
  });

  it('CP-CUR-20 · RN-SEG-08: el historial lo ve solo quien ve el curso en el editor', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    // Nunca publicado: solo la versión 1, con la fecha de creación.
    const borrador = await como(e.usuarios.adminAndina).get(
      `/gestion/cursos/${curso.id}/versiones`,
    );
    expect(borrador.body.datos).toHaveLength(1);
    expect(
      (await como(e.usuarios.rosaLima).get(`/gestion/cursos/${curso.id}/versiones`)).status,
    ).toBe(403);
    expect(
      (await como(e.usuarios.adminArequipa).get(`/gestion/cursos/${curso.id}/versiones`)).status,
    ).toBe(404);
    expect(
      (await como(e.usuarios.adminAndina).get(`/gestion/cursos/${randomUUID()}/versiones`)).status,
    ).toBe(404);
  });

  it('CP-CUR-20: el admin_empresa ve las fechas del historial de un curso del catálogo general', async () => {
    const general = await cursoPublicado(e.usuarios.superadmin);
    await agregarTexto(e.usuarios.superadmin, general.moduloId, 2);
    // Sus registros no tienen empresa: la RLS no se los muestra al admin; la API sí, solo versión y fecha.
    const r = await como(e.usuarios.adminAndina).get(`/gestion/cursos/${general.id}/versiones`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.datos).toEqual([
      { version: 2, fecha: expect.any(String), actual: true },
      { version: 1, fecha: expect.any(String), actual: false },
    ]);
  });
  it('decisión #24 · RN-CUR-11: la ficha con «[MUESTRA]» tampoco se publica donde no está permitido', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const m = await como(e.usuarios.adminAndina).post(`/cursos/${curso.id}/modulos`, {
      titulo: 'Escena',
    });
    await agregarTexto(e.usuarios.adminAndina, m.body.modulo.id as string, 1);
    await bd.curso.update({
      where: { id: curso.id },
      data: { portada_url: '/muestra/cursos/rcp.jpg', habilidades: ['[MUESTRA] Rescate'] },
    });
    await bd.evaluacion.create({
      data: {
        curso_id: curso.id,
        banco_id: curso.banco_id,
        cantidad_sorteo: 1,
        mostrar_respuestas: false,
      },
    });
    await bd.pregunta.create({
      data: {
        banco_id: curso.banco_id,
        tipo: 'verdadero_falso',
        dificultad: 'facil',
        enunciado: '¿Se llama primero a la brigada?',
        origen: 'manual',
      },
    });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(configuracionDePrueba({ DATABASE_URL: url }))],
    })
      .overrideProvider(ENTORNO_MUESTRA)
      .useValue({ APP_ENTORNO: 'produccion' })
      .compile();
    const produccion = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(produccion, bd);
    configurarAplicacion(produccion, configuracionDePrueba({ DATABASE_URL: url }));
    await produccion.init();
    try {
      const r = await request(produccion.getHttpServer())
        .post(`/v1/cursos/${curso.id}/publicar`)
        .set(CABECERA_USUARIO_PRUEBA, e.usuarios.adminAndina);
      expect(r.status).toBe(422);
      expect(r.body.error.mensaje).toBe(MENSAJE_CONTENIDO_MUESTRA);
    } finally {
      await produccion.close();
    }
  });
});
