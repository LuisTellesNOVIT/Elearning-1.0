import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import {
  MENSAJE_CORREO_INVALIDO,
  MENSAJE_DNI_INVALIDO,
  MENSAJE_DOCUMENTO_DUPLICADO,
  MENSAJE_LIMITE_REENVIO,
  MENSAJE_PROPIO_ACCESO,
  MENSAJE_SOLO_INVITADOS,
  MENSAJE_ULTIMO_SUPERADMIN,
} from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { codigoTotp } from '../src/acceso/criptografia.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { EquipoService, MENSAJE_ELIGE_ASEGURADORA } from '../src/usuarios/equipo.service.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  candadoIntegraciones,
  CABECERA_USUARIO_PRUEBA,
  configuracionDePrueba,
  tokenDesdeBase,
  correoLocalDe,
} from './utilidades.js';
import { claveDeMarca, clienteDuenio } from './datos-acceso.js';

// El correo de la plataforma es una fila única y otro archivo la cambia (CP-NOT-24): se toma el turno
// compartido para que sus correos no se desvíen mientras corren estas pruebas.
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();
beforeAll(async () => {
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
}, 900_000);
afterAll(async () => {
  await soltarIntegraciones();
});

// HU-S06 (#325, P-157 #321): «Equipo» de la consola contra PostgreSQL, con la RLS (#52) y la API
// conectada como novit_api. Cubre CP-USR-22 a CP-USR-25, RN-USR-01 a RN-USR-06, RN-USR-08,
// RN-SEG-04, RN-SEG-08 y RN-SEG-12.

type Servidor = Parameters<typeof request>[0];
interface Cuerpo {
  [k: string]: unknown;
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
const c = (r: request.Response): Cuerpo => r.body as Cuerpo;

const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const CLAVE = 'Consola2026';

describe('HU-S06 · Equipo de la consola (#325)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let correo: CorreoLocal;
  let colas: ColasMemoria;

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

  const nuevoDni = () => String(randomInt(10_000_000, 99_999_999));
  const correoNuevo = (nombre: string) => `${nombre}.${nuevoDni()}@example.com`;

  /** Superadmin activo nuevo, como lo deja la activación (sin empresa ni aseguradora). */
  async function superadminActivo(nombres = 'Diego'): Promise<string> {
    const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'superadmin' } });
    const u = await bd.usuario.create({
      data: {
        tipo_documento: 'dni',
        nro_documento: nuevoDni(),
        nombres,
        apellido_paterno: 'Salas',
        email: correoNuevo(nombres.toLowerCase()),
        debe_cambiar_password: false,
        estado: 'activo',
        origen: 'manual',
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
    return u.id;
  }

  const alta = (o: Record<string, unknown> = {}) => ({
    tipo_documento: 'dni',
    nro_documento: nuevoDni(),
    nombres: 'Carla',
    apellido_paterno: 'Rojas',
    apellido_materno: 'Salazar',
    email: correoNuevo('carla.rojas'),
    rol: 'admin_aseguradora',
    aseguradora_id: e.feseguros,
    ...o,
  });

  async function enlaceDe(email: string): Promise<string> {
    await colas.esperarVacia();
    const m = [...correo.enviados].reverse().find((x) => x.para.includes(email));
    const token = /\/activar\/([A-Za-z0-9_-]+)/.exec(m?.texto ?? '')?.[1];
    if (token === undefined) throw new Error(`No llegó la invitación a ${email}.`);
    return token;
  }

  async function codigoCorreo(email: string): Promise<string> {
    await colas.esperarVacia();
    const m = [...correo.enviados].reverse().find((x) => x.para.includes(email));
    const codigo = /\b(\d{6,8})\b/.exec(m?.texto ?? '')?.[1];
    if (codigo === undefined) throw new Error(`No llegó el código a ${email}.`);
    return codigo;
  }

  // ── CP-USR-22 ─────────────────────────────────────────────────────────────

  it('CP-USR-22, RN-SEG-08: admin de aseguradora, admin de empresa, supervisor y trabajador reciben 403 y no cambia nada', async () => {
    const sa = await superadminActivo();
    const invitado = await como(e.usuarios.superadmin)
      .post('/consola/usuarios', alta())
      .expect(201);
    const id = (c(invitado).usuario as { id: string }).id;
    // Conteos acotados a lo de esta prueba: otras pruebas crean usuarios en paralelo.
    const intruso = correoNuevo('intruso');
    const auditoriaAntes = await bd.registroAuditoria.count({
      where: { entidad_id: { in: [id, sa] } },
    });

    for (const actor of [
      e.usuarios.adminFeSeguros,
      e.usuarios.adminAndina,
      e.usuarios.supervisorLima,
      e.usuarios.rosaLima,
    ]) {
      const respuestas = await Promise.all([
        como(actor).get('/consola/usuarios'),
        como(actor).post('/consola/usuarios', alta({ email: intruso })),
        como(actor).post(`/consola/usuarios/${sa}/desactivar`),
        como(actor).post(`/consola/usuarios/${id}/reenviar-invitacion`),
      ]);
      for (const r of respuestas) {
        expect(r.status, actor).toBe(403);
        expect(c(r).error.codigo).toBe('SIN_PERMISO');
      }
      // El menú «Equipo» sale de la clave equipo.gestionar que trae GET /me.
      const yo = await como(actor).get('/me').expect(200);
      expect(c(yo).permisos as string[]).not.toContain('equipo.gestionar');
    }
    const yo = await como(e.usuarios.superadmin).get('/me').expect(200);
    expect(c(yo).permisos as string[]).toContain('equipo.gestionar');

    expect(await bd.usuario.count({ where: { email: intruso } })).toBe(0);
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: sa } })).estado).toBe('activo');
    expect(await bd.registroAuditoria.count({ where: { entidad_id: { in: [id, sa] } } })).toBe(
      auditoriaAntes,
    );
  });

  it('CP-USR-22: el superadmin ve solo a los admin de aseguradora y a los superadmin, con su rol y su estado', async () => {
    const r = await como(e.usuarios.superadmin)
      .get('/consola/usuarios')
      .set('X-Marca', await claveDeMarca(bd, e.feseguros))
      .expect(200);
    const datos = c(r).datos as {
      id: string;
      rol: string;
      estado: string;
      aseguradora: { id: string } | null;
      es_propio: boolean;
    }[];
    const ids = datos.map((d) => d.id);
    expect(ids).toContain(e.usuarios.adminFeSeguros);
    expect(ids).toContain(e.usuarios.superadmin);
    for (const fuera of [
      e.usuarios.adminAndina,
      e.usuarios.supervisorLima,
      e.usuarios.rosaLima,
      e.usuarios.joseArequipa,
    ]) {
      expect(ids).not.toContain(fuera);
    }
    expect(datos.every((d) => ['admin_aseguradora', 'superadmin'].includes(d.rol))).toBe(true);
    const aa = datos.find((d) => d.id === e.usuarios.adminFeSeguros);
    expect(aa).toMatchObject({ rol: 'admin_aseguradora', estado: 'activo' });
    expect(aa?.aseguradora?.id).toBe(e.feseguros);
    const propio = datos.find((d) => d.id === e.usuarios.superadmin);
    expect(propio).toMatchObject({ rol: 'superadmin', aseguradora: null, es_propio: true });
    expect((c(r).aseguradoras as { id: string }[]).map((a) => a.id)).toContain(e.feseguros);
  });

  // ── CP-USR-23 ─────────────────────────────────────────────────────────────

  it('CP-USR-23, RN-USR-05, RN-SEG-04: agrega un admin de aseguradora y un superadmin que se activan con su invitación y su 2FA', async () => {
    const carla = alta();
    const diego = alta({
      nombres: 'Diego',
      apellido_paterno: 'Salas',
      apellido_materno: null,
      email: correoNuevo('diego.salas'),
      rol: 'superadmin',
      aseguradora_id: undefined,
      celular: '987654321',
    });
    const antes = Date.now();
    const rc = await como(e.usuarios.superadmin).post('/consola/usuarios', carla).expect(201);
    const rd = await como(e.usuarios.superadmin).post('/consola/usuarios', diego).expect(201);
    expect(c(rc).invitacion).toMatchObject({ enviada_por_correo: true });
    expect(c(rc).invitacion).not.toHaveProperty('enlace');
    const vence = Date.parse((c(rc).invitacion as { expira_en: string }).expira_en);
    expect(vence - antes).toBeGreaterThan(7 * 86_400_000 - 60_000);
    expect(vence - antes).toBeLessThan(7 * 86_400_000 + 60_000);
    expect(c(rd).usuario).toMatchObject({
      rol: 'superadmin',
      estado: 'invitado',
      aseguradora: null,
    });

    const idCarla = (c(rc).usuario as { id: string }).id;
    const idDiego = (c(rd).usuario as { id: string }).id;
    const uc = await bd.usuario.findUniqueOrThrow({
      where: { id: idCarla },
      include: { roles: { include: { rol: true } } },
    });
    const ud = await bd.usuario.findUniqueOrThrow({
      where: { id: idDiego },
      include: { roles: { include: { rol: true } } },
    });
    // 03, decisión #115: sin empresa; el admin de aseguradora con su aseguradora.
    expect(uc).toMatchObject({ estado: 'invitado', empresa_id: null, aseguradora_id: e.feseguros });
    expect(uc.roles.map((r) => r.rol.clave)).toEqual(['admin_aseguradora']);
    expect(ud).toMatchObject({ estado: 'invitado', empresa_id: null, aseguradora_id: null });
    expect(ud.celular).toBe('+51987654321');
    expect(ud.roles.map((r) => r.rol.clave)).toEqual(['superadmin']);

    // RN-SEG-12: cada alta queda con quién la hizo.
    for (const id of [idCarla, idDiego]) {
      const a = await bd.registroAuditoria.findFirstOrThrow({
        where: { entidad_id: id, accion: 'usuario.crear' },
      });
      expect(a.usuario_id).toBe(e.usuarios.superadmin);
      expect(a.empresa_id).toBeNull();
    }

    // Carla acepta y entra con el código 2FA por correo (RN-SEG-04).
    const tc = await enlaceDe(carla.email);
    const ac = await request(servidor)
      .post('/v1/auth/activar')
      .send({ token: tc, password: CLAVE })
      .expect(200);
    expect(ac.body).toMatchObject({ requiere_2fa: true, canal: 'correo' });
    const vc = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(ac).desafio_id, codigo: await codigoCorreo(carla.email) })
      .expect(200);
    expect(c(vc).portal).toBe('consola');

    // Diego acepta y registra la app autenticadora (decisión #7).
    const td = await enlaceDe(diego.email);
    const ad = await request(servidor)
      .post('/v1/auth/activar')
      .send({ token: td, password: CLAVE })
      .expect(200);
    expect(ad.body).toMatchObject({ requiere_2fa: true, canal: 'app' });
    const secreto = (c(ad).registro_app as { secreto: string }).secreto;
    const vd = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({
        desafio_id: c(ad).desafio_id,
        codigo: codigoTotp(secreto, Math.floor(Date.now() / 30_000)),
      })
      .expect(200);
    expect(c(vd).portal).toBe('consola');
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: idDiego } })).estado).toBe('activo');
  });

  it('CP-USR-23, RN-USR-01 a RN-USR-04: sin correo, con DNI o celular inválidos responde 422 por campo y no crea nada', async () => {
    const sinCorreoAlta = alta({ email: '' });
    const ajeno = alta({ rol: 'admin_empresa' });
    const sinCorreo = await como(e.usuarios.superadmin)
      .post('/consola/usuarios', sinCorreoAlta)
      .expect(422);
    expect(c(sinCorreo).error.codigo).toBe('VALIDACION');
    expect(c(sinCorreo).error.fields).toContainEqual(
      expect.objectContaining({ campo: 'email', mensaje: MENSAJE_CORREO_INVALIDO }),
    );
    const varios = await como(e.usuarios.superadmin)
      .post('/consola/usuarios', alta({ nro_documento: '123', celular: '12345', email: 'no-es' }))
      .expect(422);
    const campos = (c(varios).error.fields ?? []).map((f) => f.campo).sort();
    expect(campos).toEqual(['celular', 'email', 'nro_documento']);
    expect(c(varios).error.fields).toContainEqual(
      expect.objectContaining({ campo: 'nro_documento', mensaje: MENSAJE_DNI_INVALIDO }),
    );
    const rolAjeno = await como(e.usuarios.superadmin).post('/consola/usuarios', ajeno).expect(422);
    expect(c(rolAjeno).error.codigo).toBe('VALIDACION');
    expect(
      await bd.usuario.count({
        where: {
          OR: [
            { nro_documento: sinCorreoAlta.nro_documento },
            { nro_documento: ajeno.nro_documento },
            { email: ajeno.email },
          ],
        },
      }),
    ).toBe(0);
  });

  it('P-157: con más de una aseguradora activa hay que elegirla; la indicada debe estar activa', async () => {
    // La base de pruebas tiene varias aseguradoras (cada escenario crea las suyas).
    const sin = await como(e.usuarios.superadmin)
      .post('/consola/usuarios', alta({ aseguradora_id: undefined }))
      .expect(422);
    expect(c(sin).error.fields).toContainEqual(
      expect.objectContaining({ campo: 'aseguradora_id', mensaje: MENSAJE_ELIGE_ASEGURADORA }),
    );
    await bd.aseguradora.update({
      where: { id: e.otraAseguradora },
      data: { estado: 'suspendida' },
    });
    try {
      const suspendida = await como(e.usuarios.superadmin)
        .post('/consola/usuarios', alta({ aseguradora_id: e.otraAseguradora }))
        .expect(422);
      expect(c(suspendida).error.fields?.[0]?.campo).toBe('aseguradora_id');
    } finally {
      await bd.aseguradora.update({ where: { id: e.otraAseguradora }, data: { estado: 'activa' } });
    }
  });

  it('decisiones #116 y #118: documento o correo repetidos entre las cuentas sin empresa responden 409', async () => {
    const primero = alta();
    await como(e.usuarios.superadmin).post('/consola/usuarios', primero).expect(201);
    const doc = await como(e.usuarios.superadmin)
      .post('/consola/usuarios', alta({ nro_documento: primero.nro_documento }))
      .expect(409);
    expect(c(doc).error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: MENSAJE_DOCUMENTO_DUPLICADO,
    });
    const mail = await como(e.usuarios.superadmin)
      .post('/consola/usuarios', alta({ email: primero.email.toUpperCase() }))
      .expect(409);
    expect(c(mail).error.codigo).toBe('CONFLICTO');
    // El mismo documento sí puede estar en una empresa (decisión #4).
    const trabajador = await bd.usuario.findUniqueOrThrow({ where: { id: e.usuarios.rosaLima } });
    await como(e.usuarios.superadmin)
      .post(
        '/consola/usuarios',
        alta({ nro_documento: trabajador.nro_documento, email: correoNuevo('rosa.consola') }),
      )
      .expect(201);
  });

  it('RN-USR-08, decisión #136: por /usuarios sigue respondiendo 403 asignar admin_aseguradora o superadmin', async () => {
    for (const clave of ['admin_aseguradora', 'superadmin']) {
      const r = await como(e.usuarios.superadmin).post('/usuarios', {
        empresa_id: e.andina,
        tipo_documento: 'dni',
        nro_documento: nuevoDni(),
        nombres: 'Carla',
        apellido_paterno: 'Rojas',
        email: correoNuevo('carla'),
        sede_id: e.sedes.lima,
        puesto_id: e.puestos.gerente,
        roles: [{ clave }],
      });
      expect(r.status, clave).toBe(403);
      expect(c(r).error.codigo).toBe('SIN_PERMISO');
    }
  });

  // ── CP-USR-24 ─────────────────────────────────────────────────────────────

  it('CP-USR-24, RN-USR-08: desactivarse a sí mismo responde 403 «No puedes cambiar tu propio acceso.»', async () => {
    const sa = await superadminActivo();
    const r = await como(sa).post(`/consola/usuarios/${sa}/desactivar`).expect(403);
    expect(c(r).error).toMatchObject({ codigo: 'SIN_PERMISO', mensaje: MENSAJE_PROPIO_ACCESO });
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: sa } })).estado).toBe('activo');
  });

  it('CP-USR-24, RN-USR-06: el admin de aseguradora queda inactivo, no puede ingresar y conserva su historial', async () => {
    const r = await como(e.usuarios.superadmin).post('/consola/usuarios', alta()).expect(201);
    const carla = c(r).usuario as { id: string; email: string };
    const token = await enlaceDe(carla.email);
    await request(servidor).post('/v1/auth/activar').send({ token, password: CLAVE }).expect(200);
    const historial = await bd.registroAuditoria.count({ where: { entidad_id: carla.id } });

    const d = await como(e.usuarios.superadmin)
      .post(`/consola/usuarios/${carla.id}/desactivar`)
      .expect(200);
    expect(c(d)).toMatchObject({ id: carla.id, estado: 'inactivo', rol: 'admin_aseguradora' });
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: carla.id } });
    expect(u.estado).toBe('inactivo');
    expect(u.eliminado_en).toBeNull();
    expect(
      await bd.sesionAcceso.count({ where: { usuario_id: carla.id, revocada_en: null } }),
    ).toBe(0);
    const login = await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: carla.email, clave: CLAVE });
    expect(login.status).not.toBe(200);
    // Historial conservado y la baja auditada con quién la hizo (RN-SEG-12).
    expect(await bd.registroAuditoria.count({ where: { entidad_id: carla.id } })).toBeGreaterThan(
      historial,
    );
    const baja = await bd.registroAuditoria.findFirstOrThrow({
      where: { entidad_id: carla.id, accion: 'usuario.desactivar' },
    });
    expect(baja).toMatchObject({
      usuario_id: e.usuarios.superadmin,
      antes: { estado: 'activo' },
      despues: { estado: 'inactivo', metodo: 'consola' },
    });
    // 08: inactivo → inactivo no es una transición.
    const otra = await como(e.usuarios.superadmin)
      .post(`/consola/usuarios/${carla.id}/desactivar`)
      .expect(409);
    expect(c(otra).error.codigo).toBe('TRANSICION_INVALIDA');
  });

  it('CP-USR-24, RN-USR-08: dos superadmin que se desactivan uno al otro a la vez: pasa una y la otra responde 409, o 401 si su cuenta ya quedó inactiva', async () => {
    const a = await superadminActivo('Ana');
    const b = await superadminActivo('Beto');
    // La base de pruebas tiene más superadmin (otras pruebas en paralelo): el conteo se limita a
    // estos dos para que sean «los últimos». El candado y la consulta son los reales.
    const servicio = app.get(EquipoService);
    const espia = vi.spyOn(servicio, 'otrosSuperadminsActivos').mockImplementation((tx, excepto) =>
      tx.usuario.count({
        where: { id: { in: [a, b], not: excepto }, estado: 'activo', eliminado_en: null },
      }),
    );
    try {
      const [ra, rb] = await Promise.all([
        como(a).post(`/consola/usuarios/${b}/desactivar`),
        como(b).post(`/consola/usuarios/${a}/desactivar`),
      ]);
      // Exactamente una pasa. La otra responde 409 si llega al candado, o 401 si la primera ya
      // desactivó su cuenta antes de autenticarse (aprobado por NOVIT el 21/12/2026, #463).
      const estados = [ra.status, rb.status];
      expect(estados.filter((s) => s === 200)).toHaveLength(1);
      const rechazo = ra.status === 200 ? rb : ra;
      expect([401, 409]).toContain(rechazo.status);
      if (rechazo.status === 409) {
        expect(c(rechazo).error).toMatchObject({
          codigo: 'CONFLICTO',
          mensaje: MENSAJE_ULTIMO_SUPERADMIN,
        });
      } else {
        expect(c(rechazo).error.codigo).toBe('NO_AUTENTICADO');
      }
      // RN-USR-08: queda un superadmin activo, el que hizo la desactivación que pasó.
      const ganador = ra.status === 200 ? a : b;
      const activos = await bd.usuario.findMany({
        where: { id: { in: [a, b] }, estado: 'activo' },
        select: { id: true },
      });
      expect(activos.map((u) => u.id)).toEqual([ganador]);
    } finally {
      espia.mockRestore();
    }
  });

  it('CP-USR-24, RN-USR-08: si la otra desactivación llega cuando su cuenta ya quedó inactiva, responde 401 y queda un superadmin activo', async () => {
    const a = await superadminActivo('Ana');
    const b = await superadminActivo('Beto');
    await como(a).post(`/consola/usuarios/${b}/desactivar`).expect(200);
    const tarde = await como(b).post(`/consola/usuarios/${a}/desactivar`);
    expect(tarde.status).toBe(401);
    expect(c(tarde).error.codigo).toBe('NO_AUTENTICADO');
    const activos = await bd.usuario.findMany({
      where: { id: { in: [a, b] }, estado: 'activo' },
      select: { id: true },
    });
    expect(activos.map((u) => u.id)).toEqual([a]);
  });

  it('07 §3: un id que no es admin de aseguradora ni superadmin responde 404', async () => {
    for (const id of [e.usuarios.rosaLima, e.usuarios.adminAndina, e.usuarios.supervisorLima]) {
      const d = await como(e.usuarios.superadmin).post(`/consola/usuarios/${id}/desactivar`);
      expect(d.status).toBe(404);
      expect(c(d).error.codigo).toBe('NO_ENCONTRADO');
    }
    expect(
      (await bd.usuario.findUniqueOrThrow({ where: { id: e.usuarios.rosaLima } })).estado,
    ).toBe('activo');
  });

  // ── CP-USR-25 ─────────────────────────────────────────────────────────────

  it('CP-USR-25, RN-USR-05: reenvía solo a un invitado y una vez por hora; con un trabajador, 404', async () => {
    const r = await como(e.usuarios.superadmin).post('/consola/usuarios', alta()).expect(201);
    const carla = c(r).usuario as { id: string; email: string };
    const primero = await enlaceDe(carla.email);

    const re = await como(e.usuarios.superadmin)
      .post(`/consola/usuarios/${carla.id}/reenviar-invitacion`)
      .expect(200);
    expect(c(re)).toMatchObject({ enviada_por_correo: true });
    const nuevo = await enlaceDe(carla.email);
    expect(nuevo).not.toBe(primero);
    // El anterior queda anulado y el nuevo activa.
    const viejo = await request(servidor)
      .post('/v1/auth/activar')
      .send({ token: primero, password: CLAVE });
    expect(viejo.status).toBe(410);

    const segundo = await como(e.usuarios.superadmin)
      .post(`/consola/usuarios/${carla.id}/reenviar-invitacion`)
      .expect(429);
    expect(c(segundo).error).toMatchObject({ codigo: 'LIMITE', mensaje: MENSAJE_LIMITE_REENVIO });
    expect(Number(segundo.headers['retry-after'])).toBeGreaterThan(0);

    const activo = await como(e.usuarios.superadmin)
      .post(`/consola/usuarios/${e.usuarios.adminFeSeguros}/reenviar-invitacion`)
      .expect(409);
    expect(c(activo).error).toMatchObject({ codigo: 'CONFLICTO', mensaje: MENSAJE_SOLO_INVITADOS });

    const trabajador = await como(e.usuarios.superadmin)
      .post(`/consola/usuarios/${e.usuarios.rosaLima}/reenviar-invitacion`)
      .expect(404);
    expect(c(trabajador).error.codigo).toBe('NO_ENCONTRADO');

    // RN-SEG-12: el reenvío queda auditado con quién lo hizo (solo el que pasó).
    const auditados = await bd.registroAuditoria.findMany({
      where: { entidad_id: carla.id, accion: 'usuario.reenviar_invitacion' },
    });
    expect(auditados).toHaveLength(1);
    expect(auditados[0]?.usuario_id).toBe(e.usuarios.superadmin);

    await request(servidor)
      .post('/v1/auth/activar')
      .send({ token: nuevo, password: CLAVE })
      .expect(200);
  });

  it('T-46 (#313): reemite el enlace del primer superadmin del comando si venció', async () => {
    const r = await como(e.usuarios.superadmin)
      .post('/consola/usuarios', alta({ rol: 'superadmin', aseguradora_id: undefined }))
      .expect(201);
    const sa = c(r).usuario as { id: string; email: string };
    // Como el comando: la invitación la emitió el sistema (emitido_por nulo) y ya venció.
    await bd.tokenAcceso.updateMany({
      where: { usuario_id: sa.id },
      data: { expira_en: new Date(Date.now() - 1000) },
    });
    const vencido = await enlaceDe(sa.email);
    expect(
      (await request(servidor).post('/v1/auth/activar').send({ token: vencido, password: CLAVE }))
        .status,
    ).toBe(410);
    await como(e.usuarios.superadmin)
      .post(`/consola/usuarios/${sa.id}/reenviar-invitacion`)
      .expect(200);
    const nuevo = await enlaceDe(sa.email);
    const ok = await request(servidor)
      .post('/v1/auth/activar')
      .send({ token: nuevo, password: CLAVE })
      .expect(200);
    expect(ok.body).toMatchObject({ requiere_2fa: true, canal: 'app' });
  });
});
