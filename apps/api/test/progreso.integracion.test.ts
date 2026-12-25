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

// HU-T05 (#65) contra PostgreSQL real, con la RLS de #52 y la API conectada como novit_api (#142).
// RN-PRO-02, RN-PRO-03, RN-PRO-06, RN-PRO-08, RN-CUR-10, RN-SEG-08 y las transiciones de la matrícula
// (08). Casos CP-PRO-01, 08, 09, 10, 13 y CP-CUR-09 (materiales); los propuestos CP-PRO-18, 19 y 20
// (#163, pendientes de aprobación de NOVIT) se prueban sin su etiqueta.

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface Progreso {
  leccion_id: string;
  estado: string;
  posicion_seg: number;
  pct_visto: number;
  completada_en: string | null;
  enlace_abierto: boolean;
  matricula: { id: string; estado: string; avance_pct: number };
}

describe('HU-T05 · Reproductor de lecciones (#65)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let norma: string;
  let juan: string;
  /** Admin de Andina sin el rol trabajador. */
  let adminSolo: string;
  let supervisorSolo: string;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Seguridad');
    const rolDe = async (clave: string) =>
      (await bd.rol.findUniqueOrThrow({ where: { clave } })).id;
    const usuario = async (
      nombres: string,
      paterno: string,
      roles: { clave: string; sede?: string }[] = [{ clave: 'trabajador' }],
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
    norma = await usuario('Norma', 'Quispe');
    juan = await usuario('Juan', 'Pérez');
    adminSolo = await usuario('Carmen', 'Salas', [{ clave: 'admin_empresa' }]);
    supervisorSolo = await usuario('Luis', 'Rojas', [{ clave: 'supervisor', sede: e.sedes.lima }]);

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

  const como = (usuarioId: string) => {
    const s = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => s(request(servidor).get(`/v1${ruta}`)),
      put: (ruta: string, cuerpo?: object) => s(request(servidor).put(`/v1${ruta}`)).send(cuerpo),
      post: (ruta: string, cuerpo?: object) => s(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      delete: (ruta: string) => s(request(servidor).delete(`/v1${ruta}`)),
    };
  };

  /** Recurso del curso guardado directamente en la base (lo sube HU-A03). */
  const recurso = (tipo: 'video' | 'pdf' | 'scorm' | 'otro', mime: string, nombre: string) =>
    bd.recurso.create({
      data: {
        empresa_id: null,
        tipo,
        s3_key: `cursos/prueba/${randomUUID()}/${nombre}`,
        nombre,
        mime,
        bytes: 1024,
        duracion_seg: tipo === 'video' ? 600 : null,
      },
    });

  /** Cambia el tipo de una lección del curso y le pone su contenido. */
  async function hacer(
    leccion: string,
    tipo: 'video' | 'pdf' | 'presentacion' | 'texto' | 'enlace' | 'scorm',
    extra: { recurso_id?: string; url?: string; contenido_texto?: string } = {},
  ): Promise<void> {
    await bd.leccion.update({
      where: { id: leccion },
      data: {
        tipo,
        recurso_id: extra.recurso_id ?? null,
        url: extra.url ?? null,
        contenido_texto: extra.contenido_texto ?? (tipo === 'texto' ? '<p>Texto.</p>' : null),
      },
    });
  }

  const curso = (titulo: string, lecciones = 10, empresa: string | null = null) =>
    crearCurso(bd, {
      categoria,
      titulo: `${titulo} ${e.sufijo} ${randomUUID().slice(0, 4)}`,
      empresa,
      modulos: [lecciones],
    });

  const matricular = (
    usuario: string,
    c: CursoCreado,
    estado: 'no_iniciado' | 'en_curso' = 'no_iniciado',
  ) => crearMatricula(bd, { empresa: e.andina, usuario, curso: c.id, estado });

  const leccion = (c: CursoCreado, i: number): string => {
    const id = c.lecciones[i];
    if (id === undefined) throw new Error(`El curso no tiene la lección ${i + 1}.`);
    return id;
  };

  const guardar = (usuario: string, matricula: string, leccionId: string, cuerpo: object) =>
    como(usuario).put(`/matriculas/${matricula}/lecciones/${leccionId}/progreso`, cuerpo);

  describe('RN-SEG-08 · solo quien está matriculado (CP-PRO-20, propuesto)', () => {
    it('Juan sin matrícula recibe 404 al abrir y al guardar en la matrícula de Norma; Norma recibe la URL firmada de 15 minutos', async () => {
      const c = await curso('SST');
      const video = await recurso('video', 'video/mp4', 'induccion.mp4');
      await hacer(leccion(c, 0), 'video', { recurso_id: video.id });
      const mNorma = await matricular(norma, c, 'en_curso');

      const abrirJuan = await como(juan).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(abrirJuan.status).toBe(404);
      expect(abrirJuan.body.error.codigo).toBe('NO_ENCONTRADO');
      const guardarJuan = await guardar(juan, mNorma, leccion(c, 0), {
        posicion_seg: 590,
        pct_visto: 99,
      });
      expect(guardarJuan.status).toBe(404);
      expect(await bd.progresoLeccion.count({ where: { matricula_id: mNorma } })).toBe(0);
      expect((await bd.matricula.findUniqueOrThrow({ where: { id: mNorma } })).estado).toBe(
        'en_curso',
      );

      const antes = Date.now();
      const r = await como(norma).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(r.status).toBe(200);
      expect(r.body.matricula_id).toBe(mNorma);
      expect(r.body.leccion).toMatchObject({ id: leccion(c, 0), tipo: 'video' });
      expect(r.body.video.url).toMatch(/\/v1\/archivos-locales\?clave=.*&expira=\d+&firma=/);
      const expira = Number(new URL(r.body.video.url as string).searchParams.get('expira'));
      expect(expira * 1000 - antes).toBeGreaterThan(14 * 60_000);
      expect(expira * 1000 - antes).toBeLessThanOrEqual(15 * 60_000 + 2000);
      expect(r.body.video.hls).toBeNull();
      expect(r.body.progreso).toEqual({
        estado: 'pendiente',
        posicion_seg: 0,
        pct_visto: 0,
        completada_en: null,
        enlace_abierto: false,
      });
      expect(r.body.anterior_id).toBeNull();
      expect(r.body.siguiente_id).toBe(leccion(c, 1));
    });

    it('una lección inexistente, de otra empresa o con la matrícula cerrada responde 404', async () => {
      const propio = await curso('Propio de Arequipa', 2, e.arequipa);
      expect((await como(norma).get(`/lecciones/${leccion(propio, 0)}/reproducir`)).status).toBe(
        404,
      );
      expect((await como(norma).get(`/lecciones/${randomUUID()}/reproducir`)).status).toBe(404);
      expect((await como(norma).get('/lecciones/no-es-un-id/reproducir')).status).toBe(404);

      const c = await curso('Cerrado', 2);
      const m = await crearMatricula(bd, {
        empresa: e.andina,
        usuario: norma,
        curso: c.id,
        estado: 'cerrado',
      });
      expect((await como(norma).get(`/lecciones/${leccion(c, 0)}/reproducir`)).status).toBe(404);
      expect((await guardar(norma, m, leccion(c, 0), { al_final: true })).status).toBe(404);
    });

    it('el admin y el supervisor sin matrícula miran la lección sin guardar avance; el admin de otra empresa no la ve', async () => {
      const c = await curso('Vista previa', 2, e.andina);
      const admin = await como(adminSolo).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(admin.status).toBe(200);
      expect(admin.body.matricula_id).toBeNull();
      expect(admin.body.progreso).toBeNull();
      const sup = await como(supervisorSolo).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(sup.status).toBe(200);
      const otra = await como(e.usuarios.adminArequipa).get(
        `/lecciones/${leccion(c, 0)}/reproducir`,
      );
      expect(otra.status).toBe(404);
      // Guardar progreso es solo del trabajador (07 §6).
      const m = await matricular(norma, c);
      expect((await guardar(adminSolo, m, leccion(c, 0), { al_final: true })).status).toBe(403);
    });
  });

  describe('RN-PRO-02 y RN-PRO-03 · completado por tipo y avance', () => {
    it('CP-PRO-01: el video se completa al 90 % y avance_pct = 10; la matrícula pasa a en_curso', async () => {
      const c = await curso('Video');
      const video = await recurso('video', 'video/mp4', 'arnes.mp4');
      await hacer(leccion(c, 0), 'video', { recurso_id: video.id });
      const m = await matricular(norma, c);

      // Al abrir la primera lección: no_iniciado → en_curso (08).
      const abrir = await guardar(norma, m, leccion(c, 0), {});
      expect(abrir.status).toBe(200);
      expect(abrir.body.estado).toBe('en_curso');
      expect(abrir.body.matricula).toEqual({ id: m, estado: 'en_curso', avance_pct: 0 });
      const enCurso = await bd.matricula.findUniqueOrThrow({ where: { id: m } });
      expect(enCurso.iniciado_en).not.toBeNull();

      const casi = await guardar(norma, m, leccion(c, 0), { posicion_seg: 534, pct_visto: 89 });
      expect((casi.body as Progreso).estado).toBe('en_curso');
      const listo = await guardar(norma, m, leccion(c, 0), { posicion_seg: 540, pct_visto: 90 });
      expect(listo.status).toBe(200);
      expect(listo.body).toMatchObject({
        estado: 'completada',
        posicion_seg: 540,
        pct_visto: 90,
        matricula: { estado: 'en_curso', avance_pct: 10 },
      });
      const fila = await bd.matricula.findUniqueOrThrow({ where: { id: m } });
      expect(Number(fila.avance_pct)).toBe(10);
      // El temario del detalle marca la lección (decisión #18).
      const detalle = await como(norma).get(`/cursos/${c.id}`);
      expect(detalle.body.modulos[0].lecciones[0].mi_progreso).toBe('completada');
    });

    it('CP-PRO-19 (propuesto): PDF y texto se completan solo al llegar al final', async () => {
      const c = await curso('PDF');
      const pdf = await recurso('pdf', 'application/pdf', 'reglamento.pdf');
      await hacer(leccion(c, 0), 'pdf', { recurso_id: pdf.id });
      await hacer(leccion(c, 1), 'texto');
      const m = await matricular(norma, c);

      const pagina11 = await guardar(norma, m, leccion(c, 0), { al_final: false });
      expect(pagina11.body.estado).toBe('en_curso');
      const pagina12 = await guardar(norma, m, leccion(c, 0), { al_final: true });
      expect(pagina12.body).toMatchObject({ estado: 'completada', matricula: { avance_pct: 10 } });
      const texto = await guardar(norma, m, leccion(c, 1), { al_final: true });
      expect(texto.body).toMatchObject({ estado: 'completada', matricula: { avance_pct: 20 } });
      // «Marcar como completada» no es para estos tipos (decisión #18).
      const marcar = await guardar(norma, m, leccion(c, 1), { marcar_completada: true });
      expect(marcar.status).toBe(409);

      const r = await como(norma).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(r.body.archivo).toMatchObject({
        nombre: 'reglamento.pdf',
        mime: 'application/pdf',
        visible_en_linea: true,
      });
      const t = await como(norma).get(`/lecciones/${leccion(c, 1)}/reproducir`);
      expect(t.body.leccion.contenido_texto).toBe('<p>Texto.</p>');
    });

    it('CP-PRO-09: presentación al final, enlace solo después de abrirlo', async () => {
      const c = await curso('Presentación y enlace');
      const ppt = await recurso('pdf', 'application/pdf', 'charla.pdf');
      await hacer(leccion(c, 0), 'presentacion', { recurso_id: ppt.id });
      await hacer(leccion(c, 1), 'enlace', { url: 'https://www.gob.pe/sunafil' });
      const m = await matricular(norma, c);

      expect((await guardar(norma, m, leccion(c, 0), {})).body.estado).toBe('en_curso');
      expect((await guardar(norma, m, leccion(c, 0), { al_final: true })).body.estado).toBe(
        'completada',
      );

      const antes = await guardar(norma, m, leccion(c, 1), { marcar_completada: true });
      expect(antes.status).toBe(409);
      expect(antes.body.error).toEqual(
        expect.objectContaining({
          codigo: 'CONFLICTO',
          mensaje: 'Abre el enlace antes de marcar la lección como completada.',
        }),
      );
      const abierto = await guardar(norma, m, leccion(c, 1), { enlace_abierto: true });
      expect(abierto.body).toMatchObject({ estado: 'en_curso', enlace_abierto: true });
      const reproducir = await como(norma).get(`/lecciones/${leccion(c, 1)}/reproducir`);
      expect(reproducir.body.leccion.url).toBe('https://www.gob.pe/sunafil');
      expect(reproducir.body.progreso.enlace_abierto).toBe(true);
      const hecho = await guardar(norma, m, leccion(c, 1), { marcar_completada: true });
      expect(hecho.body).toMatchObject({ estado: 'completada', matricula: { avance_pct: 20 } });
      // completada_en registra cuándo lo abrió (03 §4.4).
      expect(hecho.body.completada_en).toBe(abierto.body.completada_en);
    });

    it('con todas las lecciones completas la matrícula pasa a completado (08)', async () => {
      const c = await curso('Corto', 2);
      const m = await matricular(norma, c);
      await guardar(norma, m, leccion(c, 0), { al_final: true });
      const fin = await guardar(norma, m, leccion(c, 1), { al_final: true });
      expect(fin.body.matricula).toEqual({ id: m, estado: 'completado', avance_pct: 100 });
      const fila = await bd.matricula.findUniqueOrThrow({ where: { id: m } });
      expect(fila.estado).toBe('completado');
      expect(fila.completado_en).not.toBeNull();
      // Repasar después no cambia el estado.
      const otra = await guardar(norma, m, leccion(c, 0), { al_final: true });
      expect(otra.body.matricula.estado).toBe('completado');
    });
  });

  describe('RN-PRO-06 · gana el valor mayor (CP-PRO-18, propuesto)', () => {
    it('un guardado tardío o repetido no baja el avance y se reanuda en el mayor', async () => {
      const c = await curso('Reanudar');
      const video = await recurso('video', 'video/mp4', 'loto.mp4');
      await hacer(leccion(c, 0), 'video', { recurso_id: video.id });
      const m = await matricular(norma, c, 'en_curso');

      await guardar(norma, m, leccion(c, 0), { posicion_seg: 300, pct_visto: 50 });
      await guardar(norma, m, leccion(c, 0), { posicion_seg: 360, pct_visto: 60 });
      const tardio = await guardar(norma, m, leccion(c, 0), { posicion_seg: 120, pct_visto: 20 });
      expect(tardio.body).toMatchObject({ posicion_seg: 360, pct_visto: 60 });
      const antes = await bd.progresoLeccion.findFirstOrThrow({ where: { matricula_id: m } });
      const repetido = await guardar(norma, m, leccion(c, 0), { posicion_seg: 360, pct_visto: 60 });
      expect(repetido.status).toBe(200);
      const despues = await bd.progresoLeccion.findFirstOrThrow({ where: { matricula_id: m } });
      expect(despues.actualizado_en).toEqual(antes.actualizado_en);
      // Al volver la conexión llega 420; retroceder a 60 no baja nada.
      await guardar(norma, m, leccion(c, 0), { posicion_seg: 420, pct_visto: 70 });
      await guardar(norma, m, leccion(c, 0), { posicion_seg: 60, pct_visto: 10 });
      const r = await como(norma).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(r.body.progreso).toMatchObject({ posicion_seg: 420, pct_visto: 70 });
    });

    it('dos guardados a la vez no se pisan', async () => {
      const c = await curso('Concurrencia', 2);
      const m = await matricular(norma, c);
      const respuestas = await Promise.all([
        guardar(norma, m, leccion(c, 0), { al_final: true }),
        guardar(norma, m, leccion(c, 1), { al_final: true }),
      ]);
      expect(respuestas.map((r) => r.status)).toEqual([200, 200]);
      const fila = await bd.matricula.findUniqueOrThrow({ where: { id: m } });
      expect(fila.estado).toBe('completado');
      expect(Number(fila.avance_pct)).toBe(100);
    });

    it('valida los datos (422)', async () => {
      const c = await curso('Validación', 1);
      const m = await matricular(norma, c);
      const r = await guardar(norma, m, leccion(c, 0), { pct_visto: 120, posicion_seg: -1 });
      expect(r.status).toBe(422);
      expect(r.body.error.codigo).toBe('VALIDACION');
    });
  });

  describe('RN-CUR-10 · SCORM (CP-PRO-10)', () => {
    it('guarda el estado para retomarlo, se completa según cmi.completion_status y el puntaje no cambia la nota', async () => {
      const c = await curso('SCORM');
      const zip = await recurso('scorm', 'application/zip', 'paquete.zip');
      const paquete = await bd.paqueteScorm.create({
        data: {
          recurso_id: zip.id,
          version_scorm: 'v1_2',
          punto_entrada: 'index.html',
          estado: 'listo',
        },
      });
      await hacer(leccion(c, 0), 'scorm', { recurso_id: zip.id });
      const m = await matricular(norma, c, 'en_curso');

      const mitad = await guardar(norma, m, leccion(c, 0), {
        scorm: {
          lesson_location: 'pagina-5',
          suspend_data: 'p=5',
          completion_status: 'incomplete',
          total_time: 'PT2M',
        },
      });
      expect(mitad.body.estado).toBe('en_curso');
      const otraVez = await como(norma).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(otraVez.body.scorm).toEqual({
        version: '1.2',
        url: expect.stringMatching(
          new RegExp(`^/v1/scorm-contenido/${paquete.id}/\\d+/[^/]+/index\\.html$`),
        ),
        estado: {
          lesson_location: 'pagina-5',
          suspend_data: 'p=5',
          completion_status: 'incomplete',
          success_status: null,
          score_raw: null,
          total_time: 'PT2M',
        },
      });
      // La URL firmada abre el contenido en el mismo origen (HU-A03).
      const contenido = await request(servidor).get(otraVez.body.scorm.url as string);
      expect(contenido.status).toBe(404); // el paquete de prueba no tiene archivos guardados

      const fin = await guardar(norma, m, leccion(c, 0), {
        scorm: {
          completion_status: 'passed',
          success_status: 'passed',
          score_raw: 100,
          total_time: 'PT1M',
        },
      });
      expect(fin.body).toMatchObject({ estado: 'completada', matricula: { avance_pct: 10 } });
      const ejecucion = await bd.scormEjecucion.findFirstOrThrow({ where: { matricula_id: m } });
      expect(ejecucion).toMatchObject({
        lesson_location: 'pagina-5',
        completion_status: 'passed',
        // Un guardado con menos tiempo no baja el total.
        total_time: 'PT2M',
      });
      expect(Number(ejecucion.score_raw)).toBe(100);
      // El puntaje interno no cuenta para la nota (RN-CUR-10, RN-EVA-08).
      const fila = await bd.matricula.findUniqueOrThrow({ where: { id: m } });
      expect(fila.nota_final).toBeNull();
      // Un guardado tardío «incomplete» no deshace la lección completada.
      const tarde = await guardar(norma, m, leccion(c, 0), {
        scorm: { completion_status: 'incomplete' },
      });
      expect(tarde.body.estado).toBe('completada');
    });
  });

  describe('RN-PRO-08 · notas personales (CP-PRO-08)', () => {
    it('1,000 caracteres se guardan, 1,001 responden 422; son privadas y el admin recibe 403', async () => {
      const c = await curso('Notas', 3, e.andina);
      await matricular(norma, c, 'en_curso');
      await matricular(juan, c, 'en_curso');
      const ruta = `/lecciones/${leccion(c, 0)}/notas`;

      const mil = await como(norma).post(ruta, { texto: 'n'.repeat(1000), segundo: 75 });
      expect(mil.status).toBe(201);
      expect(mil.body).toMatchObject({ segundo: 75, texto: 'n'.repeat(1000) });
      const general = await como(norma).post(ruta, { texto: 'Repasar el arnés.' });
      expect(general.status).toBe(201);
      expect(general.body.segundo).toBeNull();
      const largo = await como(norma).post(ruta, { texto: 'n'.repeat(1001) });
      expect(largo.status).toBe(422);
      expect(largo.body.error.fields).toEqual([
        expect.objectContaining({
          campo: 'texto',
          mensaje: 'La nota admite hasta 1,000 caracteres.',
        }),
      ]);

      const deJuan = await como(juan).get(ruta);
      expect(deJuan.status).toBe(200);
      expect(deJuan.body.datos).toEqual([]);
      const borrar = await como(juan).delete(`${ruta}/${mil.body.id as string}`);
      expect(borrar.status).toBe(404);
      expect(borrar.body.error.codigo).toBe('NO_ENCONTRADO');
      expect(await bd.notaPersonal.count({ where: { id: mil.body.id as string } })).toBe(1);
      expect((await como(adminSolo).get(ruta)).status).toBe(403);

      const deNorma = await como(norma).get(ruta);
      expect(deNorma.body.datos.map((n: { segundo: number | null }) => n.segundo)).toEqual([
        75,
        null,
      ]);
      const propia = await como(norma).delete(`${ruta}/${general.body.id as string}`);
      expect(propia.status).toBe(204);
      expect((await como(norma).get(ruta)).body.datos).toHaveLength(1);
    });

    it('sin matrícula no hay notas (404)', async () => {
      const c = await curso('Sin matrícula', 1);
      expect((await como(juan).get(`/lecciones/${leccion(c, 0)}/notas`)).status).toBe(404);
      expect(
        (await como(juan).post(`/lecciones/${leccion(c, 0)}/notas`, { texto: 'Hola' })).status,
      ).toBe(404);
    });
  });

  describe('subtítulos y materiales', () => {
    it('CP-PRO-13: la primera ofrece español y quechua, la segunda solo español', async () => {
      const c = await curso('Subtítulos', 2);
      const v1 = await recurso('video', 'video/mp4', 'uno.mp4');
      const v2 = await recurso('video', 'video/mp4', 'dos.mp4');
      for (const [r, idioma] of [
        [v1, 'qu'],
        [v1, 'es'],
        [v2, 'es'],
      ] as const) {
        await bd.subtitulo.create({
          data: {
            recurso_id: r.id,
            idioma,
            vtt_key: `${r.s3_key}.${idioma}.vtt`,
            transcripcion: idioma === 'es' ? 'Bienvenidos.' : 'Allin hamusqaykichik.',
          },
        });
      }
      await hacer(leccion(c, 0), 'video', { recurso_id: v1.id });
      await hacer(leccion(c, 1), 'video', { recurso_id: v2.id });
      await matricular(norma, c);
      const uno = await como(norma).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(
        uno.body.video.subtitulos.map((s: { idioma: string; etiqueta: string }) => [
          s.idioma,
          s.etiqueta,
        ]),
      ).toEqual([
        ['es', 'Español'],
        ['qu', 'Quechua'],
      ]);
      const dos = await como(norma).get(`/lecciones/${leccion(c, 1)}/reproducir`);
      expect(dos.body.video.subtitulos.map((s: { idioma: string }) => s.idioma)).toEqual(['es']);
      // T-153 (#589): el texto llega con la lección; si falta el archivo, es nulo y no falla.
      for (const s of uno.body.video.subtitulos) expect(s).toHaveProperty('vtt');
    });

    it('CP-CUR-09: el PDF de apoyo aparece en Materiales y no cambia el avance', async () => {
      const c = await curso('Materiales', 2);
      const video = await recurso('video', 'video/mp4', 'arnes.mp4');
      const ficha = await recurso('pdf', 'application/pdf', 'ficha-arnes.pdf');
      await hacer(leccion(c, 0), 'video', { recurso_id: video.id });
      await bd.leccionMaterial.create({
        data: { leccion_id: leccion(c, 0), recurso_id: ficha.id, orden: 1, nombre: 'ficha-arnes' },
      });
      const m = await matricular(norma, c, 'en_curso');
      const r = await como(norma).get(`/lecciones/${leccion(c, 0)}/reproducir`);
      expect(r.body.materiales).toEqual([
        {
          id: expect.any(String),
          nombre: 'ficha-arnes',
          mime: 'application/pdf',
          bytes: 1024,
          url: expect.stringContaining('/v1/archivos-locales?clave='),
        },
      ]);
      expect(Number((await bd.matricula.findUniqueOrThrow({ where: { id: m } })).avance_pct)).toBe(
        0,
      );
    });
  });
});
