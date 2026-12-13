import { candadoIntegraciones } from './utilidades.js';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@novit/db';
import request from 'supertest';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS as COLAS_APP } from '../src/infraestructura/colas/servicio-colas.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import { type CuentaPrueba, clienteDuenio, crearCuenta, crearEmpresa } from './datos-acceso.js';
import { type AppSso, crearAppSso, ingresarConSso, type OpcionesIngresoSso } from './sso-apoyo.js';

// #139: el retorno del SSO (RN-SEG-10, #61) sigue con el inicio de sesión real de HU-T01 (#59):
// estado de la cuenta y de la empresa, selector de empresa, 2FA según RN-SEG-04 con dispositivo
// recordado (RN-SEG-07, decisión #99), tokens y auditoría. Cubre CP-SEG-14, CP-SEG-15 y CP-SEG-18
// contra PostgreSQL, con proveedores de identidad falsos (el «código» es el correo).

const WEB = 'https://escuela.prueba.pe';
const RETORNO_WEB = `${WEB}/ingresar/sso`;
const NO_REGISTRADA = 'Tu cuenta no está registrada en esta empresa.';

const sufijo = randomUUID().slice(0, 8);
const DOMINIO = `andina-${sufijo}.pe`;

let sso: AppSso;
let bd: PrismaClient;
let correo: CorreoLocal;
let andina: Awaited<ReturnType<typeof crearEmpresa>>;
let arequipa: Awaited<ReturnType<typeof crearEmpresa>>;

const correoDe = (nombre: string) => `${nombre}.${randomUUID().slice(0, 6)}@${DOMINIO}`;

/** Ida y vuelta del SSO que comprueba el estado HTTP de la vuelta. */
const ingresar = (
  proveedor: 'microsoft' | 'google',
  codigo: string,
  opciones: OpcionesIngresoSso = {},
) => ({
  expect: async (estado: number): Promise<request.Response> => {
    const r = await ingresarConSso(sso.servidor, proveedor, codigo, opciones);
    expect(r.status, JSON.stringify(r.body)).toBe(estado);
    return r;
  },
});

/** Cookies `nombre=valor` que fijó la respuesta (vacías si las borró). */
function cookiesDe(r: request.Response): Record<string, string> {
  const lista = ([] as string[]).concat(r.headers['set-cookie'] ?? []);
  return Object.fromEntries(
    lista.map((c) => {
      const [par = ''] = c.split(';');
      const igual = par.indexOf('=');
      return [par.slice(0, igual), decodeURIComponent(par.slice(igual + 1))];
    }),
  );
}

/** Destino del 302 y los datos de su fragmento. */
function destinoDe(r: request.Response): { base: string; datos: URLSearchParams } {
  const url = new URL(String(r.headers.location));
  const datos = new URLSearchParams(url.hash.slice(1));
  url.hash = '';
  return { base: url.toString(), datos };
}

/** Último código enviado a `email`, cuando la cola de envíos (T-24 #193) ya lo procesó. */
async function ultimoCodigo(email: string): Promise<string> {
  await sso.app.get<ColasMemoria>(COLAS_APP).esperarVacia();
  const m = [...correo.enviados].reverse().find((c) => c.para.includes(email));
  const codigo = /\b(\d{6,8})\b/.exec(m?.texto ?? '')?.[1];
  if (codigo === undefined) throw new Error(`No llegó código a ${email}.`);
  return codigo;
}

const usuariosDelDominio = () =>
  bd.usuario.count({ where: { email: { endsWith: `@${DOMINIO}` } } });

const sesionesDe = (usuarioId: string) =>
  bd.sesionAcceso.count({ where: { usuario_id: usuarioId } });

const refrescar = (refresh: string) =>
  request(sso.servidor).post('/v1/auth/refresh').set('cookie', `novit_refresh=${refresh}`);

async function cuenta(
  rol: 'trabajador' | 'supervisor' | 'admin_empresa',
  empresa = andina,
  email = correoDe(rol),
): Promise<CuentaPrueba & { email: string }> {
  const c = await crearCuenta(bd, {
    empresaId: empresa.empresaId,
    rol,
    sedeId: empresa.sedeId,
    email,
  });
  return { ...c, email };
}

async function conectar(empresaId: string, proveedor: 'microsoft' | 'google') {
  await bd.conexionSso.create({
    data: { empresa_id: empresaId, proveedor, dominio_permitido: DOMINIO, activa: true },
  });
}

// HU-S04 (#75): estas pruebas cuentan con el correo activo y el token de 5 minutos y 6 dígitos.
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();
beforeAll(async () => {
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
}, 900_000);
afterAll(async () => {
  await soltarIntegraciones();
});

beforeAll(async () => {
  bd = clienteDuenio();
  andina = await crearEmpresa(bd, 'Empresa Andina S.A.C.');
  arequipa = await crearEmpresa(bd, 'Constructora Arequipa S.A.');
  await conectar(andina.empresaId, 'microsoft');
  await conectar(andina.empresaId, 'google');
  sso = await crearAppSso(
    { DATABASE_URL: process.env.DATABASE_URL_PRUEBAS ?? '', WEB_ORIGEN: WEB },
    { inicioReal: true },
  );
  correo = sso.app.get<CorreoLocal>(SERVICIO_CORREO);
});

afterAll(async () => {
  await sso.app.close();
  await bd.$disconnect();
});

describe('#139 · Ingreso con SSO conectado al inicio de sesión', () => {
  it('CP-SEG-15 · RN-SEG-10: el trabajador entra a su Inicio con su cuenta existente, sin crear otra', async () => {
    const rosa = await cuenta('trabajador');
    // Solo los usuarios de este dominio: los demás archivos de prueba corren en paralelo.
    const antes = await usuariosDelDominio();

    const r = await ingresar('google', rosa.email.toUpperCase()).expect(302);

    // Vuelve a la web sin datos en la URL; el refresh queda en su cookie httpOnly (RN-SEG-09).
    expect(r.headers.location).toBe(RETORNO_WEB);
    const refresh = cookiesDe(r).novit_refresh ?? '';
    expect(refresh).not.toBe('');
    const cookie = ([] as string[])
      .concat(r.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith('novit_refresh='));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/v1\/auth/);

    // La web pide el token de acceso con el refresh: entra al portal del trabajador (Inicio).
    const tokens = await refrescar(refresh).expect(200);
    expect(tokens.body).toMatchObject({ token_type: 'Bearer', portal: 'trabajador' });
    const perfil = await request(sso.servidor)
      .get('/v1/me')
      .set('authorization', `Bearer ${(tokens.body as { access_token: string }).access_token}`)
      .expect(200);
    expect(perfil.body).toMatchObject({ id: rosa.id, portal: 'trabajador' });

    expect(await usuariosDelDominio()).toBe(antes);
    // RN-SEG-12: el ingreso queda auditado como login, con el proveedor.
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { usuario_id: rosa.id, accion: 'login' },
    });
    expect(auditoria).toMatchObject({
      empresa_id: andina.empresaId,
      entidad: 'usuario',
      despues: { metodo: 'sso', proveedor: 'google' },
    });
  });

  it('CP-SEG-14 · RN-SEG-10: dominio ajeno o usuario inexistente responden 403 y no crean usuarios', async () => {
    const antes = await usuariosDelDominio();
    for (const email of [`alguien@otraempresa-${sufijo}.pe`, `nuevo.${sufijo}@${DOMINIO}`]) {
      const r = await ingresar('microsoft', email).expect(403);
      expect(r.body).toEqual({ error: { codigo: 'SIN_PERMISO', mensaje: NO_REGISTRADA } });
      expect(cookiesDe(r).novit_refresh).toBeUndefined();
    }
    expect(await usuariosDelDominio()).toBe(antes);
    expect(
      await bd.usuario.count({ where: { email: { endsWith: `@otraempresa-${sufijo}.pe` } } }),
    ).toBe(0);
  });

  it('CP-SEG-14 · #139: en el navegador, el rechazo vuelve a la web con el código del error', async () => {
    const r = await ingresar('microsoft', `nuevo.${sufijo}@${DOMINIO}`, {
      navegador: true,
    }).expect(303);
    expect(r.headers.location).toBe(`${RETORNO_WEB}#error=SIN_PERMISO`);
    // Sin estado válido (p. ej. la persona canceló en el proveedor): NO_AUTENTICADO.
    const sinEstado = await request(sso.servidor)
      .get('/v1/auth/sso/google/retorno')
      .query({ error: 'access_denied' })
      .set('accept', 'text/html')
      .expect(303);
    expect(sinEstado.headers.location).toBe(`${RETORNO_WEB}#error=NO_AUTENTICADO`);
  });

  for (const rol of ['admin_empresa', 'supervisor'] as const) {
    it(`CP-SEG-18 · RN-SEG-04, RN-SEG-07, decisión #99: el ${rol} escribe el código después de Microsoft y la segunda vez no`, async () => {
      const maria = await cuenta(rol);

      // 1. Ingresa con Microsoft: no recibe tokens hasta escribir el código.
      const primera = await ingresar('microsoft', maria.email).expect(302);
      const { base, datos } = destinoDe(primera);
      expect(base).toBe(RETORNO_WEB);
      expect(datos.get('canal')).toBe('correo');
      const desafio = datos.get('desafio') ?? '';
      expect(desafio).toMatch(/^[0-9a-f-]{36}$/);
      expect(cookiesDe(primera).novit_refresh).toBeUndefined();
      expect(await sesionesDe(maria.id)).toBe(0);
      // El correo no viaja en la URL.
      expect(String(primera.headers.location)).not.toContain(maria.email.split('@')[0]);

      // 2. Escribe el código del correo y marca «Recordar dispositivo»: entra al Tablero.
      const verificado = await request(sso.servidor)
        .post('/v1/auth/2fa/verificar')
        .send({
          desafio_id: desafio,
          codigo: await ultimoCodigo(maria.email),
          recordar_dispositivo: true,
        })
        .expect(200);
      expect(verificado.body).toMatchObject({ portal: 'admin', token_type: 'Bearer' });
      const dispositivo = cookiesDe(verificado).novit_dispositivo ?? '';
      expect(dispositivo).not.toBe('');

      // 3. Cierra sesión y vuelve a ingresar con Microsoft desde el mismo navegador: sin código.
      await request(sso.servidor)
        .post('/v1/auth/logout')
        .set(
          'authorization',
          `Bearer ${(verificado.body as { access_token: string }).access_token}`,
        )
        .expect(204);
      const correosAntes = correo.enviados.filter((c) => c.para.includes(maria.email)).length;
      const segunda = await ingresar('microsoft', maria.email, {
        cookies: `novit_dispositivo=${dispositivo}`,
      }).expect(302);
      expect(segunda.headers.location).toBe(RETORNO_WEB);
      const refresh = cookiesDe(segunda).novit_refresh ?? '';
      expect((await refrescar(refresh).expect(200)).body).toMatchObject({ portal: 'admin' });
      expect(correo.enviados.filter((c) => c.para.includes(maria.email))).toHaveLength(
        correosAntes,
      );
    });
  }

  it('RN-SEG-07: el dispositivo recordado de otra persona no evita el código', async () => {
    const ana = await cuenta('admin_empresa');
    const jose = await cuenta('admin_empresa');
    const ida = await ingresar('microsoft', ana.email).expect(302);
    const verificado = await request(sso.servidor)
      .post('/v1/auth/2fa/verificar')
      .send({
        desafio_id: destinoDe(ida).datos.get('desafio'),
        codigo: await ultimoCodigo(ana.email),
        recordar_dispositivo: true,
      })
      .expect(200);
    const dispositivo = cookiesDe(verificado).novit_dispositivo ?? '';
    const r = await ingresar('microsoft', jose.email, {
      cookies: `novit_dispositivo=${dispositivo}`,
    }).expect(302);
    expect(destinoDe(r).datos.get('desafio')).toBeTruthy();
    expect(cookiesDe(r).novit_refresh).toBeUndefined();
  });

  it('RN-SEG-03 · RN-ORG-03: cuenta inactiva, invitada o de empresa suspendida no ingresa (403, auditado)', async () => {
    const inactiva = await cuenta('trabajador');
    await bd.usuario.update({ where: { id: inactiva.id }, data: { estado: 'inactivo' } });
    const invitada = await cuenta('trabajador');
    await bd.usuario.update({ where: { id: invitada.id }, data: { estado: 'invitado' } });
    const suspendida = await crearEmpresa(bd, 'Minera Suspendida S.A.');
    await conectar(suspendida.empresaId, 'google');
    const deSuspendida = await cuenta('trabajador', suspendida);
    await bd.empresa.update({
      where: { id: suspendida.empresaId },
      data: { estado: 'suspendida' },
    });

    for (const c of [inactiva, invitada, deSuspendida]) {
      const r = await ingresar('google', c.email).expect(403);
      expect(r.body).toEqual({ error: { codigo: 'SIN_PERMISO', mensaje: NO_REGISTRADA } });
      expect(await sesionesDe(c.id)).toBe(0);
    }
  });

  it('RN-SEG-03: la cuenta bloqueada responde 423 BLOQUEADO y no inicia sesión', async () => {
    const bloqueada = await cuenta('trabajador');
    await bd.usuario.update({
      where: { id: bloqueada.id },
      data: { estado: 'bloqueado', bloqueado_hasta: new Date(Date.now() + 10 * 60_000) },
    });
    const r = await ingresar('google', bloqueada.email).expect(423);
    expect(r.body).toMatchObject({ error: { codigo: 'BLOQUEADO' } });
    expect(await sesionesDe(bloqueada.id)).toBe(0);
    // Con el bloqueo vencido vuelve a entrar.
    await bd.usuario.update({
      where: { id: bloqueada.id },
      data: { bloqueado_hasta: new Date(Date.now() - 1000) },
    });
    await ingresar('google', bloqueada.email).expect(302);
    expect(await bd.usuario.findUnique({ where: { id: bloqueada.id } })).toMatchObject({
      estado: 'activo',
      bloqueado_hasta: null,
    });
  });

  it('decisiones #4 y #116: con cuenta en dos empresas elige la empresa y sigue con esa cuenta', async () => {
    await conectar(arequipa.empresaId, 'google');
    const email = correoDe('rosa.dos');
    const enAndina = await cuenta('trabajador', andina, email);
    const enArequipa = await cuenta('admin_empresa', arequipa, email);

    const r = await ingresar('google', email).expect(302);
    const { base, datos } = destinoDe(r);
    expect(base).toBe(RETORNO_WEB);
    expect(datos.get('proveedor')).toBe('google');
    const empresas = JSON.parse(
      Buffer.from(datos.get('empresas') ?? '', 'base64url').toString('utf8'),
    ) as { id: string; nombre: string }[];
    expect(empresas).toEqual([
      { id: andina.empresaId, nombre: 'Empresa Andina S.A.C.' },
      { id: arequipa.empresaId, nombre: 'Constructora Arequipa S.A.' },
    ]);
    expect(cookiesDe(r).novit_refresh).toBeUndefined();

    // Elige Arequipa: vuelve al proveedor con la empresa y sigue con esa cuenta (admin → código).
    const arequipaR = await ingresar('google', email, {
      empresa_id: arequipa.empresaId,
    }).expect(302);
    expect(destinoDe(arequipaR).datos.get('canal')).toBe('correo');
    const desafio = await bd.codigoVerificacion.findUniqueOrThrow({
      where: { id: destinoDe(arequipaR).datos.get('desafio') ?? '' },
    });
    expect(desafio.usuario_id).toBe(enArequipa.id);

    // Elige Andina: el trabajador entra sin código.
    const andinaR = await ingresar('google', email, {
      empresa_id: andina.empresaId,
    }).expect(302);
    const tokens = await refrescar(cookiesDe(andinaR).novit_refresh ?? '').expect(200);
    const perfil = await request(sso.servidor)
      .get('/v1/me')
      .set('authorization', `Bearer ${(tokens.body as { access_token: string }).access_token}`)
      .expect(200);
    expect(perfil.body).toMatchObject({ id: enAndina.id });
  });

  it('decisión #9: elegir una empresa donde el correo no tiene cuenta no da acceso (403)', async () => {
    const rosa = await cuenta('trabajador');
    const r = await ingresar('google', rosa.email, {
      empresa_id: arequipa.empresaId,
    }).expect(403);
    expect(r.body).toEqual({ error: { codigo: 'SIN_PERMISO', mensaje: NO_REGISTRADA } });
    expect(await sesionesDe(rosa.id)).toBe(0);
  });

  it('#139: empresa_id que no es un UUID responde 422 VALIDACION', async () => {
    const r = await request(sso.servidor)
      .get('/v1/auth/sso/google')
      .query({ empresa_id: 'andina' })
      .expect(422);
    expect(r.body).toMatchObject({
      error: { codigo: 'VALIDACION', fields: [{ campo: 'empresa_id' }] },
    });
  });

  it('#139: la cabecera x-sesion-prueba de #60 ya no inicia sesión (solo el token del login)', async () => {
    const rosa = await cuenta('admin_empresa');
    await request(sso.servidor).get('/v1/usuarios').set('x-sesion-prueba', rosa.id).expect(401);
  });
});
