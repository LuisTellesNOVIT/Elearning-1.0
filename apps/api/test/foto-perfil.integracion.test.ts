import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { MENSAJE_FOTO_INVALIDA } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configurarAplicacion, crearDocumentoOpenApi } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../src/infraestructura/archivos/almacen-archivos.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// T-89 (#465; P-185 #464): foto de perfil con POST /me/foto y DELETE /me/foto, contra PostgreSQL con
// la RLS (#52) y la API como novit_api. Cubre CP-USR-28 (subir), CP-USR-29 (foto inválida) y
// CP-USR-30 (quitar y verla solo en la propia empresa, RN-SEG-08), y la foto en GET /me, en
// «Ver perfil» del admin y en Comunidades.

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const MB = 1024 * 1024;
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

describe('T-89 · Foto de perfil (P-185 #464)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let almacen: AlmacenArchivos;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    const config = configuracionDePrueba({ DATABASE_URL: url });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
    almacen = app.get(ALMACEN_ARCHIVOS);
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string) => {
    const s = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => s(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object) => s(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      del: (ruta: string) => s(request(servidor).delete(`/v1${ruta}`)),
      subir: (contenido: Buffer, nombre: string) =>
        s(request(servidor).post('/v1/me/foto')).attach('archivo', contenido, nombre),
    };
  };
  const claveDe = async (id: string) =>
    (await bd.usuario.findUniqueOrThrow({ where: { id }, select: { foto_url: true } })).foto_url;

  it('CP-USR-28: sube su foto, GET /me la entrega firmada y una nueva reemplaza (y borra) la anterior', async () => {
    const rosa = como(e.usuarios.rosaLima);
    const sinFoto = await rosa.get('/me');
    expect(sinFoto.status).toBe(200);
    expect(sinFoto.body.foto_url).toBeNull();

    const r = await rosa.subir(JPG(200 * 1024), 'yo.jpg');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(typeof r.body.foto_url).toBe('string');
    const primera = await claveDe(e.usuarios.rosaLima);
    expect(primera).toMatch(
      new RegExp(`^empresas/${e.andina}/usuarios/${e.usuarios.rosaLima}/foto/[0-9a-f-]+\\.jpg$`),
    );
    expect(await almacen.existe(primera ?? '')).toBe(true);

    const me = await rosa.get('/me');
    expect(me.body.foto_url).toEqual(expect.any(String));
    expect(me.body.foto_url).not.toContain('empresas/'.repeat(2));

    // Cambiar foto: PNG de 5 MB exactos; la anterior se borra del almacenamiento.
    const otra = await rosa.subir(PNG(5 * MB), 'yo.png');
    expect(otra.status, JSON.stringify(otra.body)).toBe(200);
    const segunda = await claveDe(e.usuarios.rosaLima);
    expect(segunda).toMatch(/\.png$/);
    expect(await almacen.existe(primera ?? '')).toBe(false);

    const auditoria = await bd.registroAuditoria.findFirst({
      where: { entidad_id: e.usuarios.rosaLima, accion: 'usuario.editar_perfil' },
      orderBy: { creado_en: 'desc' },
    });
    expect(auditoria?.despues).toMatchObject({ foto: true, origen: 'perfil' });
  });

  it('CP-USR-29: otro tipo, vacía o de más de 5 MB → 422 VALIDACION y la foto no cambia', async () => {
    const elena = como(e.usuarios.elenaCallao);
    for (const [contenido, nombre] of [
      [GIF, 'foto.jpg'],
      [Buffer.from('%PDF-1.7'), 'foto.png'],
      [JPG(Math.round(5.1 * MB)), 'grande.jpg'],
    ] as const) {
      const r = await elena.subir(contenido, nombre);
      expect(r.status, nombre).toBe(422);
      expect(r.body.error.codigo).toBe('VALIDACION');
      expect(r.body.error.fields[0]).toMatchObject({
        campo: 'archivo',
        mensaje: MENSAJE_FOTO_INVALIDA,
      });
    }
    const sinArchivo = await elena.post('/me/foto');
    expect(sinArchivo.status).toBe(422);
    expect(await claveDe(e.usuarios.elenaCallao)).toBeNull();
  });

  it('CP-USR-30: la foto la ven la misma empresa y quien la administra; otra empresa, 404; al quitarla vuelven las iniciales', async () => {
    const jose = como(e.usuarios.joseArequipa);
    const subida = await jose.subir(JPG(50 * 1024), 'jose.jpg');
    expect(subida.status).toBe(200);
    const clave = await claveDe(e.usuarios.joseArequipa);

    // «Ver perfil»: su admin la ve; el admin de otra empresa recibe 404 y no ve nada.
    const suAdmin = await como(e.usuarios.adminArequipa).get(
      `/usuarios/${e.usuarios.joseArequipa}`,
    );
    expect(suAdmin.status).toBe(200);
    expect(suAdmin.body.foto_url).toEqual(expect.any(String));
    const aseguradora = await como(e.usuarios.adminFeSeguros).get(
      `/usuarios/${e.usuarios.joseArequipa}`,
    );
    expect(aseguradora.status).toBe(200);
    expect(aseguradora.body.foto_url).toEqual(expect.any(String));
    const otra = await como(e.usuarios.adminAndina).get(`/usuarios/${e.usuarios.joseArequipa}`);
    expect(otra.status).toBe(404);
    expect(JSON.stringify(otra.body)).not.toContain('foto');
    const otraAseguradora = await como(e.usuarios.adminSur).get(
      `/usuarios/${e.usuarios.joseArequipa}`,
    );
    expect(otraAseguradora.status).toBe(404);

    // Quitar: 204, GET /me sin foto, archivo borrado y «Ver perfil» sin foto. Quitar otra vez no falla.
    const quitar = await jose.del('/me/foto');
    expect(quitar.status).toBe(204);
    expect((await jose.get('/me')).body.foto_url).toBeNull();
    expect(await almacen.existe(clave ?? '')).toBe(false);
    const despues = await como(e.usuarios.adminArequipa).get(
      `/usuarios/${e.usuarios.joseArequipa}`,
    );
    expect(despues.body.foto_url).toBeNull();
    expect((await jose.del('/me/foto')).status).toBe(204);
  });

  it('P-185: Comunidades entrega la foto del autor de la publicación y de los comentarios', async () => {
    const rosa = e.usuarios.rosaLima;
    const supervisor = e.usuarios.supervisorLima;
    const admin = como(e.usuarios.adminAndina);
    const c = await admin.post('/comunidades', {
      nombre: `Fotos ${e.sufijo}`,
      tipo: 'tema',
      abierta: false,
    });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const id = (c.body as { id: string }).id;
    for (const m of [rosa, supervisor]) {
      const r = await admin.post(`/comunidades/${id}/miembros`, { usuario_id: m });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    const pub = await como(rosa).post(`/comunidades/${id}/publicaciones`, {
      tipo: 'practica',
      texto: 'Revisen su arnés antes de subir.',
    });
    expect(pub.status, JSON.stringify(pub.body)).toBe(201);
    const com = await como(supervisor).post(
      `/publicaciones/${(pub.body as { id: string }).id}/comentarios`,
      {
        texto: 'Gracias, Rosa.',
      },
    );
    expect(com.status, JSON.stringify(com.body)).toBe(201);

    const feed = await como(supervisor).get(`/comunidades/${id}/publicaciones`);
    expect(feed.status).toBe(200);
    const [p] = feed.body.datos as {
      autor: { foto_url: string | null };
      comentarios: { autor: { foto_url: string | null } }[];
    }[];
    // Rosa tiene foto (CP-USR-28); el supervisor no.
    expect(p?.autor.foto_url).toEqual(expect.any(String));
    expect(p?.comentarios[0]?.autor.foto_url).toBeNull();

    const ranking = await como(rosa).get('/comunidades/ranking');
    expect(ranking.status).toBe(200);
    for (const fila of ranking.body.datos as { foto_url: unknown }[]) {
      expect(fila).toHaveProperty('foto_url');
    }
  });

  it('OpenAPI: POST y DELETE /me/foto y foto_url en GET /me están documentados (07 §1)', () => {
    const doc = crearDocumentoOpenApi(app);
    expect(doc.paths['/v1/me/foto']?.post).toBeDefined();
    expect(doc.paths['/v1/me/foto']?.delete).toBeDefined();
    expect(JSON.stringify(doc.paths['/v1/me/foto']?.post?.responses['422'])).toContain(
      MENSAJE_FOTO_INVALIDA,
    );
    const esquemas = doc.components?.schemas ?? {};
    expect(JSON.stringify(esquemas.PerfilRespuesta)).toContain('foto_url');
    expect(JSON.stringify(esquemas.AutorRespuesta)).toContain('foto_url');
    expect(JSON.stringify(esquemas.PosicionRankingRespuesta)).toContain('foto_url');
    expect(JSON.stringify(esquemas.PerfilUsuarioRespuesta)).toContain('foto_url');
  });
});
