import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { insertarEnlaceReemitido, insertarSuperadminInvitado, type PrismaClient } from '@novit/db';
import { MENSAJES_ACCESO, type RolSistema } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256, tokenAleatorio } from '../src/acceso/criptografia.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import { Notificaciones } from '../src/notificaciones/notificaciones.service.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import { candadoIntegraciones, configuracionDePrueba } from './utilidades.js';
import {
  clienteDuenio,
  crearCuenta,
  crearEmpresa,
  dniAleatorio,
  URL_PRUEBAS,
} from './datos-acceso.js';

// #306: aceptar la invitación con POST /auth/activar (RN-USR-05, RN-SEG-02, RN-SEG-13; decisión
// #115; P-152 #310) contra PostgreSQL, con la API conectada como novit_api.

type Servidor = Parameters<typeof request>[0];
interface Cuerpo {
  [k: string]: unknown;
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
const c = (r: request.Response): Cuerpo => r.body as Cuerpo;

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let correo: CorreoLocal;
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
  bd = clienteDuenio();
  const modulo = await Test.createTestingModule({
    imports: [AppModule.registrar(configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS }))],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>();
  configurarAplicacion(app, configuracionDePrueba());
  await app.init();
  servidor = app.getHttpServer();
  correo = app.get<CorreoLocal>(SERVICIO_CORREO);
}, 900_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltarIntegraciones();
});

const DIA = 86_400_000;
const CLAVE = 'Planta2026';

/** Usuario invitado, sin contraseña, como lo deja el alta (RN-USR-05). */
async function invitado(
  empresaId: string | null,
  o: { rol?: RolSistema; email?: string | null; dni?: string } = {},
) {
  const dni = o.dni ?? dniAleatorio();
  const email = o.email === undefined ? `invitado.${dni}@andina.pe` : o.email;
  const u = await bd.usuario.create({
    data: {
      empresa_id: empresaId,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres: 'Lucía',
      apellido_paterno: 'Huamán',
      email,
      debe_cambiar_password: false,
      estado: 'invitado',
      origen: 'manual',
    },
  });
  const rol = await bd.rol.findUniqueOrThrow({ where: { clave: o.rol ?? 'trabajador' } });
  await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
  return { id: u.id, dni, email };
}

/** Enlace de invitación emitido hace `haceDias` días; vence a los 7 (RN-USR-05). */
async function enlace(
  usuarioId: string,
  empresaId: string | null,
  o: { haceDias?: number; tipo?: 'invitacion' | 'recuperacion'; anulado?: boolean } = {},
) {
  const token = tokenAleatorio();
  const creado = new Date(Date.now() - (o.haceDias ?? 0) * DIA);
  const fila = await bd.tokenAcceso.create({
    data: {
      usuario_id: usuarioId,
      empresa_id: empresaId,
      tipo: o.tipo ?? 'invitacion',
      token_hash: sha256(token),
      creado_en: creado,
      expira_en: new Date(creado.getTime() + (o.tipo === 'recuperacion' ? DIA / 24 : 7 * DIA)),
      anulado_en: o.anulado === true ? new Date() : null,
    },
  });
  return { token, id: fila.id };
}

const activar = (token: string, password = CLAVE) =>
  request(servidor).post('/v1/auth/activar').send({ token, password });

const login = (identificador: string, clave = CLAVE) =>
  request(servidor).post('/v1/auth/login').send({ identificador, clave });

async function ultimoCodigo(email: string): Promise<string> {
  await app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
  const m = [...correo.enviados].reverse().find((x) => x.para.includes(email));
  const codigo = m?.texto?.match(/\b(\d{6,8})\b/)?.[1];
  if (!codigo) throw new Error(`No llegó el código a ${email}.`);
  return codigo;
}

function esVencido(r: request.Response): void {
  expect(r.status).toBe(410);
  expect(c(r).error).toMatchObject({
    codigo: 'ENLACE_VENCIDO',
    mensaje: 'Este enlace venció. Pide a tu administrador que te lo reenvíe.',
  });
}

describe('POST /auth/activar · aceptar la invitación (#306)', () => {
  let andina: Awaited<ReturnType<typeof crearEmpresa>>;

  beforeAll(async () => {
    andina = await crearEmpresa(bd, 'Empresa Andina S.A.C.');
  });

  it('CP-USR-08: el enlace emitido hace 8 días responde 410 ENLACE_VENCIDO; sigue invitado y no ingresa', async () => {
    const u = await invitado(andina.empresaId);
    const { token, id } = await enlace(u.id, andina.empresaId, { haceDias: 8 });
    esVencido(await activar(token));
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: u.id } });
    expect(despues.estado).toBe('invitado');
    expect(despues.password_hash).toBeNull();
    expect((await bd.tokenAcceso.findUniqueOrThrow({ where: { id } })).usado_en).toBeNull();
    expect((await login(u.dni)).status).toBe(401);
    expect((await login(u.email as string)).status).toBe(401);
  });

  it('RN-USR-05 y RN-SEG-13: define la contraseña, pasa a activo, marca el enlace usado y entra; el enlace no sirve dos veces', async () => {
    const u = await invitado(andina.empresaId);
    // Otro invitado de otra empresa no se toca (aislamiento entre empresas).
    const arequipa = await crearEmpresa(bd, 'Constructora Arequipa S.A.');
    const otro = await invitado(arequipa.empresaId);
    const otroEnlace = await enlace(otro.id, arequipa.empresaId);
    const { token, id } = await enlace(u.id, andina.empresaId);

    const r = await activar(token);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      token_type: 'Bearer',
      portal: 'trabajador',
      debe_cambiar_password: false,
    });
    expect(typeof c(r).access_token).toBe('string');
    const cookies = ([] as string[]).concat(r.headers['set-cookie'] ?? []).join(';');
    expect(cookies).toMatch(/novit_refresh=.+HttpOnly/i);

    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: u.id } });
    expect(despues.estado).toBe('activo');
    expect(despues.debe_cambiar_password).toBe(false);
    expect(despues.password_hash).toMatch(/^\$argon2id\$/);
    // P-152 (#310): el correo verificado sigue siendo solo de la autoactivación.
    expect(despues.correo_verificado_en).toBeNull();
    expect((await bd.tokenAcceso.findUniqueOrThrow({ where: { id } })).usado_en).not.toBeNull();

    // RN-SEG-12 (P-152): la activación y el ingreso quedan auditados.
    const auditoria = await bd.registroAuditoria.findMany({
      where: { usuario_id: u.id },
      orderBy: { creado_en: 'asc' },
    });
    expect(auditoria.map((a) => a.accion)).toEqual(['usuario.activar', 'login']);
    expect(auditoria[0]).toMatchObject({
      empresa_id: andina.empresaId,
      entidad: 'usuario',
      entidad_id: u.id,
      antes: { estado: 'invitado' },
      despues: { estado: 'activo', metodo: 'invitacion' },
    });

    esVencido(await activar(token, 'OtraClave2026'));
    expect((await login(u.dni)).status).toBe(200);
    expect((await login(u.dni, 'OtraClave2026')).status).toBe(401);

    expect((await bd.usuario.findUniqueOrThrow({ where: { id: otro.id } })).estado).toBe(
      'invitado',
    );
    expect(
      (await bd.tokenAcceso.findUniqueOrThrow({ where: { id: otroEnlace.id } })).anulado_en,
    ).toBeNull();
  });

  it('RN-SEG-04: el admin de empresa invitado recibe el desafío 2FA, sin tokens, y entra con el código', async () => {
    const u = await invitado(andina.empresaId, { rol: 'admin_empresa' });
    const { token } = await enlace(u.id, andina.empresaId);
    const r = await activar(token);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ requiere_2fa: true, canal: 'correo' });
    expect(r.body).not.toHaveProperty('access_token');
    expect(r.headers['set-cookie']).toBeUndefined();
    const codigo = await ultimoCodigo(u.email as string);
    const v = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(r).desafio_id, codigo })
      .expect(200);
    expect(v.body).toMatchObject({ portal: 'admin', debe_cambiar_password: false });
  });

  it('RN-SEG-02: la contraseña débil o igual al documento responde 422 y el enlace sigue sirviendo', async () => {
    const u = await invitado(andina.empresaId);
    const { token, id } = await enlace(u.id, andina.empresaId);
    for (const clave of ['corta1', 'solamenteletras', '12345678901', u.dni]) {
      const r = await activar(token, clave);
      expect(r.status, clave).toBe(422);
      expect(c(r).error.codigo).toBe('VALIDACION');
      expect(c(r).error.fields?.[0]).toMatchObject({
        campo: 'password',
        mensaje: MENSAJES_ACCESO.passwordDebil,
      });
    }
    expect((await bd.tokenAcceso.findUniqueOrThrow({ where: { id } })).usado_en).toBeNull();
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: u.id } })).estado).toBe('invitado');
    expect((await activar(token)).status).toBe(200);
  });

  it('RN-SEG-13: el enlace anulado por un reenvío responde 410; el último sí activa', async () => {
    const u = await invitado(andina.empresaId);
    const anterior = await enlace(u.id, andina.empresaId, { anulado: true });
    const ultimo = await enlace(u.id, andina.empresaId);
    esVencido(await activar(anterior.token));
    expect((await activar(ultimo.token)).status).toBe(200);
  });

  it('P-152: token inexistente, con otro formato o de recuperación responden el mismo 410', async () => {
    const u = await invitado(andina.empresaId);
    const recuperacion = await enlace(u.id, andina.empresaId, { tipo: 'recuperacion' });
    for (const token of [
      tokenAleatorio(),
      'abc',
      'no/es/un/token/valido/para/nada!!',
      recuperacion.token,
    ]) {
      esVencido(await activar(token));
    }
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: u.id } })).estado).toBe('invitado');
  });

  it('08 · Usuario: una cuenta que ya no está invitada (activa por QR o inactiva) responde 410', async () => {
    const activa = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const e1 = await enlace(activa.id, andina.empresaId);
    esVencido(await activar(e1.token, 'NuevaClave2026'));
    expect((await login(activa.dni, activa.password)).status).toBe(200);

    const baja = await invitado(andina.empresaId);
    const e2 = await enlace(baja.id, andina.empresaId);
    await bd.usuario.update({ where: { id: baja.id }, data: { estado: 'inactivo' } });
    esVencido(await activar(e2.token));
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: baja.id } })).estado).toBe(
      'inactivo',
    );
  });

  it('RN-SEG-13: al activarse, los demás enlaces pendientes de la persona quedan anulados', async () => {
    const u = await invitado(andina.empresaId);
    const usado = await enlace(u.id, andina.empresaId);
    // Uno emitido por otra vía que quedó pendiente (no debería pasar, pero no debe sobrevivir).
    const pendiente = await bd.tokenAcceso.create({
      data: {
        usuario_id: u.id,
        empresa_id: andina.empresaId,
        tipo: 'solicitud_aprobada',
        token_hash: sha256(tokenAleatorio()),
        expira_en: new Date(Date.now() + 7 * DIA),
      },
    });
    expect((await activar(usado.token)).status).toBe(200);
    expect(
      (await bd.tokenAcceso.findUniqueOrThrow({ where: { id: pendiente.id } })).anulado_en,
    ).not.toBeNull();
  });

  it('RN-SEG-13: dos aceptaciones a la vez con el mismo enlace: solo una activa', async () => {
    const u = await invitado(andina.empresaId);
    const { token } = await enlace(u.id, andina.empresaId);
    const [a, b] = await Promise.all([activar(token), activar(token, 'OtraClave2026')]);
    expect([a.status, b.status].sort()).toEqual([200, 410]);
  });

  it('RN-ORG-03 (P-152): empresa suspendida responde 403 sin consumir el enlace; reactivada, activa', async () => {
    const e = await crearEmpresa(bd, 'Minera Suspendida S.A.C.');
    const u = await invitado(e.empresaId);
    const { token, id } = await enlace(u.id, e.empresaId);
    await bd.empresa.update({ where: { id: e.empresaId }, data: { estado: 'suspendida' } });
    const r = await activar(token);
    expect(r.status).toBe(403);
    expect(c(r).error).toMatchObject({
      codigo: 'SIN_PERMISO',
      mensaje: MENSAJES_ACCESO.empresaSuspendida,
    });
    expect((await bd.tokenAcceso.findUniqueOrThrow({ where: { id } })).usado_en).toBeNull();
    await bd.empresa.update({ where: { id: e.empresaId }, data: { estado: 'activa' } });
    expect((await activar(token)).status).toBe(200);
  });

  it('P-152: la cuenta de una empresa dada de baja responde 410, como si el enlace no existiera', async () => {
    const e = await crearEmpresa(bd, 'Constructora de Baja S.A.C.');
    const u = await invitado(e.empresaId);
    const { token } = await enlace(u.id, e.empresaId);
    await bd.empresa.update({ where: { id: e.empresaId }, data: { estado: 'baja' } });
    esVencido(await activar(token));
  });

  it('RN-ORG-08: el admin de aseguradora invitado (sin empresa) también se activa', async () => {
    const u = await invitado(null, { rol: 'admin_aseguradora' });
    await bd.usuario.update({
      where: { id: u.id },
      data: { aseguradora_id: andina.aseguradoraId },
    });
    const { token } = await enlace(u.id, null);
    const r = await activar(token);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ requiere_2fa: true });
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: u.id } })).estado).toBe('activo');
  });

  it('RN-USR-05: el enlace del alta (POST /usuarios) abre /activar/{token} y activa la cuenta', async () => {
    const admin = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
    const puesto = await bd.puesto.create({
      data: {
        empresa_id: andina.empresaId,
        nombre: 'Operario de planta',
        nivel: 'operativo',
        alto_riesgo: false,
      },
    });
    // El admin entra con el login real y su código 2FA (RN-SEG-04).
    const desafio = await login(admin.email as string, admin.password).expect(200);
    const sesion = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({
        desafio_id: c(desafio).desafio_id,
        codigo: await ultimoCodigo(admin.email as string),
      })
      .expect(200);
    const dni = dniAleatorio();
    const alta = await request(servidor)
      .post('/v1/usuarios')
      .set('Authorization', `Bearer ${c(sesion).access_token as string}`)
      .send({
        tipo_documento: 'dni',
        nro_documento: dni,
        nombres: 'Pedro',
        apellido_paterno: 'Condori',
        celular: '987001001',
        puesto_id: puesto.id,
        sede_id: andina.sedeId,
      });
    expect(alta.status, JSON.stringify(alta.body)).toBe(201);
    const enlaceAlta = (c(alta).invitacion as { enlace: string }).enlace;
    const token = /\/activar\/([A-Za-z0-9_-]{43})$/.exec(enlaceAlta)?.[1];
    expect(token).toBeDefined();
    expect((await activar(token as string)).status).toBe(200);
    expect((await login(dni)).status).toBe(200);
  });
  it('T-46 (#313): el enlace del comando crear-superadmin abre /activar/{token} y activa al superadmin', async () => {
    // La parte del comando que escribe; la negativa ante otro superadmin se prueba en packages/db.
    const dni = dniAleatorio();
    const r0 = await bd.$transaction((tx) =>
      insertarSuperadminInvitado(tx, {
        tipo_documento: 'dni',
        nro_documento: dni,
        nombres: 'Carla',
        apellido_paterno: 'Medina',
        apellido_materno: null,
        email: `superadmin.${dni}@novit.pe`,
        web_origen: 'https://novit-learning.vercel.app',
      }),
    );
    const token = /^https:\/\/novit-learning\.vercel\.app\/activar\/([A-Za-z0-9_-]{43})$/.exec(
      r0.enlace,
    )?.[1];
    expect(token).toBe(r0.token);
    const r = await activar(r0.token);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    // RN-SEG-04 (decisión #7): el superadmin entra con su app autenticadora, sin tokens todavía.
    expect(r.body).toMatchObject({ requiere_2fa: true });
    expect(r.body).not.toHaveProperty('access_token');
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: r0.usuario_id } });
    expect(despues).toMatchObject({ estado: 'activo', empresa_id: null });
    expect(despues.password_hash).toMatch(/^\$argon2id\$/);
    esVencido(await activar(r0.token, 'OtraClave2026'));
  });

  it('P-171 (T-67 #387): el enlace reemitido por crear-superadmin --reemitir activa al superadmin y el vencido ya no sirve', async () => {
    // La parte de --reemitir que escribe; las condiciones (sin activo, un invitado, sin enlace
    // vigente) se prueban en packages/db.
    const dni = dniAleatorio();
    const hace8Dias = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const r0 = await bd.$transaction((tx) =>
      insertarSuperadminInvitado(
        tx,
        {
          tipo_documento: 'dni',
          nro_documento: dni,
          nombres: 'Carla',
          apellido_paterno: 'Medina',
          apellido_materno: null,
          email: `superadmin.${dni}@novit.pe`,
          web_origen: 'https://novit-learning.vercel.app',
        },
        hace8Dias,
      ),
    );
    esVencido(await activar(r0.token));
    const r1 = await bd.$transaction((tx) =>
      insertarEnlaceReemitido(tx, r0.usuario_id, 'https://novit-learning.vercel.app'),
    );
    expect(r1.enlace).toBe(`https://novit-learning.vercel.app/activar/${r1.token}`);
    const r = await activar(r1.token);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ requiere_2fa: true });
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: r0.usuario_id } });
    expect(despues).toMatchObject({ estado: 'activo', empresa_id: null });
    esVencido(await activar(r0.token, 'OtraClave2026'));
  });

  describe('Kit de arranque al aceptar la invitación (RN-ACT-16, P-122, P-145; HU-A14 #78, M3 de #96)', () => {
    /** Empresa con póliza vigente y enlace de activación, como la deja Emifast sin admin. */
    async function empresaConEnlace() {
      const e = await crearEmpresa(bd, 'Constructora Sur S.A.C.');
      const hoy = new Date();
      const poliza = await bd.polizaSctr.create({
        data: {
          empresa_id: e.empresaId,
          numero: `SCTR-KIT-${dniAleatorio()}`,
          vigencia_desde: new Date(hoy.getTime() - 10 * DIA),
          vigencia_hasta: new Date(hoy.getTime() + 300 * DIA),
          estado: 'vigente',
          trabajadores_planilla: 0,
        },
      });
      const codigo = `KIT${dniAleatorio()}`;
      await bd.enlaceActivacion.create({
        data: {
          empresa_id: e.empresaId,
          poliza_id: poliza.id,
          codigo,
          url: `https://escuela.prueba.pe/a/${codigo}`,
          qr_png_key: `activacion/${codigo}/qr.png`,
          activo: true,
        },
      });
      return e;
    }

    const kits = (usuarioId: string) =>
      bd.envioMensaje.findMany({
        where: { usuario_id: usuarioId, plantilla: { clave: 'kit_arranque' } },
        select: { canal: true },
      });

    it('RN-ACT-16 · CP-ACT-16: el admin que acepta su invitación recibe el Kit solo por correo, una vez', async () => {
      const e = await empresaConEnlace();
      const admin = await invitado(e.empresaId, { rol: 'admin_empresa' });
      const { token } = await enlace(admin.id, e.empresaId);
      expect((await activar(token)).status).toBe(200);
      await app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
      expect(await kits(admin.id)).toEqual([{ canal: 'correo' }]);
      expect(
        await bd.envioMensaje.count({ where: { usuario_id: admin.id, canal: 'whatsapp' } }),
      ).toBe(0);
    });

    it('RN-ACT-16: quien ya recibió el Kit al emitirse la póliza no lo recibe otra vez; el trabajador y la empresa sin enlace, nunca', async () => {
      const e = await empresaConEnlace();
      const admin = await invitado(e.empresaId, { rol: 'admin_empresa' });
      // Emifast ya le envió el Kit como invitado (avisos-emifast.ts).
      await app.get(Notificaciones).enviar({
        plantilla: 'kit_arranque',
        usuario_id: admin.id,
        empresa_id: e.empresaId,
        origen: 'aviso',
        clave_idempotencia: `kit-prueba:${admin.id}`,
        variables: {
          nombre: 'Lucía',
          empresa: 'Constructora Sur S.A.C.',
          enlace: 'https://escuela.prueba.pe/a/X',
        },
      });
      expect((await activar((await enlace(admin.id, e.empresaId)).token)).status).toBe(200);

      const trabajador = await invitado(e.empresaId);
      expect((await activar((await enlace(trabajador.id, e.empresaId)).token)).status).toBe(200);

      const sinEnlace = await crearEmpresa(bd, 'Servicios Norte S.A.C.');
      const otroAdmin = await invitado(sinEnlace.empresaId, { rol: 'admin_empresa' });
      expect((await activar((await enlace(otroAdmin.id, sinEnlace.empresaId)).token)).status).toBe(
        200,
      );

      await app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
      expect(await kits(admin.id)).toHaveLength(1);
      expect(await kits(trabajador.id)).toHaveLength(0);
      expect(await kits(otroAdmin.id)).toHaveLength(0);
    });
  });
});
