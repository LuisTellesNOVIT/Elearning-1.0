import { claveDeMarca } from './datos-acceso.js';
import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, MENSAJE_CONTENIDO_MUESTRA, type PrismaClient } from '@novit/db';
import JSZip from 'jszip';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import { ENTORNO_MUESTRA } from '../src/cursos/gestion/cursos-gestion.service.js';
import { MENSAJES_ESTRUCTURA } from '../src/cursos/gestion/estructura.service.js';
import {
  ENTREGAS_SCORM,
  MENSAJES_RECURSOS,
  RecursosService,
  TEMA_TRANSCODIFICACION,
} from '../src/cursos/gestion/recursos.service.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../src/infraestructura/archivos/almacen-archivos.js';
import { SERVICIO_COLAS, type ServicioColas } from '../src/infraestructura/colas/servicio-colas.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-A03 (#67) contra PostgreSQL real, con la RLS de #52 y tokens como los del login (#139).
// Cubre RN-CUR-01 a RN-CUR-06 y RN-CUR-08 a RN-CUR-10, RN-BAN-07, RN-SEG-08 y los casos CP-CUR-01
// a CP-CUR-06, CP-CUR-08 a CP-CUR-10, CP-CUR-14 y CP-BAN-03 (la parte de publicar). CP-CUR-07 (HLS)
// queda pendiente de #161.

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const MB = 1024 * 1024;

/** Cabecera PNG con las dimensiones pedidas (RN-CUR-03 lee solo la cabecera). */
function png(ancho: number, alto: number, relleno = 0): Buffer {
  const b = Buffer.alloc(33 + relleno);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(ancho, 16);
  b.writeUInt32BE(alto, 20);
  return b;
}

function jpeg(ancho: number, alto: number): Buffer {
  return Buffer.from([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    alto >> 8,
    alto & 0xff,
    ancho >> 8,
    ancho & 0xff,
    0x03,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
}

function webp(ancho: number, alto: number): Buffer {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'ascii');
  b.write('WEBP', 8, 'ascii');
  b.write('VP8X', 12, 'ascii');
  b.writeUIntLE(ancho - 1, 24, 3);
  b.writeUIntLE(alto - 1, 27, 3);
  return b;
}

const MANIFIESTO_12 = `<?xml version="1.0"?>
<manifest identifier="altura" xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
  <metadata><schema>ADL SCORM</schema><schemaversion>1.2</schemaversion></metadata>
  <organizations default="org"><organization identifier="org"><title>Trabajos en altura</title>
    <item identifier="i1" identifierref="r1"><title>Inicio</title></item></organization></organizations>
  <resources><resource identifier="r1" type="webcontent" adlcp:scormtype="sco" href="contenido/index.html"/></resources>
</manifest>`;

async function zip(archivos: Record<string, string | Buffer>): Promise<Buffer> {
  const z = new JSZip();
  for (const [nombre, texto] of Object.entries(archivos)) z.file(nombre, texto);
  return z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/**
 * Daña los datos comprimidos de `nombre` dentro del ZIP: el primer byte del flujo DEFLATE pasa a
 * 0xFF (bloque de tipo reservado), así el ZIP abre pero ese archivo no se puede descomprimir.
 */
function danarEntrada(z: Buffer, nombre: string): Buffer {
  const copia = Buffer.from(z);
  const firma = Buffer.from('PK\x03\x04', 'latin1');
  let i = copia.indexOf(firma);
  while (i !== -1) {
    const largoNombre = copia.readUInt16LE(i + 26);
    const largoExtra = copia.readUInt16LE(i + 28);
    if (copia.toString('utf8', i + 30, i + 30 + largoNombre) === nombre) {
      copia[i + 30 + largoNombre + largoExtra] = 0xff;
      return copia;
    }
    i = copia.indexOf(firma, i + 4);
  }
  throw new Error(`El ZIP no tiene «${nombre}».`);
}

const codigoAleatorio = (prefijo: string) =>
  `${prefijo}${Array.from({ length: 6 - prefijo.length }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(0, 31)]).join('')}`;

describe('HU-A03 · Cursos, editor y SCORM (#67)', () => {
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
      await bd.categoria.create({ data: { nombre: `Seguridad ${e.sufijo}`, orden: 99 } })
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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const como = (usuarioId: string, s: Servidor = servidor) => {
    const conSesion = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => conSesion(request(s).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object) =>
        conSesion(request(s).post(`/v1${ruta}`)).send(cuerpo),
      put: (ruta: string, cuerpo: object) => conSesion(request(s).put(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo: object) =>
        conSesion(request(s).patch(`/v1${ruta}`)).send(cuerpo),
      delete: (ruta: string) => conSesion(request(s).delete(`/v1${ruta}`)),
    };
  };

  const crearCurso = async (adminId: string, extra: Record<string, unknown> = {}) => {
    const r = await como(adminId).post('/cursos', {
      codigo: codigoAleatorio('C'),
      titulo: `Curso ${randomUUID().slice(0, 8)}`,
      categoria_id: categoria,
      descripcion: 'Curso de prevención para los trabajadores de planta y obra.',
      ...extra,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { id: string; banco_id: string; codigo: string; version: number };
  };

  /** Sube un archivo con el flujo real: subida firmada → PUT → confirmar. */
  const subir = async (
    adminId: string,
    cursoId: string,
    tipo: string,
    nombre: string,
    mime: string,
    contenido: Buffer,
  ) => {
    const pedido = await como(adminId).post('/recursos/subidas', {
      curso_id: cursoId,
      tipo,
      nombre,
      mime,
      bytes: contenido.length,
    });
    if (pedido.status !== 201) return { pedido, confirmado: null };
    const subida = pedido.body.subida as { url: string; encabezados: Record<string, string> };
    const put = await request(servidor).put(subida.url).set(subida.encabezados).send(contenido);
    expect(put.status).toBe(204);
    const confirmado = await como(adminId).post(`/recursos/${pedido.body.recurso.id}/confirmar`);
    return { pedido, confirmado };
  };

  const agregarModulo = async (adminId: string, cursoId: string, titulo = 'Normativa') => {
    const r = await como(adminId).post(`/cursos/${cursoId}/modulos`, { titulo });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.modulo.id as string;
  };

  const agregarTexto = async (adminId: string, moduloId: string, n: number) => {
    const r = await como(adminId).post(`/modulos/${moduloId}/lecciones`, {
      titulo: `Lección ${n}`,
      tipo: 'texto',
      duracion_min: 5,
      contenido_texto: `<p>Contenido de la lección ${n}.</p>`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { leccion: { id: string }; version: number; version_nueva: boolean };
  };

  /** Evaluación final y banco con `preguntas` (los cargan HU-A04/A05; aquí, directo en la base). */
  const configurarEvaluacion = async (
    cursoId: string,
    bancoId: string,
    sorteo: number,
    preguntas: number,
  ) => {
    await bd.evaluacion.create({
      data: {
        curso_id: cursoId,
        banco_id: bancoId,
        cantidad_sorteo: sorteo,
        mostrar_respuestas: false,
      },
    });
    for (let i = 0; i < preguntas; i++) {
      await bd.pregunta.create({
        data: {
          banco_id: bancoId,
          tipo: 'verdadero_falso',
          dificultad: 'facil',
          enunciado: `¿El arnés se revisa antes de cada uso? (${i + 1})`,
          origen: 'manual',
        },
      });
    }
  };

  /** Curso publicado con `n` lecciones de texto en un módulo. */
  const cursoPublicado = async (adminId: string, n: number) => {
    const curso = await crearCurso(adminId);
    const modulo = await agregarModulo(adminId, curso.id);
    const lecciones: string[] = [];
    for (let i = 1; i <= n; i++)
      lecciones.push((await agregarTexto(adminId, modulo, i)).leccion.id);
    await bd.curso.update({
      where: { id: curso.id },
      data: { portada_url: '/muestra/cursos/alt.jpg' },
    });
    await configurarEvaluacion(curso.id, curso.banco_id, 5, 5);
    const r = await como(adminId).post(`/cursos/${curso.id}/publicar`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return { ...curso, modulo, lecciones };
  };

  /** Trabajador de la empresa con una matrícula en el curso. */
  const matricular = async (
    empresaId: string,
    cursoId: string,
    estado: 'no_iniciado' | 'en_curso' | 'completado' | 'aprobado' | 'desaprobado',
    avance: number,
  ) => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresaId,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres: 'Juan',
        apellido_paterno: 'Huamán',
        debe_cambiar_password: false,
        estado: 'activo',
        origen: 'manual',
      },
    });
    // Con el rol trabajador, para que pueda seguir sus lecciones por la API (CP-CUR-05).
    const trabajador = await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: trabajador.id } });
    return bd.matricula.create({
      data: {
        empresa_id: empresaId,
        usuario_id: u.id,
        curso_id: cursoId,
        origen: 'admin',
        estado,
        avance_pct: avance,
        nota_minima: 14,
        version_curso: 1,
        ...(estado === 'aprobado'
          ? { nota_final: 16 }
          : estado === 'desaprobado'
            ? { nota_final: 10 }
            : {}),
      },
    });
  };

  const completar = (matriculaId: string, lecciones: readonly string[]) =>
    bd.progresoLeccion.createMany({
      data: lecciones.map((leccion_id) => ({
        matricula_id: matriculaId,
        leccion_id,
        estado: 'completada' as const,
        pct_visto: 100,
        completada_en: new Date(),
      })),
    });

  // ── RN-CUR-01 · Título (CP-CUR-03) ───────────────────────────────────────

  it('CP-CUR-03: título repetido 409, 4 y 121 caracteres 422, 5 y 120 se crean y otra empresa sí puede', async () => {
    const admin = como(e.usuarios.adminAndina);
    const alta = (titulo: string) =>
      admin.post('/cursos', { codigo: codigoAleatorio('T'), titulo, categoria_id: categoria });
    expect((await alta('Trabajos en altura')).status).toBe(201);

    const repetido = await alta('Trabajos en altura');
    expect(repetido.status).toBe(409);
    expect(repetido.body.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Ya existe un curso con ese título.',
    });
    // Sin distinguir mayúsculas ni tildes, como RN-ORG-04.
    expect((await alta('TRABAJOS EN ÁLTURA')).status).toBe(409);

    for (const largo of [4, 121]) {
      const r = await alta('a'.repeat(largo));
      expect(r.status).toBe(422);
      expect(r.body.error.fields).toEqual([
        {
          campo: 'titulo',
          codigo: 'RN-CUR-01',
          mensaje: 'Ingresa un título de 5 a 120 caracteres.',
        },
      ]);
    }
    expect((await alta('b'.repeat(5))).status).toBe(201);
    expect((await alta('c'.repeat(120))).status).toBe(201);

    const otra = await como(e.usuarios.adminArequipa).post('/cursos', {
      codigo: codigoAleatorio('T'),
      titulo: 'Trabajos en altura',
      categoria_id: categoria,
    });
    expect(otra.status).toBe(201);
  });

  // ── RN-CUR-08 · Código (CP-CUR-08) ────────────────────────────────────────

  it('CP-CUR-08: «S» y «SEGURID» 422; código general y propio 409; en borrador cambia y publicado no', async () => {
    const general = await crearCurso(e.usuarios.superadmin, { codigo: codigoAleatorio('G') });
    const propio = await crearCurso(e.usuarios.adminAndina, { codigo: codigoAleatorio('A') });
    const admin = como(e.usuarios.adminAndina);
    for (const codigo of ['S', 'SEGURID']) {
      const r = await admin.post('/cursos', {
        codigo,
        titulo: `Curso ${codigo} x`,
        categoria_id: categoria,
      });
      expect(r.status).toBe(422);
      expect(r.body.error.fields[0]).toMatchObject({ campo: 'codigo', codigo: 'RN-CUR-08' });
    }
    for (const codigo of [general.codigo, propio.codigo]) {
      const r = await admin.post('/cursos', {
        codigo,
        titulo: `Otro ${codigo} curso`,
        categoria_id: categoria,
      });
      expect(r.status).toBe(409);
      expect(r.body.error).toMatchObject({
        codigo: 'CONFLICTO',
        mensaje: 'Ya existe un curso con ese código.',
      });
    }
    // Otra empresa sí puede usar el código propio de Andina (único por empresa).
    expect(
      (
        await como(e.usuarios.adminArequipa).post('/cursos', {
          codigo: propio.codigo,
          titulo: 'Curso con el mismo código',
          categoria_id: categoria,
        })
      ).status,
    ).toBe(201);

    const curso = await crearCurso(e.usuarios.adminAndina, { codigo: codigoAleatorio('B') });
    const nuevo = codigoAleatorio('B');
    const cambio = await admin.patch(`/cursos/${curso.id}`, { codigo: nuevo });
    expect(cambio.status).toBe(200);
    expect(cambio.body.codigo).toBe(nuevo);

    const modulo = await agregarModulo(e.usuarios.adminAndina, curso.id);
    await agregarTexto(e.usuarios.adminAndina, modulo, 1);
    await bd.curso.update({
      where: { id: curso.id },
      data: { portada_url: '/muestra/cursos/alt.jpg' },
    });
    await configurarEvaluacion(curso.id, curso.banco_id, 2, 2);
    expect((await admin.post(`/cursos/${curso.id}/publicar`)).status).toBe(200);

    const fijo = await admin.patch(`/cursos/${curso.id}`, { codigo: codigoAleatorio('B') });
    expect(fijo.status).toBe(409);
    expect(fijo.body.error.mensaje).toBe('El código no se puede cambiar en un curso publicado.');
    const guardado = await bd.curso.findUniqueOrThrow({ where: { id: curso.id } });
    expect(guardado.codigo).toBe(nuevo);
  });

  // ── RN-CUR-02 y RN-BAN-07 · Publicar (CP-CUR-01, CP-BAN-03) ───────────────

  it('CP-CUR-01: sin portada ni evaluación final responde 422 «Para publicar falta: portada, evaluación final.» y sigue en borrador', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const modulo = await agregarModulo(e.usuarios.adminAndina, curso.id);
    await agregarTexto(e.usuarios.adminAndina, modulo, 1);
    const r = await como(e.usuarios.adminAndina).post(`/cursos/${curso.id}/publicar`);
    expect(r.status).toBe(422);
    expect(r.body.error.mensaje).toBe('Para publicar falta: portada, evaluación final.');
    expect(r.body.error.fields.map((f: { campo: string }) => f.campo)).toEqual([
      'portada',
      'evaluacion',
    ]);
    expect((await bd.curso.findUniqueOrThrow({ where: { id: curso.id } })).estado).toBe('borrador');

    // Sin descripción ni lecciones, lo lista también.
    const vacio = await crearCurso(e.usuarios.adminAndina, { descripcion: '' });
    const r2 = await como(e.usuarios.adminAndina).post(`/cursos/${vacio.id}/publicar`);
    expect(r2.body.error.mensaje).toBe(
      'Para publicar falta: portada, descripción de al menos 30 caracteres, un módulo con al menos una lección, evaluación final.',
    );
  });

  it('CP-BAN-03: la evaluación sortea 10 y el banco tiene 7: no se publica (RN-BAN-07)', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const modulo = await agregarModulo(e.usuarios.adminAndina, curso.id);
    await agregarTexto(e.usuarios.adminAndina, modulo, 1);
    await bd.curso.update({
      where: { id: curso.id },
      data: { portada_url: '/muestra/cursos/alt.jpg' },
    });
    await configurarEvaluacion(curso.id, curso.banco_id, 10, 7);

    const detalle = await como(e.usuarios.adminAndina).get(`/gestion/cursos/${curso.id}`);
    expect(detalle.body.faltantes).toEqual([
      {
        campo: 'banco',
        codigo: 'RN-BAN-07',
        mensaje: 'La evaluación sortea 10 preguntas, pero el banco solo tiene 7.',
      },
    ]);
    const r = await como(e.usuarios.adminAndina).post(`/cursos/${curso.id}/publicar`);
    expect(r.status).toBe(422);
    expect(r.body.error.mensaje).toBe(
      'La evaluación sortea 10 preguntas, pero el banco solo tiene 7.',
    );
    expect((await bd.curso.findUniqueOrThrow({ where: { id: curso.id } })).estado).toBe('borrador');
  });

  it('decisión #24: no publica contenido «[MUESTRA]» donde no está permitido', async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(configuracionDePrueba({ DATABASE_URL: url }))],
    })
      .overrideProvider(ENTORNO_MUESTRA)
      .useValue({ APP_ENTORNO: 'produccion' })
      .compile();
    const otra = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(otra, bd);
    configurarAplicacion(otra, configuracionDePrueba({ DATABASE_URL: url }));
    await otra.init();
    try {
      const curso = await crearCurso(e.usuarios.adminAndina, {
        titulo: `[MUESTRA] Altura ${e.sufijo}`,
      });
      const m = await agregarModulo(e.usuarios.adminAndina, curso.id);
      await agregarTexto(e.usuarios.adminAndina, m, 1);
      await bd.curso.update({
        where: { id: curso.id },
        data: { portada_url: '/muestra/cursos/alt.jpg' },
      });
      await configurarEvaluacion(curso.id, curso.banco_id, 1, 1);
      const r = await como(e.usuarios.adminAndina, otra.getHttpServer()).post(
        `/cursos/${curso.id}/publicar`,
      );
      expect(r.status).toBe(422);
      expect(r.body.error.mensaje).toBe(MENSAJE_CONTENIDO_MUESTRA);
      // En local y pruebas sí se permite.
      expect((await como(e.usuarios.adminAndina).post(`/cursos/${curso.id}/publicar`)).status).toBe(
        200,
      );
    } finally {
      await otra.close();
    }
  });

  // ── Ciclo de vida y RN-CUR-04 (CP-CUR-05, P-79) ───────────────────────────

  it('CP-CUR-05: con 2 matrículas en curso no se elimina (409); se archiva, la matrícula nueva responde 409 y las matrículas siguen guardando avance', async () => {
    const curso = await cursoPublicado(e.usuarios.adminAndina, 2);
    const m1 = await matricular(e.andina, curso.id, 'en_curso', 50);
    const m2 = await matricular(e.andina, curso.id, 'en_curso', 0);
    const admin = como(e.usuarios.adminAndina);

    const eliminar = await admin.delete(`/cursos/${curso.id}`);
    expect(eliminar.status).toBe(409);
    expect(eliminar.body.error.mensaje).toBe(
      'El curso tiene matrículas activas. Archívalo en lugar de eliminarlo.',
    );
    expect((await bd.curso.findUniqueOrThrow({ where: { id: curso.id } })).eliminado_en).toBeNull();

    const archivar = await admin.post(`/cursos/${curso.id}/archivar`);
    expect(archivar.status).toBe(200);
    expect(archivar.body.estado).toBe('archivado');
    expect((await bd.curso.findUniqueOrThrow({ where: { id: curso.id } })).estado).toBe(
      'archivado',
    );
    for (const m of [m1, m2]) {
      const despues = await bd.matricula.findUniqueOrThrow({ where: { id: m.id } });
      expect(despues.estado).toBe('en_curso');
      expect(Number(despues.avance_pct)).toBe(Number(m.avance_pct));
    }

    // La matrícula nueva se rechaza con 409 (RN-CUR-04). En la etapa 1 solo existe la
    // autoinscripción (POST /me/matriculas); la matrícula por el admin espera a P-82 (#160).
    const nueva = await como(e.usuarios.rosaLima).post('/me/matriculas', { curso_id: curso.id });
    expect(nueva.status).toBe(409);
    expect(nueva.body.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Este curso está archivado y no admite matrículas nuevas.',
    });
    expect(
      await bd.matricula.count({ where: { curso_id: curso.id, usuario_id: e.usuarios.rosaLima } }),
    ).toBe(0);

    // Un trabajador ya matriculado continúa sus lecciones y guarda avance.
    const avance = await como(m2.usuario_id).put(
      `/matriculas/${m2.id}/lecciones/${curso.lecciones[0]}/progreso`,
      { al_final: true },
    );
    expect(avance.status, JSON.stringify(avance.body)).toBe(200);
    expect(avance.body).toMatchObject({ estado: 'completada', matricula: { avance_pct: 50 } });
    const m2Despues = await bd.matricula.findUniqueOrThrow({ where: { id: m2.id } });
    expect(m2Despues.estado).toBe('en_curso');
    expect(Number(m2Despues.avance_pct)).toBe(50);
    expect(
      (await como(m1.usuario_id).get(`/lecciones/${curso.lecciones[1]}/reproducir`)).status,
    ).toBe(200);
    expect(await bd.matricula.count({ where: { curso_id: curso.id, estado: 'en_curso' } })).toBe(2);

    // Toda otra transición: 409 TRANSICION_INVALIDA (P-79).
    const otraVez = await admin.post(`/cursos/${curso.id}/archivar`);
    expect(otraVez.status).toBe(409);
    expect(otraVez.body.error.codigo).toBe('TRANSICION_INVALIDA');
    // Archivado → publicado vuelve a validar y se permite.
    expect((await admin.post(`/cursos/${curso.id}/publicar`)).status).toBe(200);
    const publicado = await admin.post(`/cursos/${curso.id}/publicar`);
    expect(publicado.status).toBe(409);
    expect(publicado.body.error.codigo).toBe('TRANSICION_INVALIDA');

    const borrador = await crearCurso(e.usuarios.adminAndina);
    expect((await admin.post(`/cursos/${borrador.id}/archivar`)).body.error.codigo).toBe(
      'TRANSICION_INVALIDA',
    );
    expect((await admin.delete(`/cursos/${borrador.id}`)).status).toBe(204);
    expect((await admin.get(`/gestion/cursos/${borrador.id}`)).status).toBe(404);
  });

  // ── RN-CUR-05 · Versiones (CP-CUR-06, CP-CUR-10) ──────────────────────────

  it('CP-CUR-06: cambiar la lección 4 crea la versión 2, conserva 1 a 3 y recalcula el avance a 30 %', async () => {
    const curso = await cursoPublicado(e.usuarios.adminAndina, 10);
    const m = await matricular(e.andina, curso.id, 'en_curso', 40);
    await completar(m.id, curso.lecciones.slice(0, 4));

    const r = await como(e.usuarios.adminAndina).patch(`/lecciones/${curso.lecciones[3]}`, {
      contenido_texto: '<p>Nuevo procedimiento de bloqueo.</p>',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ version: 2, version_nueva: true, matriculas_actualizadas: 1 });

    expect((await bd.curso.findUniqueOrThrow({ where: { id: curso.id } })).version).toBe(2);
    const despues = await bd.matricula.findUniqueOrThrow({ where: { id: m.id } });
    expect(despues.version_curso).toBe(2);
    expect(Number(despues.avance_pct)).toBe(30);
    const progresos = await bd.progresoLeccion.findMany({ where: { matricula_id: m.id } });
    const estado = (leccion: string | undefined) =>
      progresos.find((p) => p.leccion_id === leccion)?.estado;
    expect(curso.lecciones.slice(0, 3).map(estado)).toEqual([
      'completada',
      'completada',
      'completada',
    ]);
    expect(estado(curso.lecciones[3])).toBe('pendiente');

    // Cambiar solo el título o los materiales no crea versión (P-80).
    const titulo = await como(e.usuarios.adminAndina).patch(`/lecciones/${curso.lecciones[0]}`, {
      titulo: 'Bienvenida',
    });
    expect(titulo.body).toMatchObject({ version: 2, version_nueva: false });
  });

  it('CP-CUR-10: completado, aprobado y desaprobado conservan estado, avance y versión 1', async () => {
    const curso = await cursoPublicado(e.usuarios.adminAndina, 3);
    const completado = await matricular(e.andina, curso.id, 'completado', 100);
    const aprobado = await matricular(e.andina, curso.id, 'aprobado', 100);
    const desaprobado = await matricular(e.andina, curso.id, 'desaprobado', 100);
    for (const m of [completado, aprobado, desaprobado]) await completar(m.id, curso.lecciones);

    await como(e.usuarios.adminAndina).patch(`/lecciones/${curso.lecciones[1]}`, {
      contenido_texto: '<p>Cambio de contenido.</p>',
    });
    const nueva = await agregarTexto(e.usuarios.adminAndina, curso.modulo, 4);
    expect(nueva.version).toBe(3);

    for (const m of [completado, aprobado, desaprobado]) {
      const d = await bd.matricula.findUniqueOrThrow({ where: { id: m.id } });
      expect(d.estado).toBe(m.estado);
      expect(Number(d.avance_pct)).toBe(100);
      expect(d.version_curso).toBe(1);
      expect(d.nota_final?.toString() ?? null).toBe(m.nota_final?.toString() ?? null);
      const p = await bd.progresoLeccion.findMany({ where: { matricula_id: m.id } });
      expect(p.every((x) => x.estado === 'completada')).toBe(true);
    }

    // Quien ya terminó conserva su avance: esa lección no se elimina.
    const eliminar = await como(e.usuarios.adminAndina).delete(`/lecciones/${curso.lecciones[0]}`);
    expect(eliminar.status).toBe(409);
    expect(eliminar.body.error.mensaje).toBe(MENSAJES_ESTRUCTURA.leccionConAvanceCerrado);
  });

  // ── RN-CUR-09 · Lecciones (CP-CUR-09) ─────────────────────────────────────

  it('CP-CUR-09: texto sin script, 50,001 caracteres 422, http:// 422, https:// se guarda y el PDF va a Materiales', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const modulo = await agregarModulo(e.usuarios.adminAndina, curso.id);
    const admin = como(e.usuarios.adminAndina);
    const leccion = (cuerpo: object) =>
      admin.post(`/modulos/${modulo}/lecciones`, { titulo: 'Lección', ...cuerpo });

    const texto = await leccion({
      tipo: 'texto',
      contenido_texto: '<p>Revise el <strong>arnés</strong>.</p><script>alert("robar")</script>',
    });
    expect(texto.status).toBe(201);
    expect(texto.body.leccion.contenido_texto).toBe('<p>Revise el <strong>arnés</strong>.</p>');

    const largo = await leccion({ tipo: 'texto', contenido_texto: 'a'.repeat(50_001) });
    expect(largo.status).toBe(422);
    expect(largo.body.error.fields[0]).toMatchObject({
      campo: 'contenido_texto',
      mensaje: 'El texto de la lección no puede superar 50,000 caracteres.',
    });

    const http = await leccion({ tipo: 'enlace', url: 'http://www.gob.pe/sunafil' });
    expect(http.status).toBe(422);
    expect(http.body.error.fields[0]).toMatchObject({
      campo: 'url',
      mensaje: 'El enlace debe empezar con https://.',
    });
    const https = await leccion({ tipo: 'enlace', url: 'https://www.gob.pe/sunafil' });
    expect(https.status).toBe(201);
    expect(https.body.leccion.url).toBe('https://www.gob.pe/sunafil');

    // sesion_vivo no está en el editor (decisión #18).
    expect((await leccion({ tipo: 'sesion_vivo' })).status).toBe(422);

    const video = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'video',
      'arnes.mp4',
      'video/mp4',
      Buffer.from('....ftypisom'),
    );
    expect(video.confirmado?.status).toBe(200);
    const pdf = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'pdf',
      'ficha.pdf',
      'application/pdf',
      Buffer.from('%PDF-1.7 ficha'),
    );
    expect(pdf.confirmado?.status).toBe(200);
    const conMaterial = await leccion({
      tipo: 'video',
      recurso_id: video.pedido.body.recurso.id,
      materiales: [{ recurso_id: pdf.pedido.body.recurso.id, nombre: 'Ficha del arnés' }],
    });
    expect(conMaterial.status, JSON.stringify(conMaterial.body)).toBe(201);
    expect(conMaterial.body.leccion.materiales).toMatchObject([
      { orden: 1, nombre: 'Ficha del arnés' },
    ]);

    // Un PDF no sirve como video.
    const mal = await leccion({ tipo: 'video', recurso_id: pdf.pedido.body.recurso.id });
    expect(mal.status).toBe(422);
  });

  it('CP-CUR-09: en un curso publicado, los materiales no crean versión ni cambian el avance', async () => {
    const curso = await cursoPublicado(e.usuarios.adminAndina, 2);
    const m = await matricular(e.andina, curso.id, 'en_curso', 50);
    await completar(m.id, [curso.lecciones[0] ?? '']);
    const pdf = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'pdf',
      'ficha.pdf',
      'application/pdf',
      Buffer.from('%PDF-1.7'),
    );
    const r = await como(e.usuarios.adminAndina).patch(`/lecciones/${curso.lecciones[0]}`, {
      materiales: [{ recurso_id: pdf.pedido.body.recurso.id, nombre: 'Ficha' }],
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ version: 1, version_nueva: false });
    const d = await bd.matricula.findUniqueOrThrow({ where: { id: m.id } });
    expect(Number(d.avance_pct)).toBe(50);
    expect(d.version_curso).toBe(1);
  });

  // ── RN-CUR-06 y RN-CUR-03 · Archivos (CP-CUR-02, CP-CUR-04) ───────────────

  it('CP-CUR-02: un MP4 de 2.5 GB responde 413 «El archivo supera el máximo de 2048 MB.»', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const r = await como(e.usuarios.adminAndina).post('/recursos/subidas', {
      curso_id: curso.id,
      tipo: 'video',
      nombre: 'induccion.mp4',
      mime: 'video/mp4',
      bytes: Math.round(2.5 * 1024 * MB),
    });
    expect(r.status).toBe(413);
    expect(r.body.error).toMatchObject({
      codigo: 'ARCHIVO_GRANDE',
      mensaje: 'El archivo supera el máximo de 2048 MB.',
    });
    // Tampoco se acepta si el archivo subido pasa del máximo firmado.
    const pedido = await como(e.usuarios.adminAndina).post('/recursos/subidas', {
      curso_id: curso.id,
      tipo: 'pdf',
      nombre: 'manual.pdf',
      mime: 'application/pdf',
      bytes: 10,
    });
    const put = await request(servidor)
      .put(pedido.body.subida.url as string)
      .set(pedido.body.subida.encabezados as Record<string, string>)
      .send(Buffer.from('%PDF-1.7 demasiado largo'));
    expect(put.status).toBe(413);
  });

  it('CP-CUR-04: GIF, JPG 1279×720 y PNG de 5.1 MB responden 422 sin cambiar la portada; WebP 1600×1200 se acepta', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const admin = como(e.usuarios.adminAndina);
    const gif = await admin.post('/recursos/subidas', {
      curso_id: curso.id,
      tipo: 'portada',
      nombre: 'portada.gif',
      mime: 'image/gif',
      bytes: 2000,
    });
    expect(gif.status).toBe(422);
    expect(gif.body.error.fields[0]).toMatchObject({
      codigo: 'RN-CUR-03',
      mensaje: 'La portada debe ser una imagen JPG, PNG o WebP.',
    });

    const pequena = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'portada',
      'portada.jpg',
      'image/jpeg',
      jpeg(1279, 720),
    );
    expect(pequena.confirmado?.status).toBe(200);
    const usarPequena = await admin.patch(`/cursos/${curso.id}`, {
      portada_recurso_id: pequena.pedido.body.recurso.id,
    });
    expect(usarPequena.status).toBe(422);
    expect(usarPequena.body.error.fields[0].mensaje).toBe(
      'La portada debe medir al menos 1280×720 píxeles.',
    );

    const pesada = await admin.post('/recursos/subidas', {
      curso_id: curso.id,
      tipo: 'portada',
      nombre: 'portada.png',
      mime: 'image/png',
      bytes: Math.round(5.1 * MB),
    });
    expect(pesada.status).toBe(422);
    expect(pesada.body.error.fields[0].mensaje).toBe('La portada no puede pesar más de 5 MB.');
    expect((await bd.curso.findUniqueOrThrow({ where: { id: curso.id } })).portada_url).toBe('');

    const buena = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'portada',
      'portada.webp',
      'image/webp',
      webp(1600, 1200),
    );
    const usar = await admin.patch(`/cursos/${curso.id}`, {
      portada_recurso_id: buena.pedido.body.recurso.id,
    });
    expect(usar.status).toBe(200);
    expect(usar.body.portada_url).toMatch(/^archivo:cursos\//);
    expect(usar.body.portada).toMatch(/archivos-locales\?clave=/);

    // Un archivo que no es imagen no se confirma como portada.
    const falsa = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'portada',
      'portada.png',
      'image/png',
      Buffer.from('no soy un png'),
    );
    expect(falsa.confirmado?.status).toBe(422);
    expect(await bd.recurso.count({ where: { id: falsa.pedido.body.recurso.id } })).toBe(0);
    // Un PNG válido pero de 1279×720 tampoco sirve.
    const p = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'portada',
      'chica.png',
      'image/png',
      png(1279, 720),
    );
    expect(
      (await admin.patch(`/cursos/${curso.id}`, { portada_recurso_id: p.pedido.body.recurso.id }))
        .status,
    ).toBe(422);
  });

  // ── RN-CUR-10 · SCORM (CP-CUR-14, propuesto en #163) ──────────────────────

  it('CP-CUR-14: ZIP de 510 MB rechazado; sin manifiesto y xAPI quedan en error; SCORM 1.2 queda listo', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const admin = como(e.usuarios.adminAndina);
    const grande = await admin.post('/recursos/subidas', {
      curso_id: curso.id,
      tipo: 'scorm',
      nombre: 'curso.zip',
      mime: 'application/zip',
      bytes: 510 * MB,
    });
    expect(grande.status).toBe(413);
    expect(grande.body.error.mensaje).toBe('El archivo supera el máximo de 500 MB.');

    const registrar = async (nombre: string, contenido: Buffer) => {
      const s = await subir(
        e.usuarios.adminAndina,
        curso.id,
        'scorm',
        nombre,
        'application/zip',
        contenido,
      );
      expect(s.confirmado?.status).toBe(200);
      const r = await admin.post('/scorm', { recurso_id: s.pedido.body.recurso.id });
      expect(r.status).toBe(201);
      const recursoId = s.pedido.body.recurso.id as string;
      // La cola en memoria lo procesa enseguida.
      await expect
        .poll(
          async () =>
            (await bd.paqueteScorm.findFirstOrThrow({ where: { recurso_id: recursoId } })).estado,
          {
            timeout: 10_000,
          },
        )
        .not.toBe('procesando');
      return {
        recursoId,
        paquete: await bd.paqueteScorm.findFirstOrThrow({ where: { recurso_id: recursoId } }),
      };
    };

    const sinManifiesto = await registrar(
      'sin-manifiesto.zip',
      await zip({ 'index.html': '<p>Hola</p>' }),
    );
    expect(sinManifiesto.paquete).toMatchObject({
      estado: 'error',
      error: 'El paquete no tiene imsmanifest.xml en la raíz del ZIP.',
    });
    const xapi = await registrar(
      'xapi.zip',
      await zip({ 'tincan.xml': '<tincan/>', 'index.html': 'x' }),
    );
    expect(xapi.paquete).toMatchObject({
      estado: 'error',
      error: 'El paquete es xAPI (Tin Can) o cmi5: solo se admiten SCORM 1.2 y 2004.',
    });
    const valido = await registrar(
      'altura-scorm12.zip',
      await zip({ 'imsmanifest.xml': MANIFIESTO_12, 'contenido/index.html': '<h1>Altura</h1>' }),
    );
    expect(valido.paquete).toMatchObject({
      estado: 'listo',
      version_scorm: 'v1_2',
      punto_entrada: 'contenido/index.html',
    });

    const modulo = await agregarModulo(e.usuarios.adminAndina, curso.id);
    const conError = await admin.post(`/modulos/${modulo}/lecciones`, {
      titulo: 'Paquete',
      tipo: 'scorm',
      recurso_id: xapi.recursoId,
    });
    expect(conError.status).toBe(422);
    expect(conError.body.error.fields[0].mensaje).toBe(MENSAJES_ESTRUCTURA.scormNoListo);
    const ok = await admin.post(`/modulos/${modulo}/lecciones`, {
      titulo: 'Paquete',
      tipo: 'scorm',
      recurso_id: valido.recursoId,
    });
    expect(ok.status).toBe(201);
    const paquete = ok.body.leccion.recurso.paquetes_scorm[0];
    expect(paquete).toMatchObject({
      estado: 'listo',
      version_scorm: '1.2',
      punto_entrada: 'contenido/index.html',
    });

    // El contenido se sirve con la firma en la ruta, aislado (T-19 #184, A1 de #94): CSP sandbox
    // sin allow-same-origin y el entorno SCORM al inicio de la página.
    const contenido = await request(servidor).get(paquete.url_vista_previa as string);
    expect(contenido.status).toBe(200);
    expect(contenido.text).toMatch(
      /^<script src="\/v1\/scorm-contenido\/entorno\.js\?v=[0-9a-f]{12}"><\/script><h1>Altura<\/h1>$/,
    );
    expect(contenido.headers['content-security-policy']).toMatch(
      /^sandbox allow-scripts allow-forms; frame-ancestors 'self' /,
    );
    expect(contenido.headers['content-security-policy']).not.toContain('allow-same-origin');
    expect(contenido.headers['access-control-allow-origin']).toBe('*');
    expect(contenido.headers['access-control-allow-credentials']).toBeUndefined();
    const entorno = await request(servidor).get('/v1/scorm-contenido/entorno.js');
    expect(entorno.status).toBe(200);
    expect(entorno.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(entorno.text).toContain('API_1484_11');
    const alterada = (paquete.url_vista_previa as string).replace(
      /\/[^/]+\/contenido\//,
      '/firma-falsa/contenido/',
    );
    expect((await request(servidor).get(alterada)).status).toBe(410);
  });

  // ── T-19 (#184): procesamiento SCORM endurecido (M1, M2 y B5 de #94) ──────

  /** Sube el ZIP, lo registra como SCORM y espera a que la cola en memoria lo procese. */
  const registrarScorm = async (cursoId: string, nombre: string, contenido: Buffer) => {
    const s = await subir(
      e.usuarios.adminAndina,
      cursoId,
      'scorm',
      nombre,
      'application/zip',
      contenido,
    );
    expect(s.confirmado?.status).toBe(200);
    const recursoId = s.pedido.body.recurso.id as string;
    const r = await como(e.usuarios.adminAndina).post('/scorm', { recurso_id: recursoId });
    expect(r.status).toBe(201);
    const leer = () => bd.paqueteScorm.findFirstOrThrow({ where: { recurso_id: recursoId } });
    await expect
      .poll(async () => (await leer()).estado, { timeout: 20_000 })
      .not.toBe('procesando');
    return leer();
  };

  it('M1 (#94): un ZIP «bomba» se corta al descomprimir por partes, sin inflarlo en memoria (RN-CUR-06, CP-CUR-14)', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    // 300 MB de ceros comprimidos en unos 300 KB: pasa la razón de compresión (100 veces el ZIP).
    const bomba = await zip({
      'imsmanifest.xml': MANIFIESTO_12,
      'contenido/index.html': '<h1>Altura</h1>',
      'contenido/relleno.bin': Buffer.alloc(300 * MB),
    });
    expect(bomba.length).toBeLessThan(2 * MB);
    let pico = 0;
    const medir = setInterval(() => {
      pico = Math.max(pico, process.memoryUsage().rss);
    }, 5);
    const antes = process.memoryUsage().rss;
    const paquete = await registrarScorm(curso.id, 'bomba.zip', bomba);
    clearInterval(medir);
    expect(paquete).toMatchObject({ estado: 'error', error: MENSAJES_RECURSOS.scormDescomprimido });
    // Antes se inflaba el archivo entero (300 MB más); ahora se corta pasados ~20 MB.
    expect((pico - antes) / MB).toBeLessThan(150);

    // Más de 10,000 archivos: también se rechaza.
    const muchos: Record<string, string> = { 'imsmanifest.xml': MANIFIESTO_12 };
    muchos['contenido/index.html'] = '<h1>Altura</h1>';
    for (let i = 0; i < 10_000; i++) muchos[`contenido/p${String(i)}.txt`] = '';
    const muchosArchivos = await registrarScorm(curso.id, 'muchos.zip', await zip(muchos));
    expect(muchosArchivos).toMatchObject({
      estado: 'error',
      error: MENSAJES_RECURSOS.scormDescomprimido,
    });
  }, 120_000);

  it('M2 (#94): un archivo dañado dentro del ZIP deja el paquete en «error» con el motivo (CP-CUR-14)', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const sano = await zip({
      'imsmanifest.xml': MANIFIESTO_12,
      'contenido/index.html': '<h1>Trabajos en altura</h1>'.repeat(50),
    });
    const paquete = await registrarScorm(
      curso.id,
      'danado.zip',
      danarEntrada(sano, 'contenido/index.html'),
    );
    expect(paquete).toMatchObject({ estado: 'error', error: 'El archivo no es un ZIP válido.' });
  });

  it('M2 (#94): si el almacenamiento falla, se reintenta y en la última entrega queda en «error»', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const s = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'scorm',
      'altura.zip',
      'application/zip',
      await zip({ 'imsmanifest.xml': MANIFIESTO_12, 'contenido/index.html': '<h1>Altura</h1>' }),
    );
    const recurso = s.pedido.body.recurso.id as string;
    // Paquete en «procesando» sin pasar por la cola, para entregar a mano.
    const paquete = await bd.paqueteScorm.create({
      data: { recurso_id: recurso, version_scorm: 'v1_2', punto_entrada: '', estado: 'procesando' },
    });
    const almacen = app.get<AlmacenArchivos>(ALMACEN_ARCHIVOS);
    vi.spyOn(almacen, 'guardar').mockRejectedValue(new Error('Almacenamiento no disponible'));
    const servicio = app.get(RecursosService);
    const estado = async () => bd.paqueteScorm.findUniqueOrThrow({ where: { id: paquete.id } });

    await expect(servicio.procesarScorm(paquete.id, { intento: 1 })).rejects.toThrow(
      'Almacenamiento no disponible',
    );
    expect(await estado()).toMatchObject({ estado: 'procesando', error: null });
    await expect(
      servicio.procesarScorm(paquete.id, { intento: ENTREGAS_SCORM }),
    ).resolves.toBeUndefined();
    expect(await estado()).toMatchObject({
      estado: 'error',
      error: MENSAJES_RECURSOS.scormEncolar,
    });
  });

  it('B5 (#94): si no se puede encolar la transcodificación, la confirmación del video se deshace (#149)', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const colas = app.get<ServicioColas>(SERVICIO_COLAS);
    const encolar = colas.encolar.bind(colas);
    vi.spyOn(colas, 'encolar').mockImplementation((tema, carga, opciones) =>
      tema === TEMA_TRANSCODIFICACION
        ? Promise.reject(new Error('Cola no disponible'))
        : encolar(tema, carga, opciones),
    );
    const admin = como(e.usuarios.adminAndina);
    const contenido = Buffer.from('video de prueba');
    const pedido = await admin.post('/recursos/subidas', {
      curso_id: curso.id,
      tipo: 'video',
      nombre: 'charla.mp4',
      mime: 'video/mp4',
      bytes: contenido.length,
    });
    expect(pedido.status).toBe(201);
    const id = pedido.body.recurso.id as string;
    const { s3_key: clave } = await bd.recurso.findUniqueOrThrow({ where: { id } });
    const subida = pedido.body.subida as { url: string; encabezados: Record<string, string> };
    await request(servidor).put(subida.url).set(subida.encabezados).send(contenido).expect(204);
    const confirmado = await admin.post(`/recursos/${id}/confirmar`);
    expect(confirmado.status).toBe(500);
    // Se deshizo: ni el recurso ni su archivo quedan (antes quedaba confirmado y sin transcodificar).
    expect(await bd.recurso.findUnique({ where: { id } })).toBeNull();
    expect(await app.get<AlmacenArchivos>(ALMACEN_ARCHIVOS).leer(clave)).toBeNull();
  });

  // ── Subtítulos (P-81) ─────────────────────────────────────────────────────

  it('P-81: subtítulos WebVTT por idioma; el repetido responde 409', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const video = await subir(
      e.usuarios.adminAndina,
      curso.id,
      'video',
      'v.mp4',
      'video/mp4',
      Buffer.from('ftyp'),
    );
    const id = video.pedido.body.recurso.id as string;
    const admin = como(e.usuarios.adminAndina);
    const es = await admin.post(`/recursos/${id}/subtitulos`, {
      idioma: 'es',
      vtt: 'WEBVTT\n\n00:00.000 --> 00:02.000\nUse el arnés.\n',
      transcripcion: 'Use el arnés.',
    });
    expect(es.status).toBe(201);
    expect(
      (await admin.post(`/recursos/${id}/subtitulos`, { idioma: 'es', vtt: 'WEBVTT\n' })).status,
    ).toBe(409);
    expect(
      (await admin.post(`/recursos/${id}/subtitulos`, { idioma: 'qu', vtt: 'no es vtt' })).status,
    ).toBe(422);
    expect((await admin.delete(`/subtitulos/${es.body.id}`)).status).toBe(204);
  });

  // ── RN-SEG-08 · Alcance y permisos ────────────────────────────────────────

  it('RN-SEG-08: otra empresa 404; catálogo general 403 para el admin_empresa; sin permiso 403', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const ajeno = como(e.usuarios.adminArequipa);
    expect((await ajeno.patch(`/cursos/${curso.id}`, { titulo: 'Curso ajeno' })).status).toBe(404);
    expect((await ajeno.post(`/cursos/${curso.id}/publicar`)).status).toBe(404);
    expect((await ajeno.delete(`/cursos/${curso.id}`)).status).toBe(404);
    expect((await ajeno.post(`/cursos/${curso.id}/modulos`, { titulo: 'X' })).status).toBe(404);
    expect((await ajeno.get(`/gestion/cursos/${curso.id}`)).status).toBe(404);
    expect(
      (
        await ajeno.post('/recursos/subidas', {
          curso_id: curso.id,
          tipo: 'pdf',
          nombre: 'a.pdf',
          mime: 'application/pdf',
          bytes: 10,
        })
      ).status,
    ).toBe(404);
    // El admin de Arequipa no ve los cursos de Andina en su lista.
    const lista = await ajeno.get('/gestion/cursos');
    expect(lista.body.some((c: { id: string }) => c.id === curso.id)).toBe(false);
    // Crear en otra empresa: 404.
    expect(
      (
        await ajeno.post('/cursos', {
          empresa_id: e.andina,
          codigo: codigoAleatorio('X'),
          titulo: 'Curso ajeno',
          categoria_id: categoria,
        })
      ).status,
    ).toBe(404);

    // Catálogo general: lo edita solo el superadmin (decisión #21).
    const general = await crearCurso(e.usuarios.superadmin, { codigo: codigoAleatorio('G') });
    expect(
      (await como(e.usuarios.adminAndina).patch(`/cursos/${general.id}`, { titulo: 'Cambio' }))
        .status,
    ).toBe(403);
    expect(
      (await como(e.usuarios.adminAndina).post(`/cursos/${general.id}/modulos`, { titulo: 'X' }))
        .status,
    ).toBe(403);
    expect(
      (
        await como(e.usuarios.superadmin).patch(`/cursos/${general.id}`, {
          titulo: `Curso general editado ${e.sufijo}`,
        })
      ).status,
    ).toBe(200);
    expect((await bd.curso.findUniqueOrThrow({ where: { id: general.id } })).empresa_id).toBeNull();

    // Sin `curso.gestionar`: trabajador, supervisor y admin_aseguradora.
    for (const u of [e.usuarios.rosaLima, e.usuarios.supervisorLima, e.usuarios.adminFeSeguros]) {
      const r = await como(u).post('/cursos', {
        codigo: codigoAleatorio('Z'),
        titulo: 'Sin permiso',
        categoria_id: categoria,
      });
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
      expect((await como(u).get('/gestion/cursos')).status).toBe(403);
      expect((await como(u).patch(`/cursos/${curso.id}`, { titulo: 'Sin permiso' })).status).toBe(
        403,
      );
    }
  });

  it('el curso nuevo trae su banco con el título del curso (RN-BAN-01, P-81) y queda auditado', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina, {
      titulo: `Riesgo eléctrico ${e.sufijo}`,
    });
    const banco = await bd.bancoPreguntas.findUniqueOrThrow({ where: { curso_id: curso.id } });
    expect(banco).toMatchObject({ empresa_id: e.andina, nombre: `Riesgo eléctrico ${e.sufijo}` });
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { entidad_id: curso.id, accion: 'curso.crear' },
    });
    expect(auditoria?.usuario_id).toBe(e.usuarios.adminAndina);
  });

  // ── HU-S02 · Catálogo global (#91; P-139, #260) ─────────────────────────

  it('HU-S02 · CP-CUR-17 · RN-SEG-08: catalogo=general lista solo los cursos generales en todo estado, con empresas con matrículas, matriculados y % aprobado', async () => {
    const sa = como(e.usuarios.superadmin);
    const marca = await claveDeMarca(bd, e.feseguros);
    const borrador = await crearCurso(e.usuarios.superadmin, { codigo: codigoAleatorio('G') });
    const publicado = await cursoPublicado(e.usuarios.superadmin, 2);
    const propio = await crearCurso(e.usuarios.adminAndina, { codigo: codigoAleatorio('A') });
    await matricular(e.andina, publicado.id, 'aprobado', 100);
    await matricular(e.andina, publicado.id, 'en_curso', 50);
    await matricular(e.arequipa, publicado.id, 'en_curso', 10);
    await matricular(e.mineraSur, publicado.id, 'aprobado', 100);

    const r = await sa.get('/gestion/cursos?catalogo=general').set('X-Marca', marca);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const lista = r.body as {
      id: string;
      empresa_id: string | null;
      codigo: string;
      titulo: string;
      estado: string;
      version: number;
      empresas_con_matriculas: number;
      matriculados: number;
      finalizacion_pct: number | null;
    }[];
    expect(lista.every((c) => c.empresa_id === null)).toBe(true);
    expect(lista.some((c) => c.id === propio.id)).toBe(false);
    expect(lista.find((c) => c.id === borrador.id)).toMatchObject({
      estado: 'borrador',
      version: 1,
      empresas_con_matriculas: 0,
      matriculados: 0,
      finalizacion_pct: null,
    });
    // El curso general llega a todas (CP-CUR-15), pero se cuentan las dos empresas de la compañía
    // elegida; la tercera es de la otra aseguradora (T-173 #626).
    expect(lista.find((c) => c.id === publicado.id)).toMatchObject({
      codigo: publicado.codigo,
      estado: 'publicado',
      version: 1,
      empresas_con_matriculas: 2,
      matriculados: 3,
      finalizacion_pct: 33,
    });
    // Con estado y búsqueda, igual que la lista del editor.
    const soloBorradores = await sa
      .get('/gestion/cursos?catalogo=general&estado=borrador')
      .set('X-Marca', marca);
    expect(soloBorradores.body.some((c: { id: string }) => c.id === publicado.id)).toBe(false);
    expect(soloBorradores.body.some((c: { id: string }) => c.id === borrador.id)).toBe(true);
    const busqueda = await sa
      .get(`/gestion/cursos?catalogo=general&q=${borrador.codigo}`)
      .set('X-Marca', marca);
    expect(busqueda.body.map((c: { id: string }) => c.id)).toEqual([borrador.id]);

    // Solo el superadmin: el admin_empresa (tiene curso.gestionar) recibe 403; los demás también.
    for (const u of [e.usuarios.adminAndina, e.usuarios.adminFeSeguros, e.usuarios.rosaLima]) {
      const prohibido = await como(u).get('/gestion/cursos?catalogo=general');
      expect(prohibido.status).toBe(403);
      expect(prohibido.body.error.codigo).toBe('SIN_PERMISO');
    }
    expect((await sa.get('/gestion/cursos?catalogo=propio').set('X-Marca', marca)).status).toBe(
      422,
    );

    // La lista del admin de Andina no cambia: cuenta solo las matrículas de su empresa.
    const deAndina = await como(e.usuarios.adminAndina).get('/gestion/cursos');
    expect(deAndina.body.find((c: { id: string }) => c.id === publicado.id)).toMatchObject({
      editable: false,
      matriculados: 2,
      finalizacion_pct: 50,
      empresas_con_matriculas: 1,
    });
    expect(deAndina.body.some((c: { id: string }) => c.id === borrador.id)).toBe(false);
  });

  it('HU-S02 · CP-CUR-15: un curso general publicado llega a los trabajadores de todas las empresas; el admin lo ve solo de lectura y su banco responde 403', async () => {
    const general = await cursoPublicado(e.usuarios.superadmin, 1);
    for (const trabajador of [e.usuarios.rosaLima, e.usuarios.joseArequipa]) {
      const catalogo = await como(trabajador).get('/cursos');
      expect(catalogo.status).toBe(200);
      expect(catalogo.body.datos.some((c: { id: string }) => c.id === general.id)).toBe(true);
    }
    const admin = como(e.usuarios.adminAndina);
    const detalle = await admin.get(`/gestion/cursos/${general.id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.body.editable).toBe(false);
    const pregunta = await admin.post(`/bancos/${general.banco_id}/preguntas`, {
      tipo: 'verdadero_falso',
      dificultad: 'facil',
      enunciado: '¿El casco se usa en toda la obra?',
      retroalimentacion: null,
      alternativas: [
        { texto: 'Verdadero', es_correcta: true },
        { texto: 'Falso', es_correcta: false },
      ],
    });
    expect(pregunta.status).toBe(403);
    expect(pregunta.body.error.codigo).toBe('SIN_PERMISO');
  });

  it('HU-S02 · CP-CUR-16 · RN-CUR-04: el curso base de la aseguradora no se archiva ni se elimina (409) y sigue publicado', async () => {
    const sa = como(e.usuarios.superadmin);
    const base = await cursoPublicado(e.usuarios.superadmin, 1);
    const antes = await bd.aseguradora.findUniqueOrThrow({ where: { id: e.feseguros } });
    await bd.aseguradora.update({ where: { id: e.feseguros }, data: { curso_base_id: base.id } });
    try {
      const mensaje = 'Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.';
      const archivar = await sa.post(`/cursos/${base.id}/archivar`);
      expect(archivar.status).toBe(409);
      expect(archivar.body.error).toMatchObject({ codigo: 'CONFLICTO', mensaje });
      const eliminar = await sa.delete(`/cursos/${base.id}`);
      expect(eliminar.status).toBe(409);
      expect(eliminar.body.error).toMatchObject({ codigo: 'CONFLICTO', mensaje });
      const curso = await bd.curso.findUniqueOrThrow({ where: { id: base.id } });
      expect(curso).toMatchObject({ estado: 'publicado', eliminado_en: null });
      // Un curso general que no es base sí se archiva.
      const otro = await cursoPublicado(e.usuarios.superadmin, 1);
      expect((await sa.post(`/cursos/${otro.id}/archivar`)).status).toBe(200);
    } finally {
      await bd.aseguradora.update({
        where: { id: e.feseguros },
        data: { curso_base_id: antes.curso_base_id },
      });
    }
  });

  it('reordena módulos y lecciones sin chocar con el orden único', async () => {
    const curso = await crearCurso(e.usuarios.adminAndina);
    const a = await agregarModulo(e.usuarios.adminAndina, curso.id, 'Módulo A');
    const b = await agregarModulo(e.usuarios.adminAndina, curso.id, 'Módulo B');
    const r = await como(e.usuarios.adminAndina).patch(`/modulos/${b}`, { orden: 1 });
    expect(r.status).toBe(200);
    const modulos = await bd.modulo.findMany({
      where: { curso_id: curso.id },
      orderBy: { orden: 'asc' },
    });
    expect(modulos.map((m) => m.id)).toEqual([b, a]);
    expect((await como(e.usuarios.adminAndina).delete(`/modulos/${b}`)).status).toBe(200);
    expect((await bd.modulo.findUniqueOrThrow({ where: { id: a } })).orden).toBe(1);
  });
});
