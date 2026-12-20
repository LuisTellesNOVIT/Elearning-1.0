import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { crearCategoria, crearCurso } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T09 · Comunidades (#87) contra PostgreSQL real, con la RLS de T-33 (#262) y la API conectada
// como novit_api (#142). Cubre RN-COM-01 a RN-COM-10, RN-LOG-03, RN-SEG-08 y los casos CP-COM-01 a
// CP-COM-21: aislamiento entre empresas y entre sedes, y permisos por rol (TR, SU, AE). Las fechas
// que importan (cierre de la encuesta, fecha del evento) se mueven en la base, no con el reloj UTC.

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';

interface Comunidad {
  id: string;
  nombre: string;
  tipo: string;
  estado: string;
  archivada_en: string | null;
  miembros: number;
  soy_miembro: boolean;
  modero: boolean;
  moderadores: string[];
  tipos_permitidos: string[];
}
interface Comentario {
  id: string;
  texto: string;
  estado: string;
  es_mejor_respuesta: boolean;
  respuestas: Comentario[];
}
interface Publicacion {
  id: string;
  tipo: string;
  autor: { id: string; nombre: string };
  curso: { id: string; titulo: string } | null;
  total_comentarios: number;
  texto: string;
  estado: string;
  resuelta: boolean;
  imagen_url: string | null;
  comentarios: Comentario[];
  encuesta: { opciones: { votos: number }[]; mi_voto: number | null; cierra_en: string } | null;
  evento: { inscritos: number; asistire: boolean; cupos: number | null } | null;
  anuncio: { lecturas: number; miembros: number; porcentaje_lectura: number | null } | null;
}
interface Feed {
  comunidad: Comunidad;
  datos: Publicacion[];
  total: number;
  conteos: Record<string, number>;
}

const JPG = (bytes: number) => {
  const b = Buffer.alloc(bytes);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};
const PNG = (bytes: number) => {
  const b = Buffer.alloc(bytes);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return b;
};
const GIF = Buffer.from('GIF89a\x00\x00\x00\x00', 'latin1');
const MB = 1024 * 1024;

describe('HU-T09 · Comunidades (#87)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  /** Trabajadores de Planta Lima (Andina). */
  let norma: string;
  let juan: string;
  let carla: string;
  let luis: string;
  /** Trabaja en Planta Lima y supervisa Planta Callao (P-158, CP-COM-21). */
  let sofia: string;

  const nuevoUsuario = async (
    nombres: string,
    paterno: string,
    sede: string,
    roles: { clave: string; sede?: string }[] = [{ clave: 'trabajador' }],
    empresa = e.andina,
  ) => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        sede_id: sede,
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
      const rol = await bd.rol.findUniqueOrThrow({ where: { clave: r.clave } });
      await bd.usuarioRol.create({
        data: { usuario_id: u.id, rol_id: rol.id, sede_id: r.sede ?? null },
      });
    }
    return u.id;
  };

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Comunidades');
    norma = await nuevoUsuario('Norma', 'Quispe', e.sedes.lima);
    juan = await nuevoUsuario('Juan', 'Pérez', e.sedes.lima);
    carla = await nuevoUsuario('Carla', 'Huamán', e.sedes.lima);
    luis = await nuevoUsuario('Luis', 'Rojas', e.sedes.lima);
    sofia = await nuevoUsuario('Sofía', 'Vargas', e.sedes.lima, [
      { clave: 'supervisor', sede: e.sedes.callao },
      { clave: 'trabajador' },
    ]);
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
      post: (ruta: string, cuerpo?: object) => s(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo?: object) =>
        s(request(servidor).patch(`/v1${ruta}`)).send(cuerpo),
      del: (ruta: string) => s(request(servidor).delete(`/v1${ruta}`)),
      subir: (ruta: string, contenido: Buffer, nombre: string) =>
        s(request(servidor).post(`/v1${ruta}`)).attach('archivo', contenido, nombre),
    };
  };
  const admin = () => como(e.usuarios.adminAndina);

  const crearComunidad = async (cuerpo: Record<string, unknown>) => {
    const r = await admin().post('/comunidades', {
      nombre: `Comunidad ${Math.random().toString(36).slice(2, 8)}`,
      ...cuerpo,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as Comunidad;
  };
  /** Comunidad cerrada de tema con los miembros dados. */
  const cerrada = async (miembros: string[]) => {
    const c = await crearComunidad({ tipo: 'tema', abierta: false });
    for (const m of miembros) {
      const r = await admin().post(`/comunidades/${c.id}/miembros`, { usuario_id: m });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    return c;
  };
  const publicar = async (usuario: string, comunidad: string, cuerpo: Record<string, unknown>) => {
    const r = await como(usuario).post(`/comunidades/${comunidad}/publicaciones`, cuerpo);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as Publicacion;
  };
  const comentar = async (usuario: string, publicacion: string, texto: string, padre?: string) => {
    const r = await como(usuario).post(`/publicaciones/${publicacion}/comentarios`, {
      texto,
      ...(padre ? { padre_id: padre } : {}),
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as Publicacion;
  };
  const feed = async (usuario: string, comunidad: string, consulta = '') => {
    const r = await como(usuario).get(`/comunidades/${comunidad}/publicaciones${consulta}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as Feed;
  };
  const reportar = (usuario: string, cuerpo: Record<string, unknown>) =>
    como(usuario).post('/reportes-contenido', { motivo: 'spam', ...cuerpo });
  const miembrosDe = async (comunidad: string) =>
    (
      await bd.miembroComunidad.findMany({
        where: { comunidad_id: comunidad },
        select: { usuario_id: true },
      })
    ).map((m) => m.usuario_id);

  describe('Administración y membresía (RN-COM-09)', () => {
    it('CP-COM-09: el admin crea, nombra moderador y archiva; el trabajador recibe 403', async () => {
      const c = await cerrada([norma, juan]);
      expect(c.estado).toBe('activa');
      const trabajador = await como(juan).post('/comunidades', { nombre: 'Mía', tipo: 'tema' });
      expect(trabajador.status).toBe(403);
      const sup = await como(e.usuarios.supervisorLima).post('/comunidades', {
        nombre: 'Del supervisor',
        tipo: 'tema',
      });
      expect(sup.status).toBe(403);
      const mod = await admin().post(`/comunidades/${c.id}/moderadores`, { usuario_id: norma });
      expect(mod.status, JSON.stringify(mod.body)).toBe(201);
      await publicar(norma, c.id, { tipo: 'anuncio', texto: 'Mañana hay simulacro.' });
      const archivada = await admin().del(`/comunidades/${c.id}`);
      expect(archivada.status).toBe(200);
      expect((archivada.body as Comunidad).estado).toBe('archivada');
      expect((archivada.body as Comunidad).archivada_en).not.toBeNull();
      // 08: archivar lo archivado no es una transición.
      const otraVez = await admin().del(`/comunidades/${c.id}`);
      expect(otraVez.status).toBe(409);
      expect(otraVez.body.error.codigo).toBe('TRANSICION_INVALIDA');
    });

    it('RN-COM-09: tipo sede sin sede_id y tipo curso sin curso_id responden 422', async () => {
      expect((await admin().post('/comunidades', { nombre: 'X', tipo: 'sede' })).status).toBe(422);
      expect((await admin().post('/comunidades', { nombre: 'X', tipo: 'curso' })).status).toBe(422);
      const otraSede = await admin().post('/comunidades', {
        nombre: 'X',
        tipo: 'sede',
        sede_id: e.sedes.cayma,
      });
      expect(otraSede.status).toBe(422);
    });

    it('CP-COM-10: abierta, de sede y de curso se arman solas; la cerrada, el admin', async () => {
      const abierta = await crearComunidad({ tipo: 'tema', abierta: true });
      const lima = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.lima });
      const curso = await crearCurso(bd, {
        categoria,
        titulo: `Trabajos en altura ${Math.random().toString(36).slice(2, 6)}`,
        empresa: e.andina,
      });
      const alt = await crearComunidad({ tipo: 'curso', curso_id: curso.id });
      const cerradaTema = await crearComunidad({ tipo: 'tema', abierta: false });

      const activos = await bd.usuario.findMany({
        where: {
          empresa_id: e.andina,
          estado: { in: ['activo', 'bloqueado'] },
          eliminado_en: null,
          roles: { none: { rol: { clave: 'admin_empresa' } } },
        },
        select: { id: true },
      });
      expect(new Set(await miembrosDe(abierta.id))).toEqual(new Set(activos.map((a) => a.id)));
      expect(await miembrosDe(lima.id)).toContain(carla);
      expect(await miembrosDe(lima.id)).not.toContain(e.usuarios.elenaCallao);
      // El admin no es miembro (P-132).
      expect(await miembrosDe(abierta.id)).not.toContain(e.usuarios.adminAndina);

      // Carla pasa de Planta Lima a Planta Callao.
      const movida = await nuevoUsuario('Inés', 'Lazo', e.sedes.lima);
      await admin().post(`/comunidades/${abierta.id}/moderadores`, { usuario_id: movida });
      expect(await miembrosDe(lima.id)).not.toContain(movida);
      await bd.miembroComunidad.deleteMany({ where: { comunidad_id: lima.id } });
      const editar = await admin().patch(`/usuarios/${movida}`, { sede_id: e.sedes.callao });
      expect(editar.status, JSON.stringify(editar.body)).toBe(200);
      expect(await miembrosDe(lima.id)).not.toContain(movida);
      expect(await miembrosDe(lima.id)).toContain(norma);

      // Juan se matricula en ALT.
      expect(await miembrosDe(alt.id)).not.toContain(juan);
      const m = await admin().post('/matriculas', { curso_id: curso.id, usuario_ids: [juan] });
      expect(m.status, JSON.stringify(m.body)).toBe(201);
      expect(await miembrosDe(alt.id)).toEqual([juan]);

      // La cerrada solo tiene a quien agregó el admin; en las demás no se eligen miembros.
      const agregar = await admin().post(`/comunidades/${cerradaTema.id}/miembros`, {
        usuario_id: luis,
      });
      expect(agregar.status).toBe(201);
      expect(await miembrosDe(cerradaTema.id)).toEqual([luis]);
      const enSede = await admin().post(`/comunidades/${lima.id}/miembros`, { usuario_id: luis });
      expect(enSede.status).toBe(409);
      expect(enSede.body.error.codigo).toBe('CONFLICTO');
    });

    it('CP-COM-14: archivar y reactivar; archivada desaparece y queda solo de lectura', async () => {
      const lima = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.lima });
      const p = await publicar(norma, lima.id, {
        tipo: 'pregunta',
        texto: '¿Dónde dejo el arnés?',
      });
      const puntosAntes = await bd.registroPuntos.count({
        where: { usuario_id: norma, motivo: 'comunidad' },
      });
      const sup = await como(e.usuarios.supervisorLima).del(`/comunidades/${lima.id}`);
      expect(sup.status).toBe(403);
      expect(sup.body.error.codigo).toBe('SIN_PERMISO');
      expect((await admin().del(`/comunidades/${lima.id}`)).status).toBe(200);

      for (const u of [norma, e.usuarios.supervisorLima]) {
        const lista = (await como(u).get('/comunidades')).body as { datos: Comunidad[] };
        expect(lista.datos.map((c) => c.id)).not.toContain(lima.id);
      }
      const archivadas = (await admin().get('/comunidades?estado=archivada')).body as {
        datos: Comunidad[];
      };
      expect(archivadas.datos.map((c) => c.id)).toContain(lima.id);
      expect((await feed(e.usuarios.adminAndina, lima.id)).total).toBe(1);

      const archivada = 'Esta comunidad está archivada.';
      const intentos = [
        await como(norma).post(`/comunidades/${lima.id}/publicaciones`, {
          tipo: 'pregunta',
          texto: 'Otra',
        }),
        await como(juan).post(`/publicaciones/${p.id}/comentarios`, { texto: 'Hola' }),
        await reportar(juan, { publicacion_id: p.id }),
        await admin().post(`/comunidades/${lima.id}/publicaciones`, {
          tipo: 'anuncio',
          texto: 'x',
        }),
      ];
      for (const r of intentos) {
        expect(r.status, JSON.stringify(r.body)).toBe(409);
        expect(r.body.error).toMatchObject({ codigo: 'CONFLICTO', mensaje: archivada });
      }
      // El trabajador nuevo no entra mientras está archivada.
      const nuevo = await nuevoUsuario('Tito', 'Lara', e.sedes.lima);
      await admin().patch(`/usuarios/${nuevo}`, { nombres: 'Tito' });
      expect(await miembrosDe(lima.id)).not.toContain(nuevo);
      expect(
        await bd.registroPuntos.count({ where: { usuario_id: norma, motivo: 'comunidad' } }),
      ).toBe(puntosAntes);

      const reactivada = await admin().patch(`/comunidades/${lima.id}`, { estado: 'activa' });
      expect(reactivada.status, JSON.stringify(reactivada.body)).toBe(200);
      expect((reactivada.body as Comunidad).estado).toBe('activa');
      expect(await miembrosDe(lima.id)).toContain(nuevo);
      const lista = (await como(norma).get('/comunidades')).body as { datos: Comunidad[] };
      expect(lista.datos.map((c) => c.id)).toContain(lima.id);
      await publicar(norma, lima.id, { tipo: 'pregunta', texto: 'Ya volvió.' });
      const otraVez = await admin().patch(`/comunidades/${lima.id}`, { estado: 'activa' });
      expect(otraVez.status).toBe(409);
      expect(otraVez.body.error.codigo).toBe('TRANSICION_INVALIDA');
    });
  });

  describe('Publicaciones (RN-COM-01 a RN-COM-06)', () => {
    it('CP-COM-01: el trabajador no publica anuncios ni eventos; la API responde 403', async () => {
      const c = await cerrada([juan]);
      const vista = (await como(juan).get('/comunidades')).body as { datos: Comunidad[] };
      expect(vista.datos.find((x) => x.id === c.id)?.tipos_permitidos).toEqual([
        'pregunta',
        'encuesta',
        'practica',
      ]);
      for (const tipo of ['anuncio', 'evento']) {
        const r = await como(juan).post(`/comunidades/${c.id}/publicaciones`, {
          tipo,
          texto: 'Aviso',
          evento_fecha: new Date(Date.now() + 86_400_000).toISOString(),
        });
        expect(r.status).toBe(403);
        expect(r.body.error.codigo).toBe('SIN_PERMISO');
      }
    });

    it('CP-COM-05 y CP-COM-16: límites del texto y de la imagen de una práctica', async () => {
      const c = await cerrada([norma]);
      const ruta = `/comunidades/${c.id}/publicaciones`;
      for (const texto of ['', 'a'.repeat(2001)]) {
        const r = await como(norma).post(ruta, { tipo: 'practica', texto });
        expect(r.status).toBe(422);
        expect(r.body.error.codigo).toBe('VALIDACION');
      }
      const imagen = `/comunidades/${c.id}/imagenes`;
      const mensaje = 'La imagen debe ser JPG o PNG de hasta 5 MB.';
      for (const [contenido, nombre] of [
        [GIF, 'foto.jpg'],
        [JPG(Math.round(5.1 * MB)), 'grande.jpg'],
        [PNG(Math.round(5.1 * MB)), 'grande.png'],
      ] as const) {
        const r = await como(norma).subir(imagen, contenido, nombre);
        expect(r.status, nombre).toBe(422);
        expect(r.body.error.fields[0].mensaje).toBe(mensaje);
      }
      const foto = await como(norma).subir(imagen, JPG(2 * MB), 'epp.jpg');
      expect(foto.status, JSON.stringify(foto.body)).toBe(201);
      const png = await como(norma).subir(imagen, PNG(5 * MB), 'epp.png');
      expect(png.status).toBe(201);
      const conFoto = await publicar(norma, c.id, {
        tipo: 'practica',
        texto: 'a',
        imagen_key: foto.body.imagen_key,
      });
      expect(conFoto.imagen_url).toMatch(/archivos-locales/);
      await publicar(norma, c.id, {
        tipo: 'practica',
        texto: 'ñ'.repeat(2000),
        imagen_key: png.body.imagen_key,
      });
      // Una clave que no es de esta comunidad no se acepta.
      const ajena = await como(norma).post(ruta, {
        tipo: 'practica',
        texto: 'x',
        imagen_key: 'empresas/otra/comunidades/x/y.jpg',
      });
      expect(ajena.status).toBe(422);
      // CP-COM-16: quien no es miembro no sube fotos a esa comunidad.
      const ajeno = await como(e.usuarios.elenaCallao).subir(imagen, JPG(1000), 'x.jpg');
      expect(ajeno.status).toBe(404);
      expect(ajeno.body.error.codigo).toBe('NO_ENCONTRADO');
    });

    it('CP-COM-06: encuesta rápida con opciones, plazo y un voto modificable hasta el cierre', async () => {
      const c = await cerrada([norma, juan]);
      const ruta = `/comunidades/${c.id}/publicaciones`;
      const base = { tipo: 'encuesta', texto: '¿Qué EPP te incomoda más?' };
      for (const cuerpo of [
        { opciones: ['Casco'] },
        { opciones: ['A', 'B', 'C', 'D', 'E'] },
        { opciones: ['Casco', 'x'.repeat(61)] },
        { opciones: ['A', 'B'], cierre_dias: 0 },
        { opciones: ['A', 'B'], cierre_dias: 31 },
      ]) {
        expect((await como(norma).post(ruta, { ...base, ...cuerpo })).status).toBe(422);
      }
      const antes = Date.now();
      const enc = await publicar(norma, c.id, {
        ...base,
        opciones: ['Casco', 'Lentes', 'Guantes', 'x'.repeat(60)],
      });
      const cierre = new Date(enc.encuesta?.cierra_en ?? 0).getTime();
      expect(cierre - antes).toBeGreaterThanOrEqual(7 * 86_400_000 - 5000);
      expect(cierre - antes).toBeLessThanOrEqual(7 * 86_400_000 + 60_000);
      expect((await como(juan).post(`/publicaciones/${enc.id}/voto`, { opcion: 0 })).status).toBe(
        201,
      );
      expect((await como(juan).post(`/publicaciones/${enc.id}/voto`, { opcion: 2 })).status).toBe(
        201,
      );
      expect(await bd.votoEncuesta.findMany({ where: { publicacion_id: enc.id } })).toMatchObject([
        { usuario_id: juan, opcion: 2 },
      ]);
      await bd.publicacion.update({
        where: { id: enc.id },
        data: { cierra_en: new Date(Date.now() - 1000) },
      });
      const tarde = await como(juan).post(`/publicaciones/${enc.id}/voto`, { opcion: 1 });
      expect(tarde.status).toBe(409);
      expect(tarde.body.error.codigo).toBe('CONFLICTO');
      expect(
        (await bd.votoEncuesta.findFirstOrThrow({ where: { publicacion_id: enc.id } })).opcion,
      ).toBe(2);
    });

    it('CP-COM-07: % de lectura de un anuncio con 10 miembros', async () => {
      const otros = await Promise.all(
        Array.from({ length: 7 }, (_, i) =>
          nuevoUsuario(`Miembro${String(i)}`, 'Prueba', e.sedes.lima),
        ),
      );
      const c = await cerrada([norma, juan, carla, ...otros]);
      expect(await miembrosDe(c.id)).toHaveLength(10);
      const anuncio = await publicar(e.usuarios.adminAndina, c.id, {
        tipo: 'anuncio',
        texto: 'Nuevo procedimiento de bloqueo y etiquetado.',
      });
      // Aviso en la campana a los 10 miembros (P-132).
      expect(
        await bd.notificacion.count({
          where: { tipo: 'comunidad', enlace: { contains: anuncio.id } },
        }),
      ).toBe(10);
      for (const u of [norma, juan, carla, otros[0] ?? '']) {
        expect((await como(u).post(`/publicaciones/${anuncio.id}/lectura`)).status).toBe(201);
      }
      expect((await como(norma).post(`/publicaciones/${anuncio.id}/lectura`)).status).toBe(201);
      const lecturas = await bd.lecturaAnuncio.findMany({ where: { publicacion_id: anuncio.id } });
      expect(lecturas).toHaveLength(4);
      expect(lecturas.every((l) => l.leido_en instanceof Date)).toBe(true);
      const delAdmin = (await feed(e.usuarios.adminAndina, c.id, '?tipo=anuncio')).datos[0];
      expect(delAdmin?.anuncio).toMatchObject({
        lecturas: 4,
        miembros: 10,
        porcentaje_lectura: 40,
      });
      // El % lo ven el admin, el autor y quien modera; un miembro, no.
      const delMiembro = (await feed(juan, c.id, '?tipo=anuncio')).datos[0];
      expect(delMiembro?.anuncio?.porcentaje_lectura).toBeNull();
    });

    it('CP-COM-08: límites y un solo nivel de respuesta en los comentarios', async () => {
      const c = await cerrada([norma, juan]);
      const p = await publicar(norma, c.id, {
        tipo: 'pregunta',
        texto: '¿Cada cuánto cambio el filtro?',
      });
      for (const texto of ['', 'x'.repeat(1001)]) {
        const r = await como(juan).post(`/publicaciones/${p.id}/comentarios`, { texto });
        expect(r.status).toBe(422);
      }
      await comentar(juan, p.id, 'x');
      const conMil = await comentar(juan, p.id, 'y'.repeat(1000));
      const primero = conMil.comentarios[0]?.id ?? '';
      const conRespuesta = await comentar(norma, p.id, 'Gracias', primero);
      expect(conRespuesta.comentarios[0]?.respuestas).toHaveLength(1);
      const respuesta = conRespuesta.comentarios[0]?.respuestas[0]?.id ?? '';
      const segundo = await como(juan).post(`/publicaciones/${p.id}/comentarios`, {
        texto: 'De nada',
        padre_id: respuesta,
      });
      expect(segundo.status).toBe(422);
      expect(segundo.body.error.fields[0].campo).toBe('padre_id');
    });

    it('CP-COM-02: la mejor respuesta resuelve la pregunta y la saca de «Sin responder»', async () => {
      const c = await cerrada([norma, juan, carla]);
      const p = await publicar(norma, c.id, { tipo: 'pregunta', texto: '¿Arnés o línea de vida?' });
      await comentar(juan, p.id, 'Ambos.');
      const dos = await comentar(carla, p.id, 'Depende de la altura.');
      expect((await feed(norma, c.id, '?sin_responder=true')).total).toBe(1);
      // Aviso al autor cuando responden su pregunta (RN-COM-03).
      expect(
        await bd.notificacion.count({ where: { usuario_id: norma, enlace: { contains: p.id } } }),
      ).toBe(2);
      const elegida = dos.comentarios[1]?.id ?? '';
      const ajeno = await como(juan).post(`/publicaciones/${p.id}/mejor-respuesta`, {
        comentario_id: elegida,
      });
      expect(ajeno.status).toBe(403);
      const r = await como(norma).post(`/publicaciones/${p.id}/mejor-respuesta`, {
        comentario_id: elegida,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect((r.body as Publicacion).resuelta).toBe(true);
      expect((await feed(norma, c.id, '?sin_responder=true')).total).toBe(0);
    });

    it('CP-COM-03 y CP-COM-19: fecha futura, cupos y retiro de la asistencia', async () => {
      const lima = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.lima });
      const ayer = await admin().post(`/comunidades/${lima.id}/publicaciones`, {
        tipo: 'evento',
        texto: 'Simulacro',
        evento_fecha: new Date(Date.now() - 86_400_000).toISOString(),
      });
      expect(ayer.status).toBe(422);
      expect(ayer.body.error.fields[0].mensaje).toBe('La fecha del evento debe ser futura.');
      const manana = new Date(Date.now() + 86_400_000).toISOString();
      const libre = await publicar(e.usuarios.adminAndina, lima.id, {
        tipo: 'evento',
        texto: 'Charla de EPP',
        evento_fecha: manana,
      });
      expect(libre.evento?.cupos).toBeNull();
      expect((await como(norma).post(`/publicaciones/${libre.id}/asistencia`)).status).toBe(201);
      expect((await como(norma).del(`/publicaciones/${libre.id}/asistencia`)).status).toBe(200);
      expect(await bd.asistenciaEvento.count({ where: { publicacion_id: libre.id } })).toBe(0);
      await bd.publicacion.update({
        where: { id: libre.id },
        data: { evento_fecha: new Date(Date.now() - 60_000) },
      });
      const paso = await como(norma).post(`/publicaciones/${libre.id}/asistencia`);
      expect(paso.status).toBe(409);
      expect(paso.body.error.mensaje).toBe('El evento ya pasó.');
      const retiro = await como(norma).del(`/publicaciones/${libre.id}/asistencia`);
      expect(retiro.status).toBe(409);

      const unCupo = await publicar(e.usuarios.adminAndina, lima.id, {
        tipo: 'evento',
        texto: 'Taller de rescate',
        evento_fecha: manana,
        evento_cupos: 1,
      });
      expect((await como(juan).post(`/publicaciones/${unCupo.id}/asistencia`)).status).toBe(201);
      const lleno = await como(norma).post(`/publicaciones/${unCupo.id}/asistencia`);
      expect(lleno.status).toBe(409);
      expect(lleno.body.error).toMatchObject({ codigo: 'CONFLICTO', mensaje: 'No quedan cupos.' });
    });

    it('CP-COM-17: eliminar lo propio; los puntos se mantienen; lo ajeno es 403', async () => {
      // Autores nuevos: Norma y Juan ya llegaron hoy al tope de 5 aportes con puntos (RN-LOG-03).
      const ana = await nuevoUsuario('Ana', 'Flores', e.sedes.lima);
      const beto = await nuevoUsuario('Beto', 'Flores', e.sedes.lima);
      const c = await cerrada([ana, beto]);
      const p = await publicar(ana, c.id, {
        tipo: 'pregunta',
        texto: '¿Quién revisa extintores?',
      });
      const conComentario = await comentar(beto, p.id, 'El brigadista.');
      const comentario = conComentario.comentarios[0]?.id ?? '';
      const puntos = async (u: string, ref: string) =>
        bd.registroPuntos.count({
          where: { usuario_id: u, motivo: 'comunidad', referencia_id: ref },
        });
      expect(await puntos(ana, p.id)).toBe(1);
      expect(await puntos(beto, comentario)).toBe(1);

      const ajeno = await como(beto).del(`/publicaciones/${p.id}`);
      expect(ajeno.status).toBe(403);
      expect(ajeno.body.error.codigo).toBe('SIN_PERMISO');
      expect((await como(beto).del(`/comentarios/${comentario}`)).status).toBe(204);
      expect((await como(ana).del(`/publicaciones/${p.id}`)).status).toBe(204);
      const fila = await bd.publicacion.findUniqueOrThrow({ where: { id: p.id } });
      expect(fila.estado).toBe('eliminada');
      expect(fila.eliminado_en).not.toBeNull();
      const k = await bd.comentario.findUniqueOrThrow({ where: { id: comentario } });
      expect(k.estado).toBe('eliminada');
      expect(k.eliminado_en).not.toBeNull();
      expect((await feed(ana, c.id)).total).toBe(0);
      expect(await puntos(ana, p.id)).toBe(1);
      expect(await puntos(beto, comentario)).toBe(1);
      // P-142: eliminar lo eliminado es 409 TRANSICION_INVALIDA.
      const otraVez = await como(ana).del(`/publicaciones/${p.id}`);
      expect(otraVez.status).toBe(409);
      expect(otraVez.body.error.codigo).toBe('TRANSICION_INVALIDA');
    });
  });

  describe('Reportes y moderación (RN-COM-07)', () => {
    /** Publicación de `autor` oculta por 3 reportes de `reportan`. */
    const oculta = async (comunidad: string, autor: string, reportan: string[]) => {
      const p = await publicar(autor, comunidad, { tipo: 'practica', texto: 'Foto del taller.' });
      for (const u of reportan) {
        const r = await reportar(u, { publicacion_id: p.id });
        expect(r.status, JSON.stringify(r.body)).toBe(201);
      }
      return p;
    };

    it('CP-COM-04: el tercer reporte oculta la publicación hasta la revisión', async () => {
      const c = await cerrada([norma, juan, carla, luis]);
      const p = await publicar(norma, c.id, { tipo: 'practica', texto: 'Mi zona de trabajo.' });
      await reportar(juan, { publicacion_id: p.id });
      await reportar(carla, { publicacion_id: p.id });
      expect((await bd.publicacion.findUniqueOrThrow({ where: { id: p.id } })).estado).toBe(
        'publicada',
      );
      await reportar(luis, { publicacion_id: p.id });
      expect((await bd.publicacion.findUniqueOrThrow({ where: { id: p.id } })).estado).toBe(
        'oculta',
      );
      expect((await feed(juan, c.id)).total).toBe(0);
      const propia = (await feed(norma, c.id)).datos[0];
      expect(propia).toMatchObject({ id: p.id, estado: 'oculta', texto: '' });
    });

    it('CP-COM-18: un comentario se oculta con 3 reportes; repetir es 409 y reportar lo propio, 403', async () => {
      const c = await cerrada([norma, juan, carla, luis]);
      const p = await publicar(norma, c.id, { tipo: 'pregunta', texto: '¿Botas dieléctricas?' });
      const k = (await comentar(juan, p.id, 'Spam spam')).comentarios[0]?.id ?? '';
      expect((await reportar(norma, { comentario_id: k })).status).toBe(201);
      expect((await reportar(carla, { comentario_id: k })).status).toBe(201);
      const repetido = await reportar(carla, { comentario_id: k, motivo: 'ofensivo' });
      expect(repetido.status).toBe(409);
      expect(repetido.body.error.mensaje).toBe('Ya reportaste este contenido.');
      expect((await reportar(luis, { comentario_id: k })).status).toBe(201);
      expect((await bd.comentario.findUniqueOrThrow({ where: { id: k } })).estado).toBe('oculta');
      // Oculto: quien ya lo reportó recibe 409 (CP-COM-18); para los demás no existe (404).
      const yaOculto = await reportar(carla, { comentario_id: k });
      expect(yaOculto.status).toBe(409);
      expect(yaOculto.body.error.mensaje).toBe('Ya reportaste este contenido.');
      const nuevo = await nuevoUsuario('Nilda', 'Soto', e.sedes.lima);
      await admin().post(`/comunidades/${c.id}/miembros`, { usuario_id: nuevo });
      expect((await reportar(nuevo, { comentario_id: k })).status).toBe(404);
      const propio = await reportar(juan, { comentario_id: k });
      expect(propio.status).toBe(403);
      expect(propio.body.error.codigo).toBe('SIN_PERMISO');
      expect((await feed(norma, c.id)).datos[0]?.comentarios).toHaveLength(0);
      const deJuan = (await feed(juan, c.id)).datos[0]?.comentarios[0];
      expect(deJuan).toMatchObject({ id: k, estado: 'oculta' });
    });

    it('CP-COM-11: el admin ve y descarta; un trabajador que no modera recibe 403', async () => {
      const c = await cerrada([norma, juan, carla, luis]);
      const p1 = await oculta(c.id, norma, [juan, carla, luis]);
      const p2 = await oculta(c.id, juan, [norma, carla, luis]);
      const lista = await admin().get('/reportes-contenido');
      expect(lista.status).toBe(200);
      const ids = (lista.body as { datos: { id: string; motivos: string[] }[] }).datos.map(
        (d) => d.id,
      );
      expect(ids).toEqual(expect.arrayContaining([p1.id, p2.id]));
      const r = await admin().patch('/reportes-contenido', {
        publicacion_id: p1.id,
        estado: 'descartado',
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toEqual({ resueltos: 3, estado_contenido: 'publicada' });
      expect(
        await bd.reporteContenido.count({ where: { publicacion_id: p1.id, estado: 'descartado' } }),
      ).toBe(3);
      expect((await bd.publicacion.findUniqueOrThrow({ where: { id: p2.id } })).estado).toBe(
        'oculta',
      );
      expect(
        await bd.registroAuditoria.count({
          where: { entidad_id: p1.id, accion: 'reporte_contenido.descartado' },
        }),
      ).toBe(1);
      const trabajador = await como(carla).get('/reportes-contenido');
      expect(trabajador.status).toBe(403);
      // «Revisado» deja oculto (P-132).
      const rev = await admin().patch('/reportes-contenido', {
        publicacion_id: p2.id,
        estado: 'revisado',
      });
      expect(rev.body).toEqual({ resueltos: 3, estado_contenido: 'oculta' });
    });

    it('CP-COM-13: el supervisor modera solo la comunidad de su sede', async () => {
      const lima = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.lima });
      const callao = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.callao });
      const elena2 = await nuevoUsuario('Rocío', 'Paz', e.sedes.callao);
      const elena3 = await nuevoUsuario('Rita', 'Paz', e.sedes.callao);
      const elena4 = await nuevoUsuario('Raúl', 'Paz', e.sedes.callao);
      await admin().patch(`/comunidades/${callao.id}`, { nombre: 'Planta Callao' });
      await bd.miembroComunidad.createMany({
        data: [elena2, elena3, elena4].map((u) => ({ comunidad_id: callao.id, usuario_id: u })),
        skipDuplicates: true,
      });
      const pLima = await oculta(lima.id, norma, [juan, carla, luis]);
      const pCallao = await oculta(callao.id, e.usuarios.elenaCallao, [elena2, elena3, elena4]);
      const sup = como(e.usuarios.supervisorLima);
      const lista = (await sup.get('/reportes-contenido')).body as { datos: { id: string }[] };
      expect(lista.datos.map((d) => d.id)).toContain(pLima.id);
      expect(lista.datos.map((d) => d.id)).not.toContain(pCallao.id);
      const ok = await sup.patch('/reportes-contenido', {
        publicacion_id: pLima.id,
        estado: 'descartado',
      });
      expect(ok.status).toBe(200);
      const fuera = await sup.patch('/reportes-contenido', {
        publicacion_id: pCallao.id,
        estado: 'descartado',
      });
      expect(fuera.status).toBe(404);
      expect(fuera.body.error.codigo).toBe('NO_ENCONTRADO');
      expect((await bd.publicacion.findUniqueOrThrow({ where: { id: pCallao.id } })).estado).toBe(
        'oculta',
      );
    });

    it('CP-COM-15: el trabajador moderador revisa solo donde modera y nunca lo suyo', async () => {
      const suya = await cerrada([norma, juan, carla, luis]);
      await admin().post(`/comunidades/${suya.id}/moderadores`, { usuario_id: norma });
      const otra = await cerrada([juan, carla, luis, e.usuarios.rosaLima]);
      const deJuan = await oculta(suya.id, juan, [carla, luis, norma]);
      const deNorma = await oculta(suya.id, norma, [juan, carla, luis]);
      const ajena = await oculta(otra.id, e.usuarios.rosaLima, [juan, carla, luis]);
      const n = como(norma);
      const lista = (await n.get('/reportes-contenido')).body as { datos: { id: string }[] };
      expect(lista.datos.map((d) => d.id)).toEqual([deJuan.id]);
      expect(
        (await n.patch('/reportes-contenido', { publicacion_id: deJuan.id, estado: 'descartado' }))
          .status,
      ).toBe(200);
      const fuera = await n.patch('/reportes-contenido', {
        publicacion_id: ajena.id,
        estado: 'descartado',
      });
      expect(fuera.status).toBe(404);
      const propia = await n.patch('/reportes-contenido', {
        publicacion_id: deNorma.id,
        estado: 'descartado',
      });
      expect(propia.status).toBe(403);
      expect(propia.body.error.codigo).toBe('SIN_PERMISO');
      expect((await bd.publicacion.findUniqueOrThrow({ where: { id: ajena.id } })).estado).toBe(
        'oculta',
      );
      expect((await bd.publicacion.findUniqueOrThrow({ where: { id: deNorma.id } })).estado).toBe(
        'oculta',
      );
      expect((await bd.publicacion.findUniqueOrThrow({ where: { id: deJuan.id } })).estado).toBe(
        'publicada',
      );
    });

    it('CP-COM-21: el supervisor modera la comunidad de la sede que supervisa aunque no sea miembro', async () => {
      const lima = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.lima });
      const callao = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.callao });
      const c2 = await nuevoUsuario('Ciro', 'Soto', e.sedes.callao);
      const c3 = await nuevoUsuario('Celia', 'Soto', e.sedes.callao);
      const c4 = await nuevoUsuario('César', 'Soto', e.sedes.callao);
      await admin().patch(`/comunidades/${callao.id}`, {
        nombre: `Callao ${callao.id.slice(0, 4)}`,
      });
      await bd.miembroComunidad.createMany({
        data: [c2, c3, c4].map((u) => ({ comunidad_id: callao.id, usuario_id: u })),
        skipDuplicates: true,
      });
      const oc = await oculta(callao.id, c2, [c3, c4, e.usuarios.elenaCallao]);
      const s = como(sofia);
      const lista = (await s.get('/comunidades')).body as { datos: Comunidad[] };
      const vista = lista.datos.find((c) => c.id === callao.id);
      expect(vista).toMatchObject({ soy_miembro: false, modero: true });
      expect(lista.datos.find((c) => c.id === lima.id)).toMatchObject({
        soy_miembro: true,
        modero: false,
      });
      await publicar(sofia, callao.id, { tipo: 'anuncio', texto: 'Revisión de EPP el lunes.' });
      const q = await publicar(c3, callao.id, { tipo: 'pregunta', texto: '¿Dónde pido guantes?' });
      const k = (await comentar(c4, q.id, 'En almacén.')).comentarios[0]?.id ?? '';
      const mejor = await s.post(`/publicaciones/${q.id}/mejor-respuesta`, { comentario_id: k });
      expect(mejor.status).toBe(201);
      expect((mejor.body as Publicacion).resuelta).toBe(true);
      const reportes = (await s.get('/reportes-contenido')).body as { datos: { id: string }[] };
      expect(reportes.datos.map((d) => d.id)).toContain(oc.id);
      expect(
        (await s.patch('/reportes-contenido', { publicacion_id: oc.id, estado: 'descartado' }))
          .status,
      ).toBe(200);
      const enLima = await s.post(`/comunidades/${lima.id}/publicaciones`, {
        tipo: 'anuncio',
        texto: 'x',
      });
      expect(enLima.status).toBe(403);
      expect(await miembrosDe(callao.id)).not.toContain(sofia);
    });
  });

  describe('Puntos y ranking (RN-LOG-03, RN-COM-10)', () => {
    it('RN-LOG-03: +15 por publicación o comentario, hasta 5 por día de Lima; reacciones y votos no suman', async () => {
      const yo = await nuevoUsuario('Pía', 'Mena', e.sedes.lima);
      const c = await cerrada([yo, norma]);
      const p1 = await publicar(yo, c.id, { tipo: 'pregunta', texto: 'Uno' });
      await publicar(yo, c.id, { tipo: 'encuesta', texto: 'Dos', opciones: ['A', 'B'] });
      for (const t of ['c1', 'c2', 'c3', 'c4']) await comentar(yo, p1.id, t);
      const p3 = await publicar(norma, c.id, {
        tipo: 'encuesta',
        texto: 'De Norma',
        opciones: ['A', 'B'],
      });
      await como(yo).post(`/publicaciones/${p3.id}/reaccion`);
      await como(yo).post(`/publicaciones/${p3.id}/voto`, { opcion: 1 });
      const filas = await bd.registroPuntos.findMany({ where: { usuario_id: yo } });
      expect(filas.reduce((s, f) => s + f.puntos, 0)).toBe(75);
      expect(filas.every((f) => f.motivo === 'comunidad')).toBe(true);
    });

    it('CP-COM-12: ranking de 30 días por empresa; no cuentan los de más de 30 días ni otros motivos', async () => {
      const otraEmpresa = await nuevoUsuario(
        'Zoila',
        'Ríos',
        e.sedes.cayma,
        [{ clave: 'trabajador' }],
        e.arequipa,
      );
      const dia = 86_400_000;
      const ahora = Date.now();
      const nadia = await nuevoUsuario('Nadia', 'Ruiz', e.sedes.lima);
      const jose = await nuevoUsuario('Josué', 'Paz', e.sedes.lima);
      const dar = (
        u: string,
        puntos: number,
        hace: number,
        motivo: 'comunidad' | 'curso_aprobado',
      ) =>
        bd.registroPuntos.create({
          data: {
            usuario_id: u,
            puntos,
            motivo,
            referencia_id: crypto.randomUUID(),
            creado_en: new Date(ahora - hace * dia),
          },
        });
      await dar(nadia, 45, 10, 'comunidad');
      await dar(nadia, 100, 40, 'comunidad');
      await dar(jose, 60, 5, 'comunidad');
      await dar(jose, 200, 1, 'curso_aprobado');
      await dar(otraEmpresa, 999, 1, 'comunidad');
      const r = await como(nadia).get('/comunidades/ranking');
      expect(r.status).toBe(200);
      const datos = (r.body as { datos: { nombre: string; puntos: number; soy_yo: boolean }[] })
        .datos;
      const josue = datos.findIndex((d) => d.nombre === 'Josué Paz');
      const deNadia = datos.findIndex((d) => d.nombre === 'Nadia Ruiz');
      expect(datos[josue]?.puntos).toBe(60);
      expect(datos[deNadia]).toMatchObject({ puntos: 45, soy_yo: true });
      expect(josue).toBeLessThan(deNadia);
      expect(datos.some((d) => d.nombre === 'Zoila Ríos')).toBe(false);
    });
  });

  describe('T-50 · Pantallas de comunidades del admin (#361, P-166 #351)', () => {
    const permisos = async (usuario: string) => {
      const r = await como(usuario).get('/me');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return (r.body as { permisos: string[] }).permisos;
    };

    it('GET /me: el menú «Comunidades» del admin lo ven el admin y el supervisor; gestionar, solo el admin', async () => {
      const deAdmin = await permisos(e.usuarios.adminAndina);
      expect(deAdmin).toEqual(expect.arrayContaining(['comunidad.gestionar', 'comunidad.moderar']));
      const deSupervisor = await permisos(e.usuarios.supervisorLima);
      expect(deSupervisor).toContain('comunidad.moderar');
      expect(deSupervisor).not.toContain('comunidad.gestionar');
      for (const u of [e.usuarios.adminFeSeguros, e.usuarios.superadmin]) {
        const p = await permisos(u);
        expect(p).not.toContain('comunidad.moderar');
        expect(p).not.toContain('comunidad.gestionar');
      }
    });

    it('CP-COM-07 / CP-COM-14: el admin lee los anuncios y su % de una archivada; el trabajador recibe 404', async () => {
      const c = await cerrada([norma, juan, carla, luis]);
      const a = await publicar(e.usuarios.adminAndina, c.id, {
        tipo: 'anuncio',
        texto: 'Simulacro el viernes.',
      });
      expect((await como(norma).post(`/publicaciones/${a.id}/lectura`)).status).toBe(201);
      expect((await admin().del(`/comunidades/${c.id}`)).status).toBe(200);

      const archivadas = (await admin().get('/comunidades?estado=archivada')).body as {
        datos: Comunidad[];
      };
      expect(archivadas.datos.map((x) => x.id)).toContain(c.id);
      const anuncios = await feed(e.usuarios.adminAndina, c.id, '?tipo=anuncio&por_pagina=10');
      expect(anuncios.datos[0]?.anuncio).toMatchObject({
        lecturas: 1,
        miembros: 4,
        porcentaje_lectura: 25,
      });
      expect((await como(norma).get(`/comunidades/${c.id}/publicaciones`)).status).toBe(404);
    });

    it('el detalle es solo del admin: el supervisor recibe 403 en miembros y moderadores', async () => {
      const c = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.lima });
      const s = como(e.usuarios.supervisorLima);
      for (const r of [
        await s.get(`/comunidades/${c.id}/miembros`),
        await s.post(`/comunidades/${c.id}/moderadores`, { usuario_id: norma }),
        await s.post('/comunidades', { nombre: 'Mía', tipo: 'tema' }),
      ]) {
        expect(r.status, JSON.stringify(r.body)).toBe(403);
        expect(r.body.error.codigo).toBe('SIN_PERMISO');
      }
      // Su cola de moderación sí responde (P-158).
      expect((await s.get('/reportes-contenido')).status).toBe(200);
    });
  });

  describe('T-84 · Historial de mis preguntas y «Moderan:» (#439, P-178 #433)', () => {
    it('CP-COM-23: el feed con curso_id y autor=yo trae solo mis preguntas de ese curso', async () => {
      const curso = await crearCurso(bd, {
        categoria,
        titulo: `Uso de EPP ${Math.random().toString(36).slice(2, 6)}`,
        empresa: e.andina,
      });
      const otro = await crearCurso(bd, {
        categoria,
        titulo: `Orden y limpieza ${Math.random().toString(36).slice(2, 6)}`,
        empresa: e.andina,
      });
      const delCurso = await crearComunidad({ tipo: 'curso', curso_id: curso.id });
      for (const u of [norma, juan]) {
        const m = await admin().post('/matriculas', { curso_id: curso.id, usuario_ids: [u] });
        expect(m.status, JSON.stringify(m.body)).toBe(201);
      }
      const tema = await crearComunidad({ tipo: 'tema', abierta: true });

      // En la comunidad del curso, todo es del curso aunque no lleve curso relacionado.
      const p1 = await publicar(norma, delCurso.id, {
        tipo: 'pregunta',
        texto: '¿Cada cuánto se cambia la línea de vida?',
      });
      const p2 = await publicar(norma, delCurso.id, {
        tipo: 'pregunta',
        texto: '¿El casco vence?',
        curso_id: curso.id,
      });
      await publicar(norma, delCurso.id, { tipo: 'practica', texto: 'Así guardo mi arnés.' });
      await publicar(juan, delCurso.id, { tipo: 'pregunta', texto: '¿Y los guantes?' });
      await comentar(juan, p1.id, 'Cada 6 meses.');
      // En una comunidad de tema, solo lo que lleva ese curso relacionado.
      const p3 = await publicar(norma, tema.id, {
        tipo: 'pregunta',
        texto: '¿Qué lentes uso en soldadura?',
        curso_id: curso.id,
      });
      await publicar(norma, tema.id, { tipo: 'pregunta', texto: '¿Escoba o aspiradora?' });
      await publicar(norma, tema.id, {
        tipo: 'pregunta',
        texto: '¿Dónde van los residuos?',
        curso_id: otro.id,
      });

      const consulta = `?tipo=pregunta&autor=yo&curso_id=${curso.id}`;
      const enCurso = await feed(norma, delCurso.id, consulta);
      expect(enCurso.datos.map((p) => p.id)).toEqual([p2.id, p1.id]);
      expect(enCurso.total).toBe(2);
      expect(enCurso.datos.every((p) => p.autor.id === norma)).toBe(true);
      expect(enCurso.datos.find((p) => p.id === p1.id)?.total_comentarios).toBe(1);
      // Los conteos de las pestañas siguen curso_id y autor=yo: 2 preguntas y 1 práctica.
      expect(enCurso.conteos.todo).toBe(3);
      expect(enCurso.conteos.pregunta).toBe(2);
      expect(enCurso.conteos.practica).toBe(1);

      const enTema = await feed(norma, tema.id, consulta);
      expect(enTema.datos.map((p) => p.id)).toEqual([p3.id]);
      expect(enTema.datos[0]?.curso?.id).toBe(curso.id);

      // Cada uno ve solo lo suyo (autor=yo es quien consulta, no un parámetro libre).
      const deJuan = await feed(juan, delCurso.id, consulta);
      expect(deJuan.datos.map((p) => p.texto)).toEqual(['¿Y los guantes?']);
      // Sin autor=yo, el filtro curso_id trae lo de todos.
      expect((await feed(juan, delCurso.id, `?tipo=pregunta&curso_id=${curso.id}`)).total).toBe(3);
      // Sin curso_id, autor=yo trae todo lo mío de esa comunidad.
      expect((await feed(norma, tema.id, '?autor=yo')).total).toBe(3);
    });

    it('CP-COM-23: mi pregunta oculta sigue en mi historial; filtros inválidos responden 422', async () => {
      const curso = await crearCurso(bd, {
        categoria,
        titulo: `Extintores ${Math.random().toString(36).slice(2, 6)}`,
        empresa: e.andina,
      });
      const tema = await crearComunidad({ tipo: 'tema', abierta: true });
      const p = await publicar(carla, tema.id, {
        tipo: 'pregunta',
        texto: '¿Qué extintor uso en un tablero?',
        curso_id: curso.id,
      });
      for (const u of [norma, juan, luis]) {
        expect((await reportar(u, { publicacion_id: p.id })).status).toBe(201);
      }
      const consulta = `?tipo=pregunta&autor=yo&curso_id=${curso.id}`;
      const mio = await feed(carla, tema.id, consulta);
      expect(mio.datos.map((x) => [x.id, x.estado])).toEqual([[p.id, 'oculta']]);
      expect((await feed(norma, tema.id, `?curso_id=${curso.id}`)).total).toBe(0);

      const otroAutor = await como(carla).get(
        `/comunidades/${tema.id}/publicaciones?autor=${juan}`,
      );
      expect(otroAutor.status).toBe(422);
      expect(otroAutor.body.error.codigo).toBe('VALIDACION');
      expect(JSON.stringify(otroAutor.body)).toContain('El filtro autor solo admite «yo».');
      const malCurso = await como(carla).get(`/comunidades/${tema.id}/publicaciones?curso_id=x`);
      expect(malCurso.status).toBe(422);
    });

    it('CP-COM-23 · RN-SEG-08: un curso de otra empresa no trae nada y la comunidad ajena es 404', async () => {
      const ajeno = await crearCurso(bd, {
        categoria,
        titulo: `Obra Cayma ${Math.random().toString(36).slice(2, 6)}`,
        empresa: e.arequipa,
      });
      const tema = await crearComunidad({ tipo: 'tema', abierta: true });
      await publicar(norma, tema.id, { tipo: 'pregunta', texto: '¿Casco blanco?' });
      const r = await feed(norma, tema.id, `?autor=yo&curso_id=${ajeno.id}`);
      expect(r.total).toBe(0);
      const deArequipa = await como(e.usuarios.adminArequipa).post('/comunidades', {
        nombre: 'Cayma historial',
        tipo: 'tema',
        abierta: true,
      });
      expect(deArequipa.status).toBe(201);
      const ajena = await como(norma).get(
        `/comunidades/${(deArequipa.body as Comunidad).id}/publicaciones?autor=yo&curso_id=${ajeno.id}`,
      );
      expect(ajena.status).toBe(404);
      expect(ajena.body.error.codigo).toBe('NO_ENCONTRADO');
    });

    it('CP-COM-24: GET /comunidades y el feed traen los nombres de los moderadores', async () => {
      const c = await cerrada([norma, juan, carla]);
      const sin = await cerrada([norma]);
      for (const m of [juan, norma]) {
        const r = await admin().post(`/comunidades/${c.id}/moderadores`, { usuario_id: m });
        expect(r.status, JSON.stringify(r.body)).toBe(201);
      }
      const deCarla = (await como(carla).get('/comunidades')).body as { datos: Comunidad[] };
      expect(deCarla.datos.find((x) => x.id === c.id)?.moderadores).toEqual([
        'Juan Pérez',
        'Norma Quispe',
      ]);
      expect((await feed(carla, c.id)).comunidad.moderadores).toEqual([
        'Juan Pérez',
        'Norma Quispe',
      ]);
      // Sin moderadores nombrados, la lista viene vacía; el admin ve la misma lista.
      const deNorma = (await como(norma).get('/comunidades')).body as { datos: Comunidad[] };
      expect(deNorma.datos.find((x) => x.id === sin.id)?.moderadores).toEqual([]);
      const delAdmin = (await admin().get('/comunidades')).body as { datos: Comunidad[] };
      expect(delAdmin.datos.find((x) => x.id === c.id)?.moderadores).toEqual([
        'Juan Pérez',
        'Norma Quispe',
      ]);
      // Quitar a un moderador lo saca de «Moderan:».
      expect((await admin().del(`/comunidades/${c.id}/moderadores/${juan}`)).status).toBe(204);
      expect((await feed(carla, c.id)).comunidad.moderadores).toEqual(['Norma Quispe']);
    });
  });

  describe('Aislamiento (RN-SEG-08, decisión #9)', () => {
    it('CP-COM-20: las comunidades de otra empresa no existen para mí', async () => {
      const deArequipa = await como(e.usuarios.adminArequipa).post('/comunidades', {
        nombre: 'Obra Cayma',
        tipo: 'tema',
        abierta: true,
      });
      expect(deArequipa.status).toBe(201);
      const ajena = deArequipa.body as Comunidad;
      const pub = await publicar(e.usuarios.joseArequipa, ajena.id, {
        tipo: 'pregunta',
        texto: '¿Casco?',
      });
      const andina = await crearComunidad({ tipo: 'tema', abierta: true });

      const t = como(juan);
      const respuestas = [
        await t.get(`/comunidades/${ajena.id}/publicaciones`),
        await t.post(`/comunidades/${ajena.id}/publicaciones`, { tipo: 'pregunta', texto: 'x' }),
        await t.post(`/publicaciones/${pub.id}/comentarios`, { texto: 'x' }),
        await t.post(`/publicaciones/${pub.id}/reaccion`),
        await reportar(juan, { publicacion_id: pub.id }),
        await t.del(`/publicaciones/${pub.id}`),
        await t.get(`/comunidades/ranking?empresa_id=${e.arequipa}`),
        await admin().post(`/comunidades/${ajena.id}/moderadores`, {
          usuario_id: e.usuarios.joseArequipa,
        }),
        await admin().del(`/comunidades/${ajena.id}`),
        await admin().get(`/comunidades/${ajena.id}/miembros`),
      ];
      for (const r of respuestas) {
        expect(r.status, JSON.stringify(r.body)).toBe(404);
        expect(r.body.error.codigo).toBe('NO_ENCONTRADO');
      }
      const lista = (await t.get('/comunidades')).body as { datos: Comunidad[] };
      expect(lista.datos.map((c) => c.id)).toContain(andina.id);
      expect(lista.datos.map((c) => c.id)).not.toContain(ajena.id);
      // Un trabajador de Callao no ve la comunidad de Planta Lima (aislamiento entre sedes).
      const lima = await crearComunidad({ tipo: 'sede', sede_id: e.sedes.lima });
      const callao = como(e.usuarios.elenaCallao);
      expect((await callao.get(`/comunidades/${lima.id}/publicaciones`)).status).toBe(404);
      expect(
        ((await callao.get('/comunidades')).body as { datos: Comunidad[] }).datos.map((c) => c.id),
      ).not.toContain(lima.id);
    });

    it('RN-SEG-08: los roles sin acceso a comunidades reciben 403', async () => {
      for (const u of [e.usuarios.adminFeSeguros, e.usuarios.superadmin]) {
        expect((await como(u).get('/comunidades')).status).toBe(403);
        expect((await como(u).get('/reportes-contenido')).status).toBe(403);
      }
    });
  });
});
