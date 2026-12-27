import { randomInt, randomUUID } from 'node:crypto';
import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion, crearDocumentoOpenApi } from '../src/aplicacion.js';
import { MENSAJE_ELEGIR_MARCA } from '../src/marcas/marca-elegida.js';
import { codigoUnico, crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import {
  clienteDuenio,
  crearCuenta,
  crearEmpresa,
  type CuentaPrueba,
  URL_PRUEBAS,
} from './datos-acceso.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  tokenDesdeBase,
} from './utilidades.js';

// T-173 (#626): el superadmin ve todas las compañías, de una en una (RN-ORG-02, RN-SEG-08).

type Servidor = Parameters<typeof request>[0];

interface Compania {
  sello: string;
  clave: string;
  aseguradoraId: string;
  empresaId: string;
  leadId: string;
  cursoId: string;
  usuario: CuentaPrueba;
  admin: CuentaPrueba;
}

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let soltar: () => Promise<void> = () => Promise.resolve();
let superadmin: CuentaPrueba;
let a: Compania;
let b: Compania;
let cursoComun: string;
let planId: string;

/** Una compañía con empresa, persona, curso, matrícula aprobada, lead y administrador, todos con su sello. */
async function compania(tipo: 'seguros' | 'iafas', categoria: string): Promise<Compania> {
  const sello = `SELLO${randomUUID().slice(0, 8)}`;
  const { aseguradoraId, empresaId } = await crearEmpresa(bd, `Cliente ${sello} S.A.C.`);
  const { clave } = await bd.aseguradora.update({ where: { id: aseguradoraId }, data: { tipo } });
  await bd.sede.create({ data: { empresa_id: empresaId, nombre: `Sede ${sello}` } });
  const usuario = await crearCuenta(bd, { empresaId, rol: 'trabajador', nombres: sello });
  const admin = await crearCuenta(bd, { empresaId: null, aseguradoraId, rol: 'admin_aseguradora' });
  const curso = await crearCurso(bd, { categoria, titulo: `Curso ${sello}`, modulos: [1] });
  await bd.curso.update({ where: { id: curso.id }, data: { aseguradora_id: aseguradoraId } });
  for (const id of [curso.id, cursoComun]) {
    await crearMatricula(bd, {
      empresa: empresaId,
      usuario: usuario.id,
      curso: id,
      estado: 'en_curso',
    });
  }
  const lead = await bd.lead.create({
    data: {
      aseguradora_id: aseguradoraId,
      empresa_nombre: `Interesado ${sello}`,
      contacto_nombre: 'Rosa Quispe',
      email: 'rosa@prueba.pe',
      celular: '+51987654321',
      rango_trabajadores: 'r1_10',
      acepta_privacidad: true,
    },
  });
  return {
    sello,
    clave,
    aseguradoraId,
    empresaId,
    leadId: lead.id,
    cursoId: curso.id,
    usuario,
    admin,
  };
}

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  bd = clienteDuenio();
  soltar = await candadoIntegraciones(bd, 'compartido');
  const categoria = await crearCategoria(bd, 'Compañías');
  cursoComun = (
    await crearCurso(bd, { categoria, titulo: `Curso de todas ${randomUUID()}`, modulos: [1] })
  ).id;
  a = await compania('seguros', categoria);
  b = await compania('iafas', categoria);
  const plan = await bd.empresa.create({
    data: {
      aseguradora_id: b.aseguradoraId,
      tipo: 'plan_salud',
      razon_social: `Plan ${b.sello}`,
      origen: 'manual',
      estado: 'activa',
    },
  });
  planId = plan.id;
  superadmin = await crearCuenta(bd, { empresaId: null, rol: 'superadmin' });

  const modulo = await Test.createTestingModule({
    imports: [AppModule.registrar(configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS }))],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, configuracionDePrueba());
  await app.init();
  servidor = app.getHttpServer();
}, 180_000);

afterAll(async () => {
  await app.close();
  await soltar();
  await bd.$disconnect();
});

const pedir = (u: CuentaPrueba, ruta: string, marca?: string) => {
  const r = request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, u.id);
  return marca === undefined ? r : r.set('X-Marca', marca);
};

const escribir = (metodo: 'post' | 'patch', ruta: string, marca: string, cuerpo: object) =>
  request(servidor)
    [metodo](`/v1${ruta}`)
    .set(CABECERA_USUARIO_PRUEBA, superadmin.id)
    .set('X-Marca', marca)
    .send(cuerpo);

/** Todos los GET sin parámetros de ruta que la API publica. */
const listados = () =>
  Object.entries(crearDocumentoOpenApi(app).paths)
    .filter(([ruta, p]) => p.get !== undefined && !ruta.includes('{') && !ruta.includes('/me'))
    .map(([ruta]) => ruta.replace(/^\/v1/, ''));

describe('RN-ORG-02 · T-173: el superadmin trabaja con una compañía a la vez', () => {
  it('ningún listado ni total de la consola trae registros de dos compañías', async () => {
    const rutas = listados();
    expect(rutas).toEqual(
      expect.arrayContaining(['/empresas', '/usuarios', '/tablero', '/leads', '/gestion/cursos']),
    );
    const conDatos: string[] = [];
    for (const ruta of rutas) {
      for (const [propia, ajena] of [
        [a, b],
        [b, a],
      ] as const) {
        const r = await pedir(superadmin, ruta, propia.clave);
        expect(r.status, `${ruta}: ${r.text.slice(0, 200)}`).toBeLessThan(500);
        for (const dato of [
          ajena.sello,
          ajena.empresaId,
          ajena.cursoId,
          ajena.usuario.id,
          ajena.admin.id,
        ]) {
          expect(r.text.includes(dato), `${ruta} de ${propia.clave} trae ${dato}`).toBe(false);
        }
        if (r.text.includes(propia.sello)) conDatos.push(ruta);
      }
    }
    // La prueba no vale si las respuestas vinieran vacías.
    for (const ruta of [
      '/empresas',
      '/usuarios',
      '/tablero',
      '/leads',
      '/gestion/cursos',
      '/sedes',
    ]) {
      expect(
        conDatos.filter((x) => x === ruta),
        ruta,
      ).toHaveLength(2);
    }
  }, 120_000);

  it('por empresa tampoco: la de otra compañía responde 404', async () => {
    for (const ruta of [
      '/tablero',
      '/reportes/avance',
      '/reportes/cursos',
      '/calificaciones',
      '/calificaciones/resumen',
      '/certificados',
      '/usuarios',
      '/sedes',
    ]) {
      const ajena = await pedir(superadmin, `${ruta}?empresa_id=${b.empresaId}`, a.clave);
      if (ajena.status !== 404) {
        expect(ajena.status, ruta).toBe(200);
        expect(ajena.text.includes(b.sello), ruta).toBe(false);
      }
      await pedir(superadmin, `${ruta}?empresa_id=${b.empresaId}`, b.clave).expect(200);
    }
    for (const ruta of [
      `/empresas/${b.empresaId}`,
      `/usuarios/${b.usuario.id}`,
      `/leads/${b.leadId}`,
    ]) {
      await pedir(superadmin, ruta, a.clave).expect(404);
      await pedir(superadmin, ruta, b.clave).expect(200);
    }
  });

  it('un curso de todas las compañías muestra solo las matrículas de la elegida', async () => {
    for (const [propia, ajena] of [
      [a, b],
      [b, a],
    ] as const) {
      const r = await pedir(superadmin, `/cursos/${cursoComun}/matriculas`, propia.clave).expect(
        200,
      );
      expect(r.text).toContain(propia.usuario.id);
      expect(r.text).not.toContain(ajena.usuario.id);
      const lista = await pedir(superadmin, '/gestion/cursos?por_pagina=100', propia.clave);
      if (lista.status === 200) expect(lista.text).not.toContain(ajena.cursoId);
    }
  });

  it('exportar es de la compañía elegida', async () => {
    const exportar = (empresa: string) =>
      request(servidor)
        .post('/v1/calificaciones/exportaciones')
        .set(CABECERA_USUARIO_PRUEBA, superadmin.id)
        .set('X-Marca', a.clave)
        .send({ tipo: 'calificaciones_xlsx', empresa_id: empresa });
    await exportar(b.empresaId).expect(404);
    const pedida = await exportar(a.empresaId).expect(202);
    const { id } = pedida.body as { id: string };
    // El archivo se arma en segundo plano: se espera para no cerrar la base a la mitad.
    await vi.waitFor(
      async () => {
        const r = await pedir(superadmin, `/exportaciones/${id}`, a.clave);
        expect(['lista', 'error']).toContain((r.body as { estado: string }).estado);
      },
      { timeout: 20_000, interval: 200 },
    );
    const leads = await pedir(superadmin, '/leads/exportar.csv', a.clave).expect(200);
    expect(leads.text).toContain(a.sello);
    expect(leads.text).not.toContain(b.sello);
  });

  it('sin compañía, un listado con varias activas responde 422 y no una mezcla', async () => {
    for (const ruta of ['/empresas', '/tablero', '/usuarios', '/leads', '/consola/usuarios']) {
      const r = await pedir(superadmin, ruta).expect(422);
      expect(r.body).toMatchObject({
        error: { fields: [{ campo: 'marca', mensaje: MENSAJE_ELEGIR_MARCA }] },
      });
    }
    await pedir(superadmin, '/empresas', 'no-existe').expect(422);
  });

  it('para los demás roles la cabecera no amplía nada', async () => {
    for (const [propia, ajena] of [
      [a, b],
      [b, a],
    ] as const) {
      for (const ruta of ['/empresas', '/tablero']) {
        const sin = await pedir(propia.admin, ruta).expect(200);
        const con = await pedir(propia.admin, ruta, ajena.clave).expect(200);
        expect(con.text).toContain(propia.sello);
        expect(con.text).not.toContain(ajena.sello);
        expect(JSON.parse(con.text)).toEqual(JSON.parse(sin.text));
      }
      await pedir(propia.admin, `/empresas/${ajena.empresaId}`, ajena.clave).expect(404);
      await pedir(propia.admin, `/marcas/registro/${ajena.empresaId}`, ajena.clave).expect(403);
    }
  });

  it('Integraciones es común, pero los mensajes recientes son de la compañía elegida', async () => {
    const plantilla = await bd.plantillaMensaje.findFirstOrThrow({ where: { canal: 'correo' } });
    const ids: string[] = [];
    for (const x of [a, b]) {
      const envio = await bd.envioMensaje.create({
        data: {
          canal: 'correo',
          plantilla_id: plantilla.id,
          empresa_id: x.empresaId,
          usuario_id: x.usuario.id,
          destino: `${x.sello.slice(-6)}@${x.clave}.test`,
          estado: 'enviado',
        },
      });
      ids.push(envio.id);
    }
    try {
      for (const [propia, ajena] of [
        [a, b],
        [b, a],
      ] as const) {
        const r = await pedir(superadmin, '/integraciones', propia.clave).expect(200);
        expect(r.text).toContain(`@${propia.clave}.test`);
        expect(r.text).not.toContain(`@${ajena.clave}.test`);
      }
    } finally {
      await bd.envioMensaje.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it('Equipo: las cuentas de NOVIT y solo los administradores de la compañía elegida', async () => {
    for (const [propia, ajena] of [
      [a, b],
      [b, a],
    ] as const) {
      const r = await pedir(superadmin, '/consola/usuarios', propia.clave).expect(200);
      const { datos, aseguradoras } = r.body as {
        datos: { id: string; aseguradora: { id: string } | null }[];
        aseguradoras: { id: string }[];
      };
      const ids = datos.map((d) => d.id);
      expect(ids).toEqual(expect.arrayContaining([superadmin.id, propia.admin.id]));
      expect(ids).not.toContain(ajena.admin.id);
      expect(new Set(datos.flatMap((d) => d.aseguradora?.id ?? []))).toEqual(
        new Set([propia.aseguradoraId]),
      );
      expect(aseguradoras.map((x) => x.id)).toEqual([propia.aseguradoraId]);
      const alta = (aseguradora_id?: string) =>
        escribir('post', '/consola/usuarios', propia.clave, {
          tipo_documento: 'dni',
          nro_documento: String(randomInt(10_000_000, 99_999_999)),
          nombres: 'Carla',
          apellido_paterno: 'Rojas',
          email: `${randomUUID()}@prueba.pe`,
          rol: 'admin_aseguradora',
          aseguradora_id,
        });
      const nueva = await alta().expect(201);
      expect(nueva.body).toMatchObject({ usuario: { aseguradora: { id: propia.aseguradoraId } } });
      await alta(ajena.aseguradoraId).expect(422);
    }
  });

  it('no modifica por id un registro de otra compañía: 404 y nada cambia', async () => {
    const sede = await bd.sede.findFirstOrThrow({ where: { empresa_id: b.empresaId } });
    const matricula = await bd.matricula.findFirstOrThrow({ where: { usuario_id: b.usuario.id } });
    const modulo = await bd.modulo.findFirstOrThrow({ where: { curso_id: b.cursoId } });
    const leccion = await bd.leccion.findFirstOrThrow({ where: { modulo_id: modulo.id } });
    const casos = [
      ['patch', `/empresas/${b.empresaId}`, { razon_social: 'Cambiada S.A.C.' }],
      ['post', `/empresas/${b.empresaId}/suspender`, {}],
      ['patch', `/usuarios/${b.usuario.id}`, { nombres: 'Cambiado' }],
      ['post', `/usuarios/${b.usuario.id}/desactivar`, {}],
      ['post', `/consola/usuarios/${b.admin.id}/desactivar`, {}],
      ['patch', `/cursos/${b.cursoId}`, { titulo: 'Cambiado' }],
      ['patch', `/modulos/${modulo.id}`, { titulo: 'Cambiado' }],
      ['patch', `/lecciones/${leccion.id}`, { titulo: 'Cambiada' }],
      ['patch', `/leads/${b.leadId}`, { estado: 'contactado' }],
      ['patch', `/sedes/${sede.id}`, { nombre: 'Cambiada' }],
      ['post', '/sedes', { empresa_id: b.empresaId, nombre: 'Nueva' }],
      ['post', `/matriculas/${matricula.id}/intento-extra`, { motivo: 'Prueba' }],
      ['post', `/cursos/${cursoComun}/matriculas`, { usuario_ids: [b.usuario.id] }],
    ] as const;
    const foto = async () =>
      JSON.stringify([
        await bd.empresa.findUnique({ where: { id: b.empresaId } }),
        await bd.usuario.findMany({ where: { id: { in: [b.usuario.id, b.admin.id] } } }),
        await bd.curso.findUnique({ where: { id: b.cursoId } }),
        await bd.lead.findUnique({ where: { id: b.leadId } }),
        await bd.sede.findMany({ where: { empresa_id: b.empresaId } }),
        await bd.modulo.findUnique({ where: { id: modulo.id } }),
        await bd.leccion.findUnique({ where: { id: leccion.id } }),
      ]);
    const antes = await foto();
    for (const [metodo, ruta, cuerpo] of casos) {
      const r = await escribir(metodo, ruta, a.clave, cuerpo);
      expect(r.status, `${metodo} ${ruta}: ${r.text}`).toBe(404);
      expect(r.body, ruta).toMatchObject({ error: { codigo: 'NO_ENCONTRADO' } });
    }
    expect(await foto()).toBe(antes);
    // La propia y lo común sí se modifican.
    const propia = await escribir('patch', `/sedes/${sede.id}`, b.clave, {
      nombre: `Sede de ${b.sello}`,
    });
    expect(propia.status, propia.text).toBe(200);
    for (const marca of [a, b]) {
      const r = await escribir('patch', `/cursos/${cursoComun}`, marca.clave, {
        descripcion: `Curso general ${marca.sello}.`,
      });
      expect(r.status, r.text).toBe(200);
    }
  });

  it('dice de qué compañía es un registro, para que un enlace cambie a ella', async () => {
    for (const id of [b.empresaId, b.usuario.id, b.cursoId, b.leadId, b.admin.id]) {
      const r = await pedir(superadmin, `/marcas/registro/${id}`, a.clave).expect(200);
      expect(r.body).toEqual({ clave: b.clave });
    }
    const comun = await pedir(superadmin, `/marcas/registro/${cursoComun}`).expect(200);
    expect(comun.body).toEqual({ clave: null });
  });

  it('lo que crea es de la compañía elegida', async () => {
    const categoria = await crearCategoria(bd, 'Nuevos');
    const r = await request(servidor)
      .post('/v1/cursos')
      .set(CABECERA_USUARIO_PRUEBA, superadmin.id)
      .set('X-Marca', b.clave)
      .send({
        titulo: `Curso nuevo ${randomUUID()}`,
        codigo: codigoUnico(),
        categoria_id: categoria,
      })
      .expect(201);
    const { id } = r.body as { id: string };
    expect((await bd.curso.findUniqueOrThrow({ where: { id } })).aseguradora_id).toBe(
      b.aseguradoraId,
    );
  });

  it('en una marca de salud, GET /empresas separa planes y empresas cliente', async () => {
    const ids = async (tipo: string) =>
      (
        (await pedir(superadmin, `/empresas?tipo=${tipo}`, b.clave).expect(200)).body as {
          datos: { id: string; tipo: string }[];
        }
      ).datos.map((e) => [e.id, e.tipo]);
    expect(await ids('plan_salud')).toEqual([[planId, 'plan_salud']]);
    expect(await ids('cliente')).toEqual([[b.empresaId, 'cliente']]);
  });
});
