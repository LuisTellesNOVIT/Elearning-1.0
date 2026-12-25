import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashArgon2 } from '../src/acceso/criptografia.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  candadoIntegraciones,
  CABECERA_USUARIO_PRUEBA,
  configuracionDePrueba,
  tokenDesdeBase,
  correoLocalDe,
} from './utilidades.js';
import { clienteDuenio } from './datos-acceso.js';

// El correo de la plataforma es una fila única y otro archivo la cambia (CP-NOT-24): se toma el turno
// compartido para que sus correos no se desvíen mientras corren estas pruebas.
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();
beforeAll(async () => {
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
}, 900_000);
afterAll(async () => {
  await soltarIntegraciones();
});

// T-59 (#378) · P-168 (#368), aprobada por NOVIT el 16/12/2026: «Reenviar invitación» y «Copiar
// enlace» para el admin_empresa que quedó activo con PIN y sin contraseña porque se autoactivó con
// el QR antes de aceptar el enlace de «Nombrar admin» (P-163 #344, punto 7). RN-USR-05, RN-SEG-13,
// RN-SEG-12 y CP-ORG-20.

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const CLAVE = 'Consola2026';
const PIN = '482193';
const MENSAJE_SOLO_INVITADOS = 'Solo se reenvía la invitación a un usuario invitado.';
const nuevoDni = () => String(randomInt(10_000_000, 99_999_999));

describe('T-59 · Reenvío de la invitación al admin activo con PIN (P-168 #368)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let correo: CorreoLocal;
  let colas: ColasMemoria;
  const roles: Record<string, string> = {};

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
    correo = correoLocalDe(app);
    colas = app.get(SERVICIO_COLAS);
    for (const r of await bd.rol.findMany()) roles[r.clave] = r.id;
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string) => ({
    get: (ruta: string) =>
      request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId),
    post: (ruta: string, cuerpo?: object) =>
      request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
  });
  const reenviar = (quien: string, id: string, canal?: 'correo' | 'copiar') =>
    como(quien).post(`/usuarios/${id}/reenviar-invitacion`, canal === undefined ? {} : { canal });

  /**
   * Persona de Andina (o de otra empresa) como la deja la planilla: activa con PIN, o con
   * contraseña, con los roles pedidos. El admin con PIN lleva el enlace de «Nombrar admin» anulado
   * por la autoactivación con el QR (RN-SEG-13).
   */
  async function persona(o: {
    empresa?: string;
    roles: string[];
    pin?: boolean;
    clave?: boolean;
    email?: string | null;
    estado?: 'activo' | 'pre_matriculado' | 'bloqueado';
  }) {
    const email = o.email === undefined ? `pin.${randomUUID().slice(0, 8)}@example.com` : o.email;
    const u = await bd.usuario.create({
      data: {
        empresa_id: o.empresa ?? e.andina,
        tipo_documento: 'dni',
        nro_documento: nuevoDni(),
        nombres: 'Juan',
        apellido_paterno: 'Quispe',
        email,
        correo_verificado_en: email === null ? null : new Date(),
        estado: o.estado ?? 'activo',
        origen: 'emifast',
        debe_cambiar_password: false,
        pin_hash: o.pin === false ? null : await hashArgon2(PIN),
        password_hash: o.clave === true ? await hashArgon2(CLAVE) : null,
      },
    });
    await bd.usuarioRol.createMany({
      data: o.roles.map((clave) => ({ usuario_id: u.id, rol_id: roles[clave] ?? '' })),
    });
    if (o.roles.includes('admin_empresa')) {
      const ahora = new Date();
      await bd.tokenAcceso.create({
        data: {
          usuario_id: u.id,
          empresa_id: o.empresa ?? e.andina,
          tipo: 'invitacion',
          token_hash: randomUUID(),
          expira_en: new Date(ahora.getTime() + 7 * 86_400_000),
          anulado_en: ahora,
        },
      });
    }
    return u;
  }

  async function enlaceDe(email: string): Promise<string> {
    await colas.esperarVacia();
    const m = correo.enviados
      .filter((x) => x.para.includes(email))
      .reverse()
      .find((x) => /\/activar\//.test(x.texto ?? ''));
    const token = /\/activar\/([A-Za-z0-9_-]+)/.exec(m?.texto ?? '')?.[1];
    if (token === undefined) throw new Error(`No llegó la invitación a ${email}.`);
    return token;
  }

  it('RN-USR-05, P-168: el admin_empresa de la empresa reenvía por correo al admin activo con PIN; el enlace anterior queda anulado y se audita', async () => {
    const juan = await persona({ roles: ['trabajador', 'admin_empresa'] });
    const r = await reenviar(e.usuarios.adminAndina, juan.id, 'correo');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ enviada_por_correo: true });
    expect(r.body.enlace).toBeUndefined();
    const vence = new Date(r.body.expira_en as string).getTime();
    expect(Math.round((vence - Date.now()) / 86_400_000)).toBe(7);
    expect(await enlaceDe(juan.email ?? '')).not.toBe('');

    const tokens = await bd.tokenAcceso.findMany({
      where: { usuario_id: juan.id, tipo: 'invitacion' },
      orderBy: { creado_en: 'asc' },
    });
    expect(tokens).toHaveLength(2);
    expect(tokens.filter((t) => t.anulado_en === null)).toHaveLength(1);
    expect(tokens.at(-1)).toMatchObject({ anulado_en: null, emitido_por: e.usuarios.adminAndina });
    // La cuenta no cambia hasta que acepta: sigue activa y con su PIN.
    expect(await bd.usuario.findUniqueOrThrow({ where: { id: juan.id } })).toMatchObject({
      estado: 'activo',
      password_hash: null,
    });

    const auditoria = await bd.registroAuditoria.findFirstOrThrow({
      where: { accion: 'usuario.reenviar_invitacion', entidad_id: juan.id },
    });
    expect(auditoria).toMatchObject({
      usuario_id: e.usuarios.adminAndina,
      empresa_id: e.andina,
      antes: { estado: 'activo' },
      despues: expect.objectContaining({ canal: 'correo' }) as unknown,
    });

    // RN-USR-05: un reenvío por hora, como cualquier otro (429 LIMITE).
    const segundo = await reenviar(e.usuarios.adminAndina, juan.id, 'copiar');
    expect(segundo.status).toBe(429);
    expect(segundo.body.error.codigo).toBe('LIMITE');
  });

  it('RN-USR-05, P-163 punto 4: al aceptar el enlace define su contraseña, sigue activo y el PIN deja de servir', async () => {
    const juan = await persona({ roles: ['trabajador', 'admin_empresa'] });
    const r = await reenviar(e.usuarios.superadmin, juan.id, 'copiar');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const token = /\/activar\/([A-Za-z0-9_-]+)$/.exec(r.body.enlace as string)?.[1] ?? '';
    const activado = await request(servidor)
      .post('/v1/auth/activar')
      .send({ token, password: CLAVE });
    expect(activado.status, JSON.stringify(activado.body)).toBe(200);
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: juan.id } });
    expect(despues).toMatchObject({ estado: 'activo', pin_hash: null });
    expect(despues.password_hash).toMatch(/^\$argon2id\$/);
    const conPin = await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: juan.nro_documento, clave: PIN });
    expect(conPin.status).toBe(401);
    // Ya tiene contraseña: un nuevo reenvío responde 409 como a cualquier activo.
    const otra = await reenviar(e.usuarios.adminAndina, juan.id, 'copiar');
    expect(otra.status).toBe(409);
    expect(otra.body.error).toEqual({ codigo: 'CONFLICTO', mensaje: MENSAJE_SOLO_INVITADOS });
  });

  it('RN-USR-05, P-168: sigue rechazado (409 CONFLICTO) para el trabajador activo con PIN, el admin con contraseña y el admin bloqueado o pre_matriculado', async () => {
    const casos = [
      await persona({ roles: ['trabajador'] }),
      await persona({ roles: ['trabajador', 'admin_empresa'], clave: true, pin: false }),
      await persona({ roles: ['admin_empresa'], estado: 'bloqueado' }),
      await persona({ roles: ['admin_empresa'], estado: 'pre_matriculado', pin: false }),
    ];
    for (const u of casos) {
      for (const quien of [e.usuarios.adminAndina, e.usuarios.superadmin]) {
        const r = await reenviar(quien, u.id, 'copiar');
        expect(r.status, `${u.id}: ${JSON.stringify(r.body)}`).toBe(409);
        expect(r.body.error).toEqual({ codigo: 'CONFLICTO', mensaje: MENSAJE_SOLO_INVITADOS });
      }
      expect(
        await bd.tokenAcceso.count({
          where: { usuario_id: u.id, tipo: 'invitacion', anulado_en: null },
        }),
      ).toBe(0);
    }
  });

  it('P-168 punto 2, RN-ORG-02: el admin de aseguradora reenvía solo a los admins de sus empresas; otro usuario o empresa responde 404', async () => {
    const juan = await persona({ roles: ['trabajador', 'admin_empresa'] });
    const r = await reenviar(e.usuarios.adminFeSeguros, juan.id, 'copiar');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.enlace).toMatch(/\/activar\/[A-Za-z0-9_-]+$/);
    const auditoria = await bd.registroAuditoria.findFirstOrThrow({
      where: { accion: 'usuario.reenviar_invitacion', entidad_id: juan.id },
    });
    expect(auditoria.usuario_id).toBe(e.usuarios.adminFeSeguros);

    // Un trabajador de su empresa no es un admin: 404, sin revelar nada antes del 409.
    const rosa = await persona({ roles: ['trabajador'] });
    expect((await reenviar(e.usuarios.adminFeSeguros, rosa.id, 'copiar')).status).toBe(404);
    // El admin de otra aseguradora no lo ve (RN-ORG-02).
    const ana = await persona({ roles: ['admin_empresa'] });
    expect((await reenviar(e.usuarios.adminSur, ana.id, 'copiar')).status).toBe(404);
    // Un admin_empresa de otra empresa tampoco (aislamiento entre empresas, CP-SEG-09).
    const deArequipa = await persona({ empresa: e.arequipa, roles: ['admin_empresa'] });
    expect((await reenviar(e.usuarios.adminAndina, deArequipa.id, 'copiar')).status).toBe(404);
    // El trabajador y el supervisor no reenvían (RN-SEG-08).
    expect((await reenviar(e.usuarios.rosaLima, ana.id, 'copiar')).status).toBe(403);
    expect((await reenviar(e.usuarios.supervisorLima, ana.id, 'copiar')).status).toBe(403);
    for (const u of [rosa, ana, deArequipa]) {
      expect(
        await bd.tokenAcceso.count({
          where: { usuario_id: u.id, tipo: 'invitacion', anulado_en: null },
        }),
      ).toBe(0);
    }
  });

  it('P-168: GET /usuarios y el detalle de «Clientes» dicen a quién se le puede reenviar la invitación', async () => {
    const juan = await persona({ roles: ['trabajador', 'admin_empresa'], email: null });
    const carla = await persona({ roles: ['admin_empresa'], clave: true, pin: false });
    const rosa = await persona({ roles: ['trabajador'] });

    const lista = await como(e.usuarios.adminAndina).get('/usuarios?por_pagina=100&estado=activo');
    expect(lista.status).toBe(200);
    const fila = (id: string) =>
      (lista.body.datos as { id: string; puede_reenviar_invitacion: boolean }[]).find(
        (u) => u.id === id,
      );
    expect(fila(juan.id)?.puede_reenviar_invitacion).toBe(true);
    expect(fila(carla.id)?.puede_reenviar_invitacion).toBe(false);
    expect(fila(rosa.id)?.puede_reenviar_invitacion).toBe(false);

    const detalle = await como(e.usuarios.adminFeSeguros).get(`/empresas/${e.andina}`);
    expect(detalle.status).toBe(200);
    const admins = detalle.body.admins as Record<string, unknown>[];
    const admin = (id: string) => admins.find((a) => a.id === id);
    expect(admin(juan.id)).toMatchObject({ estado: 'activo', puede_reenviar_invitacion: true });
    expect(admin(carla.id)).toMatchObject({ puede_reenviar_invitacion: false });
    expect(admin(rosa.id)).toBeUndefined();
    // El hash de la contraseña nunca sale en la respuesta.
    expect(admins.every((a) => !('password_hash' in a))).toBe(true);

    // Sin correo, «Reenviar invitación» por correo responde 422; «Copiar enlace» sí sirve.
    const porCorreo = await reenviar(e.usuarios.adminFeSeguros, juan.id, 'correo');
    expect(porCorreo.status).toBe(422);
    expect((await reenviar(e.usuarios.adminFeSeguros, juan.id, 'copiar')).status).toBe(200);
  });
});
