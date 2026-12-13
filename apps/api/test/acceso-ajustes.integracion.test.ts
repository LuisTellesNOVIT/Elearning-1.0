import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import request from 'supertest';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS as COLAS_APP } from '../src/infraestructura/colas/servicio-colas.js';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEMA_ENVIO } from '../src/notificaciones/notificaciones.service.js';
import { codigoTotp, hashCodigo } from '../src/acceso/criptografia.js';
import { derivarClaveCodigos } from '../src/acceso/secretos.js';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { BaseDatos } from '../src/base-datos/base-datos.js';
import { SERVICIO_COLAS, type ServicioColas } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import {
  type CuentaPrueba,
  clienteDuenio,
  crearCuenta,
  crearEmpresa,
  dniAleatorio,
  URL_PRUEBAS,
} from './datos-acceso.js';
import { candadoIntegraciones, configuracionDePrueba, JWT_SECRETO_PRUEBAS } from './utilidades.js';

// T-14 (#143): ajustes del acceso tras la revisión de calidad de la etapa 0 (comentario en #93).
// A3: empresa suspendida (RN-ORG-03, CP-ORG-03) y los menores B1, B2, B3, B5 y B6 contra
// PostgreSQL. B7 está en usuarios.integracion.test.ts y B4 en la semilla (@novit/db).

type Servidor = Parameters<typeof request>[0];
type Cuerpo = Record<string, unknown> & {
  access_token: string;
  desafio_id: string;
  registro_app: { secreto: string };
  error: { codigo: string; mensaje: string };
};
const c = (r: request.Response): Cuerpo => r.body as Cuerpo;

const SUSPENDIDA = 'Tu empresa no tiene acceso activo. Contacta a tu administrador.';

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let correo: CorreoLocal;

// HU-S04 (#75): estas pruebas cuentan con el correo activo y el token de 5 minutos y 6 dígitos.
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();
beforeAll(async () => {
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
}, 900_000);
afterAll(async () => {
  await soltarIntegraciones();
});

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  bd = clienteDuenio();
  const modulo = await Test.createTestingModule({
    imports: [AppModule.registrar(configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS }))],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>();
  configurarAplicacion(app, configuracionDePrueba());
  await app.init();
  servidor = app.getHttpServer();
  correo = app.get<CorreoLocal>(SERVICIO_CORREO);
});

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const login = (identificador: string, clave: string, extra: object = {}) =>
  request(servidor)
    .post('/v1/auth/login')
    .send({ identificador, clave, ...extra });

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const me = (token: string) => request(servidor).get('/v1/me').set(bearer(token));

function cookieDe(r: request.Response, nombre: string): string {
  const lista = ([] as string[]).concat(r.headers['set-cookie'] ?? []);
  const cookie = lista.find((x) => x.startsWith(`${nombre}=`) && !x.startsWith(`${nombre}=;`));
  return cookie?.split(';')[0] ?? '';
}

const correosA = (email: string) => correo.enviados.filter((m) => m.para.includes(email));

async function esperar(condicion: () => boolean, ms = 6_000): Promise<boolean> {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    if (condicion()) return true;
    await new Promise((r) => setTimeout(r, 30));
  }
  return condicion();
}

/** Último código enviado a `email`, cuando la cola de envíos (T-24 #193) ya lo procesó. */
async function ultimoCodigo(email: string): Promise<string> {
  await app.get<ColasMemoria>(COLAS_APP).esperarVacia();
  const m = correosA(email).at(-1);
  const codigo = m?.texto?.match(/\b(\d{6,8})\b/)?.[1];
  if (!codigo) throw new Error(`No llegó el código a ${email}.`);
  return codigo;
}

/** Ingreso completo: con el código 2FA por correo si el rol lo pide. */
async function ingresar(cuenta: CuentaPrueba): Promise<request.Response> {
  const r = await login(cuenta.dni, cuenta.password).expect(200);
  if (r.body.requiere_2fa !== true) return r;
  const email = cuenta.email ?? '';
  await esperar(() => correosA(email).length > 0);
  return request(servidor)
    .post('/v1/auth/2fa/verificar')
    .send({ desafio_id: c(r).desafio_id, codigo: await ultimoCodigo(email) })
    .expect(200);
}

/** Ejecuta `accion` justo antes de la consulta número `n` del servicio (carreras de B2). */
function antesDeLaConsulta(n: number, accion: () => Promise<unknown>): void {
  const base = app.get(BaseDatos);
  const original = base.conContexto.bind(base);
  let llamadas = 0;
  vi.spyOn(base, 'conContexto').mockImplementation(async (contexto, trabajo, opciones) => {
    llamadas += 1;
    if (llamadas === n) await accion();
    return original(contexto, trabajo, opciones);
  });
}

const suspender = (empresaId: string) =>
  bd.empresa.update({ where: { id: empresaId }, data: { estado: 'suspendida' } });
const reactivar = (empresaId: string) =>
  bd.empresa.update({ where: { id: empresaId }, data: { estado: 'activa' } });

// ── A3 · RN-ORG-03 ───────────────────────────────────────────────────────────

describe('A3 · Empresa suspendida (RN-ORG-03)', () => {
  it('CP-ORG-03: el trabajador recibe 403; el superadmin ingresa; no sale ningún mensaje; al reactivarla entra con sus datos', async () => {
    const andina = await crearEmpresa(bd, 'Empresa Andina S.A.C.');
    const norma = await crearCuenta(bd, {
      empresaId: andina.empresaId,
      rol: 'trabajador',
      nombres: 'Norma',
      password: 'Andina2026x',
    });
    const maria = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
    const antes = await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } });
    await suspender(andina.empresaId);

    // 1. El trabajador ingresa con sus credenciales correctas: 403 RN-ORG-03, sin sesión.
    const r = await login(norma.dni, norma.password).expect(403);
    expect(r.body).toEqual({ error: { codigo: 'SIN_PERMISO', mensaje: SUSPENDIDA } });
    expect(r.headers['set-cookie']).toBeUndefined();
    expect(await bd.sesionAcceso.count({ where: { usuario_id: norma.id } })).toBe(0);
    // Con correo también; y una clave errada sigue siendo el 401 genérico (no revela la empresa).
    await login(norma.email ?? '', norma.password).expect(403);
    const errada = await login(norma.dni, 'Errada2026').expect(401);
    expect(c(errada).error.mensaje).toBe('Usuario o contraseña incorrectos.');

    // 2. Un superadmin (sin empresa) ingresa con su clave y su app autenticadora.
    const sa = await crearCuenta(bd, {
      empresaId: null,
      rol: 'superadmin',
      email: `soporte.${dniAleatorio()}@novit.pe`,
    });
    const desafio = await login(sa.email ?? '', sa.password).expect(200);
    const ok = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({
        desafio_id: c(desafio).desafio_id,
        codigo: codigoTotp(c(desafio).registro_app.secreto, Math.floor(Date.now() / 30_000)),
      })
      .expect(200);
    expect(ok.body).toMatchObject({ portal: 'consola' });

    // 3. Mensajes para la empresa: recuperación y código 2FA de la admin. No sale ninguno.
    await request(servidor).post('/v1/auth/recuperar').send({ correo: norma.email }).expect(202);
    await request(servidor).post('/v1/auth/recuperar').send({ correo: maria.email }).expect(202);
    await login(maria.dni, maria.password).expect(403);
    // Los correos salen por la cola de envíos (T-24 #193): se espera a que no quede nada pendiente.
    await app.get<ColasMemoria>(COLAS_APP).esperarVacia();
    expect(correosA(norma.email ?? '')).toHaveLength(0);
    expect(correosA(maria.email ?? '')).toHaveLength(0);
    expect(await bd.codigoVerificacion.count({ where: { usuario_id: maria.id } })).toBe(0);

    // 4. Se reactiva: el trabajador ingresa y sus datos siguen completos.
    await reactivar(andina.empresaId);
    const dentro = await login(norma.dni, norma.password).expect(200);
    expect(dentro.body).toMatchObject({ portal: 'trabajador' });
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } });
    expect({ ...despues, ultimo_acceso: null, actualizado_en: null }).toEqual({
      ...antes,
      ultimo_acceso: null,
      actualizado_en: null,
    });
  });

  it('RN-ORG-03: la cuenta bloqueada de una empresa suspendida sigue respondiendo 423, sin revelar la clave', async () => {
    const e = await crearEmpresa(bd, 'Minera Suspendida S.A.');
    const pepe = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    await bd.usuario.update({
      where: { id: pepe.id },
      data: { estado: 'bloqueado', bloqueado_hasta: new Date(Date.now() + 600_000) },
    });
    await suspender(e.empresaId);
    await login(pepe.dni, pepe.password).expect(423);
  });

  it('RN-ORG-03: elegir en el selector una empresa suspendida responde 403', async () => {
    const e = await crearEmpresa(bd, 'Constructora Suspendida S.A.');
    const luis = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    await suspender(e.empresaId);
    await login(luis.dni, luis.password, { empresa_id: e.empresaId }).expect(403);
  });

  it('pregunta #146: si la clave coincide en una empresa activa y en una suspendida, entra a la activa sin mostrar la suspendida', async () => {
    const activa = await crearEmpresa(bd, 'Empresa Andina S.A.C.');
    const suspendida = await crearEmpresa(bd, 'Constructora Arequipa S.A.');
    const dni = dniAleatorio();
    const enActiva = await crearCuenta(bd, { empresaId: activa.empresaId, rol: 'trabajador', dni });
    await crearCuenta(bd, { empresaId: suspendida.empresaId, rol: 'trabajador', dni });
    await suspender(suspendida.empresaId);

    const r = await login(dni, 'Planta2026').expect(200);
    expect(r.body).not.toHaveProperty('requiere_empresa');
    const perfil = await me(c(r).access_token).expect(200);
    expect(perfil.body).toMatchObject({ id: enActiva.id });

    // Con una tercera empresa activa, el selector lista solo las activas.
    const otra = await crearEmpresa(bd, 'Servicios Cusco S.A.C.');
    await crearCuenta(bd, { empresaId: otra.empresaId, rol: 'trabajador', dni });
    const selector = await login(dni, 'Planta2026').expect(200);
    expect(selector.body).toEqual({
      requiere_empresa: true,
      empresas: [
        { id: activa.empresaId, nombre: 'Empresa Andina S.A.C.' },
        { id: otra.empresaId, nombre: 'Servicios Cusco S.A.C.' },
      ],
    });
  });
});

// ── B1 · Vigencia del token de acceso en cada solicitud ──────────────────────

describe('B1 · El token de acceso deja de valer en la siguiente solicitud', () => {
  it('RN-SEG-09: desactivar al usuario invalida su token de acceso de inmediato', async () => {
    const e = await crearEmpresa(bd);
    const ana = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const token = c(await ingresar(ana)).access_token;
    await me(token).expect(200);
    await bd.usuario.update({ where: { id: ana.id }, data: { estado: 'inactivo' } });
    const r = await me(token).expect(401);
    expect(c(r).error).toEqual({ codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' });
  });

  it('RN-SEG-08: quitarle un rol vale desde la siguiente solicitud; los roles salen de la base', async () => {
    const e = await crearEmpresa(bd);
    const maria = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'admin_empresa' });
    const token = c(await ingresar(maria)).access_token;
    await request(servidor).get('/v1/usuarios').set(bearer(token)).expect(200);

    const trabajador = await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    await bd.usuarioRol.deleteMany({ where: { usuario_id: maria.id } });
    await bd.usuarioRol.create({ data: { usuario_id: maria.id, rol_id: trabajador.id } });

    await request(servidor).get('/v1/usuarios').set(bearer(token)).expect(403);
    const perfil = await me(token).expect(200);
    expect(perfil.body).toMatchObject({ roles: ['trabajador'], alcance: 'propio' });
  });

  it('RN-SEG-09: cerrar sesión invalida el token de acceso; refrescar no invalida el anterior', async () => {
    const e = await crearEmpresa(bd);
    const pepe = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const r = await ingresar(pepe);
    const primero = c(r).access_token;
    const rotado = await request(servidor)
      .post('/v1/auth/refresh')
      .set('Cookie', cookieDe(r, 'novit_refresh'))
      .expect(200);
    const segundo = c(rotado).access_token;
    // Otra pestaña con el token de antes de rotar sigue trabajando.
    await me(primero).expect(200);
    await me(segundo).expect(200);

    // Otra sesión del mismo usuario (otro dispositivo) no se cierra con el logout de esta.
    const otro = c(await ingresar(pepe)).access_token;
    await request(servidor).post('/v1/auth/logout').set(bearer(segundo)).expect(204);
    await me(primero).expect(401);
    await me(segundo).expect(401);
    await me(otro).expect(200);

    await request(servidor).post('/v1/auth/logout?todas=true').set(bearer(otro)).expect(204);
    await me(otro).expect(401);
  });

  it('RN-ORG-03: suspender la empresa invalida los tokens de sus usuarios; el superadmin sigue', async () => {
    const e = await crearEmpresa(bd);
    const rosa = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const token = c(await ingresar(rosa)).access_token;
    await suspender(e.empresaId);
    await me(token).expect(401);
    await reactivar(e.empresaId);
    await me(token).expect(200);
  });

  it('RN-SEG-07: cambiar la contraseña invalida los tokens de las otras sesiones, no el de la actual', async () => {
    const e = await crearEmpresa(bd);
    const luz = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const actual = c(await ingresar(luz)).access_token;
    const otra = c(await ingresar(luz)).access_token;
    await request(servidor)
      .post('/v1/me/password')
      .set(bearer(actual))
      .send({ password_actual: luz.password, password_nueva: 'NuevaClave2026' })
      .expect(204);
    await me(actual).expect(200);
    await me(otra).expect(401);
  });
});

// ── B2 · El login y el 2FA no reescriben el estado ───────────────────────────

describe('B2 · El login y el 2FA solo pasan entre activo y bloqueado (08)', () => {
  const desactivar = (id: string) => () =>
    bd.usuario.update({ where: { id }, data: { estado: 'inactivo' } });

  it('08 · Usuario: una clave errada no reactiva a quien desactivaron durante la verificación', async () => {
    const e = await crearEmpresa(bd);
    const ana = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    // Consulta 1: buscar la cuenta; consulta 2: sumar el intento fallido.
    antesDeLaConsulta(2, desactivar(ana.id));
    await login(ana.dni, 'Errada2026').expect(401);
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: ana.id } });
    expect([u.estado, u.intentos_fallidos]).toEqual(['inactivo', 0]);
  });

  it('08 · Usuario: una clave correcta no reactiva ni abre sesión a quien desactivaron durante la verificación', async () => {
    const e = await crearEmpresa(bd);
    const ana = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    // Consulta 1: buscar la cuenta; consulta 2: marcar el ingreso y emitir la sesión.
    antesDeLaConsulta(2, desactivar(ana.id));
    const r = await login(ana.dni, ana.password).expect(401);
    expect(c(r).error.mensaje).toBe('Usuario o contraseña incorrectos.');
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: ana.id } });
    expect(u.estado).toBe('inactivo');
    expect(await bd.sesionAcceso.count({ where: { usuario_id: ana.id } })).toBe(0);
  });

  it('08 · Usuario: el tercer código errado no bloquea a quien ya desactivaron', async () => {
    const e = await crearEmpresa(bd);
    const maria = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'admin_empresa' });
    const r = await login(maria.dni, maria.password).expect(200);
    const enviar = () =>
      request(servidor)
        .post('/v1/auth/2fa/verificar')
        .send({ desafio_id: c(r).desafio_id, codigo: '000000' });
    await enviar().expect(401);
    await enviar().expect(401);
    // Consulta 1: el desafío; consulta 2: registrar el código errado y bloquear.
    antesDeLaConsulta(2, desactivar(maria.id));
    await enviar().expect(423);
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: maria.id } });
    expect([u.estado, u.bloqueado_hasta]).toEqual(['inactivo', null]);
  });
});

// ── B3 · Margen de gracia del refresh rotativo ───────────────────────────────

describe('B3 · Dos pestañas que refrescan a la vez no revocan las sesiones', () => {
  it('RN-SEG-09: dos refresh simultáneos con la misma cookie: uno rota, el otro responde 401 y la sesión sigue', async () => {
    const e = await crearEmpresa(bd);
    const pepe = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const r = await ingresar(pepe);
    const cookie = cookieDe(r, 'novit_refresh');
    const respuestas = await Promise.all([
      request(servidor).post('/v1/auth/refresh').set('Cookie', cookie),
      request(servidor).post('/v1/auth/refresh').set('Cookie', cookie),
    ]);
    expect(respuestas.map((x) => x.status).sort()).toEqual([200, 401]);
    const ganadora = respuestas.find((x) => x.status === 200) as request.Response;
    // Nada se revocó: el token de antes, el nuevo y la cookie nueva siguen valiendo.
    await me(c(r).access_token).expect(200);
    await me(c(ganadora).access_token).expect(200);
    await request(servidor)
      .post('/v1/auth/refresh')
      .set('Cookie', cookieDe(ganadora, 'novit_refresh'))
      .expect(200);
  });

  it('CP-SEG-12: reusar enseguida el refresh anterior responde 401, pero dentro del margen no cierra la sesión', async () => {
    const e = await crearEmpresa(bd);
    const pepe = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const viejo = cookieDe(await ingresar(pepe), 'novit_refresh');
    const nuevo = await request(servidor).post('/v1/auth/refresh').set('Cookie', viejo).expect(200);
    await request(servidor).post('/v1/auth/refresh').set('Cookie', viejo).expect(401);
    await me(c(nuevo).access_token).expect(200);
    expect(await bd.sesionAcceso.count({ where: { usuario_id: pepe.id, revocada_en: null } })).toBe(
      1,
    );
  });

  it('RN-SEG-09: pasado el margen, reusar el refresh rotado revoca todas las sesiones', async () => {
    const e = await crearEmpresa(bd);
    const pepe = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const r = await ingresar(pepe);
    const viejo = cookieDe(r, 'novit_refresh');
    const nuevo = await request(servidor).post('/v1/auth/refresh').set('Cookie', viejo).expect(200);
    await bd.sesionAcceso.updateMany({
      where: { usuario_id: pepe.id, revocada_en: { not: null } },
      data: { revocada_en: new Date(Date.now() - 31_000) },
    });
    await request(servidor).post('/v1/auth/refresh').set('Cookie', viejo).expect(401);
    await me(c(nuevo).access_token).expect(401);
    expect(await bd.sesionAcceso.count({ where: { usuario_id: pepe.id, revocada_en: null } })).toBe(
      0,
    );
  });

  it('RN-SEG-09: dentro del margen, un refresh de una sesión ya cerrada no revive nada', async () => {
    const e = await crearEmpresa(bd);
    const pepe = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const r = await ingresar(pepe);
    const viejo = cookieDe(r, 'novit_refresh');
    const nuevo = await request(servidor).post('/v1/auth/refresh').set('Cookie', viejo).expect(200);
    await request(servidor)
      .post('/v1/auth/logout')
      .set(bearer(c(nuevo).access_token))
      .expect(204);
    await request(servidor).post('/v1/auth/refresh').set('Cookie', viejo).expect(401);
    expect(await bd.sesionAcceso.count({ where: { usuario_id: pepe.id, revocada_en: null } })).toBe(
      0,
    );
  });
});

// ── B5 · Clave propia de los códigos 2FA ─────────────────────────────────────

describe('B5 · Los códigos 2FA no usan la clave de los JWT', () => {
  it('RN-SEG-05: el hash del código se calcula con la clave derivada, no con JWT_SECRETO', async () => {
    const e = await crearEmpresa(bd);
    const maria = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'admin_empresa' });
    const r = await login(maria.dni, maria.password).expect(200);
    const email = maria.email ?? '';
    await esperar(() => correosA(email).length > 0);
    const codigo = await ultimoCodigo(email);
    const desafio = await bd.codigoVerificacion.findUniqueOrThrow({
      where: { id: c(r).desafio_id },
    });
    const clave = derivarClaveCodigos(JWT_SECRETO_PRUEBAS);
    expect(clave).not.toBe(JWT_SECRETO_PRUEBAS);
    expect(desafio.codigo_hash).toBe(hashCodigo(clave, desafio.id, codigo));
    expect(desafio.codigo_hash).not.toBe(hashCodigo(JWT_SECRETO_PRUEBAS, desafio.id, codigo));
    await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: desafio.id, codigo })
      .expect(200);
  });
});

// ── B6 · El correo de recuperación se encola ─────────────────────────────────

describe('B6 · La recuperación no espera al proveedor de correo', () => {
  it('RN-SEG-14: con un proveedor que tarda 2,5 s, responde en ~1 s y el correo sale después', async () => {
    const e = await crearEmpresa(bd);
    const rosa = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const email = rosa.email ?? '';
    const enviar = correo.enviar.bind(correo);
    vi.spyOn(correo, 'enviar').mockImplementation(async (mensaje) => {
      await new Promise((r) => setTimeout(r, 2_500));
      return enviar(mensaje);
    });
    const inicio = performance.now();
    await request(servidor).post('/v1/auth/recuperar').send({ correo: email }).expect(202);
    const ms = performance.now() - inicio;
    expect(ms).toBeGreaterThanOrEqual(950);
    expect(ms).toBeLessThan(2_000);
    expect(correosA(email)).toHaveLength(0);
    expect(await esperar(() => correosA(email).length === 1)).toBe(true);
    expect(correosA(email)[0]?.texto).toMatch(/restablecer\?token=/);
  });
});

// ── #149 · El correo de recuperación se encola ya confirmado (calidad N1 de #93) ──

describe('#149 · Recuperación: se encola tras confirmar y se deshace si la cola falla', () => {
  it('RN-SEG-13 (#149): el enlace ya está confirmado cuando se encola el correo', async () => {
    const e = await crearEmpresa(bd);
    const rosa = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    const colas = app.get<ServicioColas>(SERVICIO_COLAS);
    const original = colas.encolar.bind(colas);
    let vistos = -1;
    vi.spyOn(colas, 'encolar').mockImplementation(async (t, carga, opciones) => {
      if (t === TEMA_ENVIO) {
        vistos = await bd.tokenAcceso.count({
          where: { usuario_id: rosa.id, tipo: 'recuperacion', anulado_en: null },
        });
      }
      return original(t, carga, opciones);
    });
    await request(servidor).post('/v1/auth/recuperar').send({ correo: rosa.email }).expect(202);
    expect(vistos).toBe(1);
  });

  it('RN-SEG-13 (#149): si no se puede encolar, el enlace anterior sigue vigente y el pedido no cuenta', async () => {
    const e = await crearEmpresa(bd);
    const rosa = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    await request(servidor).post('/v1/auth/recuperar').send({ correo: rosa.email }).expect(202);
    const [anterior] = await bd.tokenAcceso.findMany({
      where: { usuario_id: rosa.id, tipo: 'recuperacion' },
    });
    expect(anterior?.anulado_en).toBeNull();

    const colas = app.get<ServicioColas>(SERVICIO_COLAS);
    const original = colas.encolar.bind(colas);
    vi.spyOn(colas, 'encolar').mockImplementation((t, carga, opciones) =>
      t === TEMA_ENVIO
        ? Promise.reject(new Error('cola no disponible'))
        : original(t, carga, opciones),
    );
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    // La respuesta no cambia (RN-SEG-14): el error se registra y no se revela.
    await request(servidor).post('/v1/auth/recuperar').send({ correo: rosa.email }).expect(202);

    const tokens = await bd.tokenAcceso.findMany({
      where: { usuario_id: rosa.id, tipo: 'recuperacion' },
    });
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.id).toBe(anterior?.id);
    expect(tokens[0]?.anulado_en).toBeNull();
  });
});
