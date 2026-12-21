import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import request from 'supertest';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS as COLAS_APP } from '../src/infraestructura/colas/servicio-colas.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { codigoTotp, firmarJwt, type ReclamosAcceso } from '../src/acceso/criptografia.js';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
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
import { candadoIntegraciones, configuracionDePrueba } from './utilidades.js';

// HU-T01 (#59): acceso e inicio de sesión contra PostgreSQL 18. Corre con `pnpm test:integracion`
// y DATABASE_URL_PRUEBAS (en la CI, la base de GitHub; en local, una base temporal).

type Servidor = Parameters<typeof request>[0];

/** Cuerpo de las respuestas de acceso, tipado para las pruebas. */
interface Cuerpo {
  access_token: string;
  desafio_id: string;
  debe_cambiar_password: boolean;
  portal: string;
  registro_app: { secreto: string; otpauth_url: string; qr_svg: string };
  codigos_recuperacion: string[];
  id: string;
  error: { codigo: string; mensaje: string; fields: { campo: string; mensaje: string }[] };
}

const c = (r: request.Response): Cuerpo => r.body as Cuerpo;
const JWT = 'secreto-jwt-de-prueba-con-32-caracteres-o-mas';

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let correo: CorreoLocal;
let andina: Awaited<ReturnType<typeof crearEmpresa>>;
let arequipa: Awaited<ReturnType<typeof crearEmpresa>>;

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
  andina = await crearEmpresa(bd, 'Empresa Andina S.A.C.');
  arequipa = await crearEmpresa(bd, 'Constructora Arequipa S.A.');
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

const login = (identificador: string, clave: string, extra: object = {}, cookie?: string) => {
  const r = request(servidor)
    .post('/v1/auth/login')
    .send({ identificador, clave, ...extra });
  return cookie ? r.set('Cookie', cookie) : r;
};

/** Último código de 6 dígitos enviado a `email`. */
/** Último código de 6 dígitos enviado a `email`, cuando la cola de envíos (T-24 #193) ya lo procesó. */
async function ultimoCodigo(email: string): Promise<string> {
  await app.get<ColasMemoria>(COLAS_APP).esperarVacia();
  const m = [...correo.enviados].reverse().find((c) => c.para.includes(email));
  const codigo = m?.texto?.match(/\b(\d{6,8})\b/)?.[1];
  if (!codigo) throw new Error(`No llegó el código a ${email}.`);
  return codigo;
}

const correosA = (email: string) => correo.enviados.filter((c) => c.para.includes(email));

async function esperarCorreo(email: string, cantidad: number): Promise<void> {
  for (let i = 0; i < 100 && correosA(email).length < cantidad; i++) {
    await new Promise((r) => setTimeout(r, 30));
  }
}

function cookieDe(r: request.Response, nombre: string): string | null {
  const lista = ([] as string[]).concat(r.headers['set-cookie'] ?? []);
  const c = lista.find((x) => x.startsWith(`${nombre}=`) && !x.startsWith(`${nombre}=;`));
  return c ? (c.split(';')[0] ?? null) : null;
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Login con documento o correo (RN-SEG-01 a RN-SEG-03)', () => {
  let rosa: CuentaPrueba;

  beforeAll(async () => {
    rosa = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
  });

  it('CP-SEG-01: ingresa con DNI y contraseña, registra ultimo_acceso y la auditoría «login»', async () => {
    const r = await login(rosa.dni, rosa.password).expect(200);
    expect(r.body).toMatchObject({ token_type: 'Bearer', expira_en: 900, portal: 'trabajador' });
    expect(typeof c(r).access_token).toBe('string');
    expect(r.body).not.toHaveProperty('requiere_2fa');
    const refresh = ([] as string[]).concat(r.headers['set-cookie'] ?? []).join(';');
    expect(refresh).toMatch(/novit_refresh=.+HttpOnly/i);
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: rosa.id } });
    expect(u.ultimo_acceso).not.toBeNull();
    const auditoria = await bd.registroAuditoria.findMany({
      where: { usuario_id: rosa.id, accion: 'login' },
    });
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]?.empresa_id).toBe(andina.empresaId);

    const me = await request(servidor)
      .get('/v1/me')
      .set(bearer(c(r).access_token))
      .expect(200);
    expect(me.body).toMatchObject({
      id: rosa.id,
      roles: ['trabajador'],
      alcance: 'propio',
      portal: 'trabajador',
      empresa: { id: andina.empresaId, razon_social: 'Empresa Andina S.A.C.' },
    });
  });

  it('RN-SEG-01: también ingresa con su correo, sin importar las mayúsculas', async () => {
    await login((rosa.email ?? '').toUpperCase(), rosa.password).expect(200);
  });

  it('CP-SEG-04: correo inexistente y clave errada responden el mismo 401 genérico en tiempo similar', async () => {
    const medir = async (identificador: string) => {
      const inicio = performance.now();
      const r = await login(identificador, 'Errada2026').expect(401);
      return { ms: performance.now() - inicio, cuerpo: c(r) };
    };
    const otro = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    // Vuelve a 0 los intentos fallidos fuera de la medición: el 5.º bloquearía la cuenta (CP-SEG-03).
    const sinIntentos = () =>
      bd.usuario.update({ where: { id: otro.id }, data: { intentos_fallidos: 0 } });
    const mediana = (xs: number[]) => {
      const o = [...xs].sort((a, b) => a - b);
      return o[Math.floor(o.length / 2)] ?? 0;
    };
    // Una vuelta de calentamiento sin medir; luego muestras alternadas de cada caso, para que una
    // pausa del runner compartido de la CI no caiga toda en un solo lado (#502).
    await medir('nadie.existe@andina.pe');
    await medir(otro.email ?? '');
    await sinIntentos();
    const tiempos = { inexistente: [] as number[], errada: [] as number[] };
    for (let i = 0; i < 9; i += 1) {
      const inexistente = await medir('nadie.existe@andina.pe');
      const errada = await medir(otro.email ?? '');
      await sinIntentos();
      expect(inexistente.cuerpo).toEqual({
        error: { codigo: 'NO_AUTENTICADO', mensaje: 'Usuario o contraseña incorrectos.' },
      });
      expect(errada.cuerpo).toEqual(inexistente.cuerpo);
      tiempos.inexistente.push(inexistente.ms);
      tiempos.errada.push(errada.ms);
    }
    // Las dos verifican un hash argon2id: ninguna responde en una fracción del tiempo de la otra.
    const [a, b] = [mediana(tiempos.inexistente), mediana(tiempos.errada)];
    expect(Math.min(a, b) / Math.max(a, b)).toBeGreaterThan(0.25);
  });

  it('RN-SEG-01: valida los campos con 422 VALIDACION', async () => {
    const r = await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: '' })
      .expect(422);
    expect(c(r).error.codigo).toBe('VALIDACION');
  });

  it('CP-SEG-03: el 5.º intento fallido responde 423 y bloquea 15 minutos aunque luego acierte', async () => {
    const pedro = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    for (let i = 1; i <= 4; i++) {
      const r = await login(pedro.dni, 'Errada2026').expect(401);
      expect(c(r).error.mensaje).toBe('Usuario o contraseña incorrectos.');
    }
    const antes = Date.now();
    const quinto = await login(pedro.dni, 'Errada2026').expect(423);
    expect(c(quinto).error).toEqual({
      codigo: 'BLOQUEADO',
      mensaje: 'Demasiados intentos. Vuelve a intentar en 15 minutos.',
    });
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: pedro.id } });
    expect(u.estado).toBe('bloqueado');
    const hasta = u.bloqueado_hasta?.getTime() ?? 0;
    expect(hasta).toBeGreaterThanOrEqual(antes + 15 * 60_000 - 2_000);
    expect(hasta).toBeLessThanOrEqual(Date.now() + 15 * 60_000 + 2_000);
    await login(pedro.dni, pedro.password).expect(423);

    // 08 · Usuario: bloqueado → activo cuando pasan 15 minutos.
    await bd.usuario.update({
      where: { id: pedro.id },
      data: { bloqueado_hasta: new Date(Date.now() - 1_000) },
    });
    await login(pedro.dni, pedro.password).expect(200);
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: pedro.id } });
    expect([despues.estado, despues.intentos_fallidos, despues.bloqueado_hasta]).toEqual([
      'activo',
      0,
      null,
    ]);
  });

  it('RN-SEG-01: las cuentas invitadas, inactivas o de una empresa dada de baja no ingresan', async () => {
    const ana = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    for (const estado of ['invitado', 'inactivo', 'pre_matriculado'] as const) {
      await bd.usuario.update({ where: { id: ana.id }, data: { estado } });
      await login(ana.dni, ana.password).expect(401);
    }
    // La empresa suspendida responde 403 RN-ORG-03 (acceso-ajustes.integracion.test.ts, #143).
    const deBaja = await crearEmpresa(bd, 'Empresa de Baja S.A.');
    const luis = await crearCuenta(bd, { empresaId: deBaja.empresaId, rol: 'trabajador' });
    await bd.empresa.update({ where: { id: deBaja.empresaId }, data: { estado: 'baja' } });
    await login(luis.dni, luis.password).expect(401);
  });
});

describe('Selector de empresa (decisiones #4 y #116)', () => {
  it('RN-SEG-01: si el documento y la clave coinciden en dos empresas, pide elegir la empresa', async () => {
    const dni = dniAleatorio();
    const a = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador', dni });
    await crearCuenta(bd, { empresaId: arequipa.empresaId, rol: 'trabajador', dni });
    const r = await login(dni, 'Planta2026').expect(200);
    expect(r.body).toEqual({
      requiere_empresa: true,
      empresas: [
        { id: andina.empresaId, nombre: 'Empresa Andina S.A.C.' },
        { id: arequipa.empresaId, nombre: 'Constructora Arequipa S.A.' },
      ],
    });
    expect(r.headers['set-cookie']).toBeUndefined();
    const elegido = await login(dni, 'Planta2026', { empresa_id: andina.empresaId }).expect(200);
    const me = await request(servidor)
      .get('/v1/me')
      .set(bearer(c(elegido).access_token))
      .expect(200);
    expect(c(me).id).toBe(a.id);
  });

  it('RN-SEG-01: con el correo vale lo mismo; si la clave solo coincide en una, entra directo', async () => {
    const email = `doble.${dniAleatorio()}@contratista.pe`;
    await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador', email });
    const b = await crearCuenta(bd, {
      empresaId: arequipa.empresaId,
      rol: 'trabajador',
      email,
      password: 'Otra2026x',
    });
    const doble = await login(email, 'Planta2026').expect(200);
    expect(doble.body).toHaveProperty('access_token');
    const r = await login(email, 'Otra2026x').expect(200);
    const me = await request(servidor)
      .get('/v1/me')
      .set(bearer(c(r).access_token))
      .expect(200);
    expect(c(me).id).toBe(b.id);
    // Elegir una empresa donde la clave no coincide es un error genérico, no revela la cuenta.
    await login(email, 'Otra2026x', { empresa_id: andina.empresaId }).expect(401);
  });
});

describe('2FA (RN-SEG-04 a RN-SEG-07)', () => {
  let maria: CuentaPrueba;

  beforeAll(async () => {
    maria = await crearCuenta(bd, {
      empresaId: andina.empresaId,
      rol: 'admin_empresa',
      nombres: 'María',
      email: `m.fuentes.${dniAleatorio()}@andina.pe`,
    });
  });

  it('CP-SEG-05: el admin no recibe tokens sin el código; con el código correcto entra al Tablero', async () => {
    const r = await login(maria.email ?? '', maria.password).expect(200);
    expect(r.body).toMatchObject({ requiere_2fa: true, canal: 'correo' });
    expect(r.body).not.toHaveProperty('access_token');
    expect(r.headers['set-cookie']).toBeUndefined();
    const codigo = await ultimoCodigo(maria.email ?? '');
    const ok = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(r).desafio_id, codigo })
      .expect(200);
    expect(ok.body).toMatchObject({ token_type: 'Bearer', portal: 'admin' });
    // El código es de un solo uso.
    await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(r).desafio_id, codigo })
      .expect(401);
  });

  it('RN-SEG-04: el supervisor también necesita el código; el trabajador no', async () => {
    const sup = await crearCuenta(bd, {
      empresaId: andina.empresaId,
      rol: 'supervisor',
      sedeId: andina.sedeId,
    });
    const r = await login(sup.dni, sup.password).expect(200);
    expect(r.body).toMatchObject({ requiere_2fa: true, canal: 'correo' });
  });

  it('CP-SEG-06: un código de hace 6 minutos responde 401 y se emite uno nuevo', async () => {
    const r = await login(maria.email ?? '', maria.password).expect(200);
    const viejo = await ultimoCodigo(maria.email ?? '');
    const antes = correosA(maria.email ?? '').length;
    await bd.codigoVerificacion.update({
      where: { id: c(r).desafio_id },
      data: { expira_en: new Date(Date.now() - 60_000) },
    });
    const vencido = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(r).desafio_id, codigo: viejo })
      .expect(401);
    expect(c(vencido).error).toEqual({
      codigo: 'NO_AUTENTICADO',
      mensaje: 'El código venció. Te enviamos uno nuevo.',
    });
    await esperarCorreo(maria.email ?? '', antes + 1);
    expect(correosA(maria.email ?? '')).toHaveLength(antes + 1);
    const nuevo = await ultimoCodigo(maria.email ?? '');
    if (nuevo !== viejo) {
      await request(servidor)
        .post('/v1/auth/2fa/verificar')
        .send({ desafio_id: c(r).desafio_id, codigo: viejo })
        .expect(401);
    }
    await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(r).desafio_id, codigo: nuevo })
      .expect(200);
  });

  it('CP-SEG-07: tres códigos incorrectos bloquean 15 minutos; antes avisa los intentos que quedan', async () => {
    const jefe = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
    const r = await login(jefe.email ?? '', jefe.password).expect(200);
    const correcto = await ultimoCodigo(jefe.email ?? '');
    const errado = correcto === '000000' ? '111111' : '000000';
    const verificar = () =>
      request(servidor)
        .post('/v1/auth/2fa/verificar')
        .send({ desafio_id: c(r).desafio_id, codigo: errado });
    expect(c(await verificar().expect(401)).error.mensaje).toBe(
      'Código incorrecto. Te quedan 2 intentos.',
    );
    expect(c(await verificar().expect(401)).error.mensaje).toBe(
      'Código incorrecto. Te quedan 1 intentos.',
    );
    expect(c(await verificar().expect(423)).error).toEqual({
      codigo: 'BLOQUEADO',
      mensaje: 'Demasiados intentos. Vuelve a intentar en 15 minutos.',
    });
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: jefe.id } });
    expect(u.estado).toBe('bloqueado');
    expect((u.bloqueado_hasta?.getTime() ?? 0) - Date.now()).toBeGreaterThan(14 * 60_000);
    // El código correcto ya no sirve y la cuenta no ingresa durante el bloqueo.
    await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(r).desafio_id, codigo: correcto })
      .expect(401);
    await login(jefe.email ?? '', jefe.password).expect(423);
  });

  it('RN-SEG-06: reenviar el código, máximo 1 cada 60 segundos; solo vale el último', async () => {
    const r = await login(maria.email ?? '', maria.password).expect(200);
    const primero = await ultimoCodigo(maria.email ?? '');
    const pronto = await request(servidor)
      .post('/v1/auth/2fa/reenviar')
      .send({ desafio_id: c(r).desafio_id })
      .expect(429);
    expect(c(pronto).error.codigo).toBe('LIMITE');
    expect(Number(pronto.headers['retry-after'])).toBeGreaterThan(0);
    await bd.codigoVerificacion.update({
      where: { id: c(r).desafio_id },
      data: { expira_en: new Date(Date.now() + 4 * 60_000 - 1_000) },
    });
    await request(servidor)
      .post('/v1/auth/2fa/reenviar')
      .send({ desafio_id: c(r).desafio_id })
      .expect(200);
    const segundo = await ultimoCodigo(maria.email ?? '');
    if (segundo !== primero) {
      await request(servidor)
        .post('/v1/auth/2fa/verificar')
        .send({ desafio_id: c(r).desafio_id, codigo: primero })
        .expect(401);
    }
    await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(r).desafio_id, codigo: segundo })
      .expect(200);
  });

  it('CP-SEG-08: recordar el dispositivo evita el código 30 días; cambiar la contraseña lo revoca', async () => {
    const ana = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
    const r = await login(ana.email ?? '', ana.password).expect(200);
    const ok = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({
        desafio_id: c(r).desafio_id,
        codigo: await ultimoCodigo(ana.email ?? ''),
        recordar_dispositivo: true,
      })
      .expect(200);
    const dispositivo = cookieDe(ok, 'novit_dispositivo');
    const refresh = cookieDe(ok, 'novit_refresh');
    expect(dispositivo).not.toBeNull();
    const d = await bd.dispositivoConfiable.findFirstOrThrow({ where: { usuario_id: ana.id } });
    expect(d.expira_en.getTime() - Date.now()).toBeGreaterThan(29 * 24 * 3_600_000);

    await request(servidor)
      .post('/v1/auth/logout')
      .set(bearer(c(ok).access_token))
      .set('Cookie', refresh ?? '')
      .expect(204);
    const otraVez = await login(ana.email ?? '', ana.password, {}, dispositivo ?? '').expect(200);
    expect(otraVez.body).toHaveProperty('access_token');
    expect(otraVez.body).not.toHaveProperty('requiere_2fa');

    await request(servidor)
      .post('/v1/me/password')
      .set(bearer(c(otraVez).access_token))
      .send({ password_actual: ana.password, password_nueva: 'Nueva2026x' })
      .expect(204);
    const tras = await login(ana.email ?? '', 'Nueva2026x', {}, dispositivo ?? '').expect(200);
    expect(tras.body).toMatchObject({ requiere_2fa: true });
  });

  it('RN-SEG-04: el superadmin registra la app autenticadora y recibe 10 códigos de recuperación (decisión #7)', async () => {
    const sa = await crearCuenta(bd, {
      empresaId: null,
      rol: 'superadmin',
      email: `soporte.${dniAleatorio()}@novit.pe`,
    });
    const r = await login(sa.email ?? '', sa.password).expect(200);
    expect(r.body).toMatchObject({ requiere_2fa: true, canal: 'app' });
    const { secreto, otpauth_url, qr_svg } = c(r).registro_app as Record<string, string>;
    expect(otpauth_url).toContain(`secret=${secreto}`);
    expect(qr_svg).toContain('<svg');
    const paso = Math.floor(Date.now() / 30_000);
    const ok = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(r).desafio_id, codigo: codigoTotp(secreto ?? '', paso) })
      .expect(200);
    expect(c(ok).portal).toBe('consola');
    const codigos = c(ok).codigos_recuperacion;
    expect(codigos).toHaveLength(10);
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: sa.id } });
    expect(u.totp_secreto).not.toContain(secreto);
    expect(JSON.stringify(u.codigos_recuperacion)).not.toContain(codigos[0]);

    // Segundo ingreso: ya no hay registro; un código de recuperación sirve una sola vez.
    const segundo = await login(sa.email ?? '', sa.password).expect(200);
    expect(segundo.body).not.toHaveProperty('registro_app');
    await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(segundo).desafio_id, codigo: codigos[0] })
      .expect(200);
    const tercero = await login(sa.email ?? '', sa.password).expect(200);
    await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({ desafio_id: c(tercero).desafio_id, codigo: codigos[0] })
      .expect(401);
    await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({
        desafio_id: c(tercero).desafio_id,
        codigo: codigoTotp(secreto ?? '', Math.floor(Date.now() / 30_000)),
      })
      .expect(200);
  });
});

describe('Sesiones (RN-SEG-09)', () => {
  it('RN-SEG-09: el token de acceso vence a los 15 minutos', async () => {
    const pepe = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const r = await login(pepe.dni, pepe.password).expect(200);
    const [, cuerpo] = c(r).access_token.split('.');
    const reclamos = JSON.parse(
      Buffer.from(cuerpo ?? '', 'base64url').toString(),
    ) as ReclamosAcceso;
    expect(reclamos.exp - reclamos.iat).toBe(900);
    const vencido = firmarJwt(JWT, { ...reclamos, iat: reclamos.iat - 901, exp: reclamos.iat - 1 });
    await request(servidor).get('/v1/me').set(bearer(vencido)).expect(401);
    const falso = firmarJwt('otro-secreto-de-al-menos-32-caracteres!!', reclamos);
    await request(servidor).get('/v1/me').set(bearer(falso)).expect(401);
  });

  it('RN-SEG-09: el refresh rota; reutilizar uno ya rotado revoca todas las sesiones', async () => {
    const pepe = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const r = await login(pepe.dni, pepe.password).expect(200);
    const primero = cookieDe(r, 'novit_refresh') ?? '';
    const rotado = await request(servidor)
      .post('/v1/auth/refresh')
      .set('Cookie', primero)
      .expect(200);
    const segundo = cookieDe(rotado, 'novit_refresh') ?? '';
    expect(segundo).not.toBe(primero);
    expect(rotado.body).toHaveProperty('access_token');
    // Pasado el margen de gracia (#143, B3), reusar el refresh rotado revoca todo.
    await bd.sesionAcceso.updateMany({
      where: { usuario_id: pepe.id, revocada_en: { not: null } },
      data: { revocada_en: new Date(Date.now() - 31_000) },
    });
    await request(servidor).post('/v1/auth/refresh').set('Cookie', primero).expect(401);
    await request(servidor).post('/v1/auth/refresh').set('Cookie', segundo).expect(401);
    const vivas = await bd.sesionAcceso.count({
      where: { usuario_id: pepe.id, revocada_en: null },
    });
    expect(vivas).toBe(0);
  });

  it('RN-SEG-09: cerrar sesión revoca el refresh; logout exige sesión', async () => {
    const pepe = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const r = await login(pepe.dni, pepe.password).expect(200);
    const refresh = cookieDe(r, 'novit_refresh') ?? '';
    await request(servidor).post('/v1/auth/logout').expect(401);
    await request(servidor)
      .post('/v1/auth/logout')
      .set(bearer(c(r).access_token))
      .expect(204);
    await request(servidor).post('/v1/auth/refresh').set('Cookie', refresh).expect(401);
    await request(servidor).post('/v1/auth/refresh').expect(401);
  });

  it('RN-SEG-09: logout con ?todas=true revoca las sesiones de todos los dispositivos', async () => {
    const pepe = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const a = await login(pepe.dni, pepe.password).expect(200);
    const b = await login(pepe.dni, pepe.password).expect(200);
    await request(servidor)
      .post('/v1/auth/logout?todas=true')
      .set(bearer(c(a).access_token))
      .expect(204);
    await request(servidor)
      .post('/v1/auth/refresh')
      .set('Cookie', cookieDe(b, 'novit_refresh') ?? '')
      .expect(401);
  });
});

describe('Primer ingreso y cambio de contraseña (RN-SEG-02, decisión #8)', () => {
  it('RN-SEG-02: el primer ingreso obliga a cambiar la contraseña antes de seguir', async () => {
    const nuevo = await crearCuenta(bd, {
      empresaId: andina.empresaId,
      rol: 'trabajador',
      debeCambiar: true,
    });
    const r = await login(nuevo.dni, nuevo.password).expect(200);
    expect(c(r).debe_cambiar_password).toBe(true);
    const token = c(r).access_token;
    await request(servidor).get('/v1/me').set(bearer(token)).expect(200);

    const actualErrada = await request(servidor)
      .post('/v1/me/password')
      .set(bearer(token))
      .send({ password_actual: 'NoEs2026', password_nueva: 'Segura2026' })
      .expect(422);
    expect(c(actualErrada).error.fields).toEqual([
      {
        campo: 'password_actual',
        codigo: 'password_actual',
        mensaje: 'La contraseña actual no es correcta.',
      },
    ]);
    for (const debil of ['corta1', 'sololetras', nuevo.dni]) {
      const r2 = await request(servidor)
        .post('/v1/me/password')
        .set(bearer(token))
        .send({ password_actual: nuevo.password, password_nueva: debil })
        .expect(422);
      expect(c(r2).error.fields[0]).toMatchObject({
        campo: 'password_nueva',
        mensaje: 'La contraseña debe tener al menos 8 caracteres, con letras y números.',
      });
    }
    await request(servidor)
      .post('/v1/me/password')
      .set(bearer(token))
      .send({ password_actual: nuevo.password, password_nueva: 'Segura2026' })
      .expect(204);
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: nuevo.id } });
    expect(u.debe_cambiar_password).toBe(false);
    expect(u.password_hash).toMatch(/^\$argon2id\$/);
    const refrescado = await request(servidor)
      .post('/v1/auth/refresh')
      .set('Cookie', cookieDe(r, 'novit_refresh') ?? '')
      .expect(200);
    expect(c(refrescado).debe_cambiar_password).toBe(false);
  });
});

describe('Recuperación de contraseña (RN-SEG-13, RN-SEG-14, decisión #115)', () => {
  const tokenDe = (texto: string | undefined): string[] =>
    [...(texto ?? '').matchAll(/restablecer\?token=([A-Za-z0-9_-]+)/g)].map((m) => m[1] ?? '');

  it('RN-SEG-14: responde siempre 202 con el mismo mensaje, exista o no la cuenta', async () => {
    const mensaje =
      'Si los datos son correctos, te enviamos un enlace a tu correo. Revisa también Spam.';
    const a = await request(servidor)
      .post('/v1/auth/recuperar')
      .send({ correo: 'nadie@andina.pe' })
      .expect(202);
    expect(a.body).toEqual({ mensaje });
    const rosa = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const b = await request(servidor)
      .post('/v1/auth/recuperar')
      .send({ correo: rosa.email })
      .expect(202);
    expect(b.body).toEqual(a.body);
  });

  it('RN-SEG-14: el enlace restablece la contraseña una sola vez y revoca dispositivos y sesiones', async () => {
    const jefa = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'admin_empresa' });
    const email = jefa.email ?? '';
    // Un dispositivo recordado y una sesión abierta antes de restablecer.
    const r = await login(email, jefa.password).expect(200);
    const ok = await request(servidor)
      .post('/v1/auth/2fa/verificar')
      .send({
        desafio_id: c(r).desafio_id,
        codigo: await ultimoCodigo(email),
        recordar_dispositivo: true,
      })
      .expect(200);
    const dispositivo = cookieDe(ok, 'novit_dispositivo') ?? '';

    const previos = correosA(email).length;
    await request(servidor)
      .post('/v1/auth/recuperar')
      .send({ correo: email.toUpperCase() })
      .expect(202);
    await esperarCorreo(email, previos + 1);
    const mensaje = correosA(email).at(-1);
    expect(mensaje?.asunto).toBe('Restablece tu contraseña · Escuela de Prevención');
    const [token] = tokenDe(mensaje?.texto);
    expect(token).toHaveLength(43);
    const guardado = await bd.tokenAcceso.findFirstOrThrow({
      where: { usuario_id: jefa.id, tipo: 'recuperacion' },
    });
    expect(guardado.token_hash).not.toBe(token);
    expect(guardado.expira_en.getTime() - guardado.creado_en.getTime()).toBe(3_600_000);

    const debil = await request(servidor)
      .post('/v1/auth/restablecer')
      .send({ token, password: 'corta' })
      .expect(422);
    expect(c(debil).error.fields[0]?.mensaje).toBe(
      'La contraseña debe tener al menos 8 caracteres, con letras y números.',
    );
    await request(servidor)
      .post('/v1/auth/restablecer')
      .send({ token, password: 'Restablecida2026' })
      .expect(204);
    const usado = await request(servidor)
      .post('/v1/auth/restablecer')
      .send({ token, password: 'OtraVez2026' })
      .expect(410);
    expect(c(usado).error).toEqual({
      codigo: 'ENLACE_VENCIDO',
      mensaje: 'Este enlace venció. Pide uno nuevo.',
    });

    await request(servidor)
      .post('/v1/auth/refresh')
      .set('Cookie', cookieDe(ok, 'novit_refresh') ?? '')
      .expect(401);
    await login(email, jefa.password).expect(401);
    const tras = await login(email, 'Restablecida2026', {}, dispositivo).expect(200);
    expect(tras.body).toMatchObject({ requiere_2fa: true });
  });

  it('RN-SEG-13: solo vale el último enlace; los vencidos responden 410', async () => {
    const rosa = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const email = rosa.email ?? '';
    await request(servidor).post('/v1/auth/recuperar').send({ correo: email }).expect(202);
    await esperarCorreo(email, 1);
    await request(servidor).post('/v1/auth/recuperar').send({ correo: email }).expect(202);
    await esperarCorreo(email, 2);
    const [primero] = tokenDe(correosA(email)[0]?.texto);
    const [segundo] = tokenDe(correosA(email)[1]?.texto);
    await request(servidor)
      .post('/v1/auth/restablecer')
      .send({ token: primero, password: 'Nueva2026x' })
      .expect(410);
    await bd.tokenAcceso.updateMany({
      where: { usuario_id: rosa.id, usado_en: null, anulado_en: null },
      data: { expira_en: new Date(Date.now() - 1_000) },
    });
    await request(servidor)
      .post('/v1/auth/restablecer')
      .send({ token: segundo, password: 'Nueva2026x' })
      .expect(410);
    await request(servidor)
      .post('/v1/auth/restablecer')
      .send({ token: 'x'.repeat(43), password: 'Nueva2026x' })
      .expect(410);
  });

  it('RN-SEG-14: hasta 3 enlaces por hora por cuenta', async () => {
    const rosa = await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador' });
    const email = rosa.email ?? '';
    for (let i = 1; i <= 4; i++) {
      await request(servidor).post('/v1/auth/recuperar').send({ correo: email }).expect(202);
    }
    await esperarCorreo(email, 4);
    expect(correosA(email)).toHaveLength(3);
    expect(
      await bd.tokenAcceso.count({ where: { usuario_id: rosa.id, tipo: 'recuperacion' } }),
    ).toBe(3);
  });

  it('RN-SEG-14: si el correo está en dos empresas, el correo trae un enlace por empresa (decisión #116)', async () => {
    const email = `doble.recuperacion.${dniAleatorio()}@contratista.pe`;
    await crearCuenta(bd, { empresaId: andina.empresaId, rol: 'trabajador', email });
    await crearCuenta(bd, { empresaId: arequipa.empresaId, rol: 'trabajador', email });
    await request(servidor).post('/v1/auth/recuperar').send({ correo: email }).expect(202);
    await esperarCorreo(email, 1);
    const texto = correosA(email)[0]?.texto ?? '';
    expect(tokenDe(texto)).toHaveLength(2);
    expect(texto).toContain('Empresa Andina S.A.C.:');
    expect(texto).toContain('Constructora Arequipa S.A.:');
  });
});
