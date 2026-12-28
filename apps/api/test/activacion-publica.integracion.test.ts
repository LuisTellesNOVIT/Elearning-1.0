import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { diaDeLima, MENSAJES_ACTIVACION } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256, tokenAleatorio } from '../src/acceso/criptografia.js';
import { depurarVerificacionesCorreo } from '../src/activacion/publico/verificacion-correo.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import { BaseDatos } from '../src/base-datos/base-datos.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { PLANTILLAS_DE_SOLICITUD } from '../src/notificaciones/reglas-envio.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import {
  clienteDuenio,
  crearCuenta,
  crearEmpresa,
  dniAleatorio,
  URL_PRUEBAS,
} from './datos-acceso.js';
import { candadoIntegraciones, configuracionDePrueba, correoLocalDe } from './utilidades.js';

// HU-T14 (#77): activación por DNI sin sesión contra PostgreSQL, con la API conectada como
// novit_api y la RLS activa. Cada caso crea su propia empresa, póliza, enlace y trabajadores.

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
  correo = correoLocalDe(app);
}, 900_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltarIntegraciones();
});

const esperarCola = () => app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
const correosA = (email: string) => correo.enviados.filter((m) => m.para.includes(email));
async function ultimoCodigo(email: string): Promise<string> {
  await esperarCola();
  const m = [...correo.enviados].reverse().find((x) => x.para.includes(email));
  const codigo = m?.texto?.match(/\b(\d{6})\b/)?.[1];
  if (!codigo) throw new Error(`No llegó el código a ${email}.`);
  return codigo;
}
/**
 * Envíos por correo de una plantilla a un usuario. Los avisos al admin no salen de noche
 * (RN-NOT-02): se mira el envío registrado, no el correo entregado.
 */
const enviosA = (usuarioId: string, clave: string) =>
  bd.envioMensaje.findMany({ where: { usuario_id: usuarioId, plantilla: { clave } } });
const letras = (n: number) =>
  Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(0, 24)]).join('');
// Día de Lima, como la API (bug #329).
const hoy = () => diaDeLima(new Date());
const dias = (n: number) => new Date(hoy().getTime() + n * 86_400_000);

/** Comparte 4 dígitos seguidos con los PIN de prueba 274915 o 583920 (RN-ACT-07 los rechaza). */
const chocaConPin = (documento: string) =>
  ['2749', '7491', '4915', '5839', '8392', '3920'].some((x) => documento.includes(x));

/**
 * Documento al azar que no choca con los PIN de prueba. Todo documento que llega al paso del PIN
 * sale de aquí: con uno al azar, 1 de cada ~400 corridas el PIN 274915 respondía 422 (T-68 #402).
 */
function documentoSinPin(crear: () => string = dniAleatorio): string {
  for (;;) {
    const d = crear();
    if (!chocaConPin(d)) return d;
  }
}
const dniSinPin = () => documentoSinPin();

interface Escenario {
  empresaId: string;
  sedeId: string;
  aseguradoraId: string;
  codigo: string;
  enlaceId: string;
  polizaId: string;
  admin: { id: string; email: string };
}

async function escenario(nombre = 'Empresa Andina S.A.C.'): Promise<Escenario> {
  const e = await crearEmpresa(bd, nombre);
  const poliza = await bd.polizaSctr.create({
    data: {
      empresa_id: e.empresaId,
      numero: `SCTR-PR-${letras(8)}`,
      vigencia_desde: dias(-30),
      vigencia_hasta: dias(300),
      estado: 'vigente',
      trabajadores_planilla: 0,
    },
  });
  const codigo = `PR-${letras(8)}`;
  const enlace = await bd.enlaceActivacion.create({
    data: {
      empresa_id: e.empresaId,
      poliza_id: poliza.id,
      codigo,
      url: `https://escuela.prueba.pe/a/${codigo}`,
      qr_png_key: `qr/${codigo}.png`,
      activo: true,
    },
  });
  const admin = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'admin_empresa' });
  return {
    ...e,
    codigo,
    enlaceId: enlace.id,
    polizaId: poliza.id,
    admin: { id: admin.id, email: admin.email as string },
  };
}

async function trabajador(
  e: Escenario,
  o: {
    dni?: string;
    tipo?: 'dni' | 'ce' | 'pasaporte';
    materno?: string | null;
    estado?: 'pre_matriculado' | 'invitado';
    planilla?: boolean;
  } = {},
) {
  const dni = o.dni ?? dniSinPin();
  const u = await bd.usuario.create({
    data: {
      empresa_id: e.empresaId,
      sede_id: e.sedeId,
      tipo_documento: o.tipo ?? 'dni',
      nro_documento: dni,
      nombres: 'Juan Alberto',
      apellido_paterno: 'Quispe',
      apellido_materno: o.materno === undefined ? 'Mamani' : o.materno,
      estado: o.estado ?? 'pre_matriculado',
      origen: 'emifast',
      debe_cambiar_password: false,
    },
  });
  if (o.planilla !== false) {
    await bd.planillaTrabajador.create({
      data: { poliza_id: e.polizaId, usuario_id: u.id, alta_en: dias(-30) },
    });
  }
  return { id: u.id, dni };
}

/** Un celular: su cookie del dispositivo y la cookie de la activación que deja el paso 3. */
class Celular {
  private sesion: string | null = null;
  private readonly equipo = `equipo${tokenAleatorio()
    .slice(0, 20)
    .replace(/[^A-Za-z0-9]/g, 'x')}`;

  private galletas(): string {
    return [`novit_activacion_equipo=${this.equipo}`, this.sesion].filter(Boolean).join('; ');
  }

  private recordar(r: request.Response): request.Response {
    const lista = ([] as string[]).concat(r.headers['set-cookie'] ?? []);
    for (const x of lista) {
      if (x.startsWith('novit_activacion=;')) this.sesion = null;
      else if (x.startsWith('novit_activacion=')) this.sesion = x.split(';')[0] ?? null;
    }
    return r;
  }

  async get(ruta: string) {
    return this.recordar(await request(servidor).get(ruta).set('Cookie', this.galletas()));
  }

  async post(ruta: string, cuerpo: object = {}) {
    return this.recordar(
      await request(servidor).post(ruta).set('Cookie', this.galletas()).send(cuerpo),
    );
  }

  olvidarSesion(): void {
    this.sesion = null;
  }
}

const base = '/v1/public/activacion';

/** Pasos 1 a 3 hasta el correo. */
async function hastaCorreo(cel: Celular, e: Escenario, dni: string, o?: string) {
  const b = await cel.post(`${base}/${e.codigo}/buscar${o ? `?o=${o}` : ''}`, {
    tipo_documento: 'dni',
    nro_documento: dni,
  });
  expect(b.status).toBe(200);
  const desafio = c(b).desafio_id as string;
  const i = await cel.post(`${base}/${desafio}/identidad`, { segundo_apellido: 'mámani' });
  expect(i.status).toBe(200);
  return desafio;
}

async function activar(cel: Celular, e: Escenario, dni: string, email: string, o?: string) {
  const desafio = await hastaCorreo(cel, e, dni, o);
  expect((await cel.post(`${base}/${desafio}/correo`, { correo: email })).status).toBe(200);
  const codigo = await ultimoCodigo(email);
  expect((await cel.post(`${base}/${desafio}/codigo`, { codigo })).status).toBe(204);
  const r = await cel.post(`${base}/${desafio}/pin`, { pin: '274915', acepta_privacidad: true });
  expect(r.status).toBe(200);
  return { desafio, r };
}

const correoUnico = () => `juan.${letras(6).toLowerCase()}@example.com`;

describe('RN-ACT-02 · Enlace de la empresa', () => {
  it('CP-ACT-03: GET devuelve empresa, póliza, sedes y canal; 404 si no existe; 410 sin póliza vigente', async () => {
    const e = await escenario();
    const cel = new Celular();
    const r = await cel.get(`${base}/${e.codigo}?o=qr_constancia`);
    expect(r.status).toBe(200);
    expect(c(r)).toMatchObject({
      codigo: e.codigo,
      empresa: 'Empresa Andina S.A.C.',
      canal_origen: 'qr_constancia',
      logo_url: null,
      sedes: [{ id: e.sedeId, nombre: 'Planta Lima' }],
    });
    expect(String(c(r).poliza_numero)).toMatch(/^SCTR-PR-/);
    // RN-ORG-07: la pantalla se pinta con la marca de la aseguradora.
    const { aseguradora } = await bd.empresa.findUniqueOrThrow({
      where: { id: e.empresaId },
      select: { aseguradora: { select: { clave: true } } },
    });
    expect(c(r).marca).toBe(aseguradora.clave);
    expect((await cel.get(`${base}/NO-EXISTE-${letras(4)}`)).status).toBe(404);

    await bd.polizaSctr.update({ where: { id: e.polizaId }, data: { vigencia_hasta: dias(-3) } });
    const vencida = await cel.get(`${base}/${e.codigo}`);
    expect(vencida.status).toBe(410);
    expect(c(vencida).error).toMatchObject({
      codigo: 'ENLACE_VENCIDO',
      mensaje: MENSAJES_ACTIVACION.polizaNoVigente,
    });
  });

  it('CP-ORG-13: el logo de la empresa llega con una URL firmada; una ruta que no es clave no se entrega', async () => {
    const e = await escenario();
    await bd.empresa.update({
      where: { id: e.empresaId },
      data: { logo_url: `empresas/${e.empresaId}/logo.png` },
    });
    const r = await new Celular().get(`${base}/${e.codigo}`);
    expect(String(c(r).logo_url)).toContain('logo.png');
    await bd.empresa.update({ where: { id: e.empresaId }, data: { logo_url: '/marca/x.png' } });
    expect(c(await new Celular().get(`${base}/${e.codigo}`)).logo_url).toBeNull();
  });
});

describe('RN-ACT-03 · Búsqueda por documento', () => {
  it('CP-ACT-26: no revela datos, tarda lo mismo y la búsqueda 11 responde 429', async () => {
    const e = await escenario();
    const otra = await escenario('Constructora Arequipa S.A.');
    const juan = await trabajador(e);
    const activo = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    await bd.planillaTrabajador.create({
      data: { poliza_id: e.polizaId, usuario_id: activo.id, alta_en: dias(-30) },
    });
    const deOtra = await trabajador(otra);
    const cel = new Celular();
    const buscar = async (dni: string) => {
      const t = Date.now();
      const r = await cel.post(`${base}/${e.codigo}/buscar`, {
        tipo_documento: 'dni',
        nro_documento: dni,
      });
      return { r, ms: Date.now() - t };
    };
    const enc = await buscar(juan.dni);
    const ya = await buscar(activo.dni);
    const fuera = await buscar(dniAleatorio());
    const otraEmpresa = await buscar(deOtra.dni);
    expect(c(enc.r)).toMatchObject({
      resultado: 'encontrado',
      nombre_enmascarado: 'JUAN A. Q. M.',
    });
    expect(c(ya.r)).toEqual({ resultado: 'ya_activo' });
    expect(c(fuera.r)).toEqual({ resultado: 'no_en_planilla' });
    expect(c(otraEmpresa.r)).toEqual(c(fuera.r));
    for (const x of [enc, ya, fuera, otraEmpresa]) {
      expect(x.ms).toBeGreaterThanOrEqual(790);
      expect(JSON.stringify(x.r.body)).not.toMatch(/Mamani|Quispe|Alberto/);
    }
    for (let i = 5; i <= 10; i++) expect((await buscar(dniAleatorio())).r.status).toBe(200);
    const once = await buscar(dniAleatorio());
    expect(once.r.status).toBe(429);
    expect(c(once.r).error.mensaje).toBe('Demasiados intentos. Espera unos minutos.');
    expect(Number(once.r.headers['retry-after'])).toBeGreaterThan(0);
    // Otro celular desde la misma IP sigue buscando.
    expect(
      (
        await new Celular().post(`${base}/${e.codigo}/buscar`, {
          tipo_documento: 'dni',
          nro_documento: juan.dni,
        })
      ).status,
    ).toBe(200);
  }, 60_000);

  it('RN-USR-01: un documento con formato errado responde 422 en nro_documento', async () => {
    const e = await escenario();
    const r = await new Celular().post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'ce',
      nro_documento: '12345678',
    });
    expect(r.status).toBe(422);
    expect(c(r).error.fields?.[0]?.campo).toBe('nro_documento');
  });
});

describe('HU-T14 · Activación completa (RN-ACT-04 a RN-ACT-08)', () => {
  it('CP-ACT-03: activa la cuenta, guarda correo, canal y privacidad, entra al curso base y vuelve a ingresar con DNI + PIN', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const categoria = await crearCategoria(bd, 'SST');
    const sst = await crearCurso(bd, {
      categoria,
      titulo: `Seguridad y Salud en el Trabajo ${letras(6)}`,
    });
    const otro = await crearCurso(bd, { categoria, titulo: `Trabajos en altura ${letras(6)}` });
    await bd.aseguradora.update({
      where: { id: e.aseguradoraId },
      data: { curso_base_id: sst.id },
    });
    await crearMatricula(bd, {
      empresa: e.empresaId,
      usuario: juan.id,
      curso: otro.id,
      estado: 'no_iniciado',
      fecha_limite: '2026-12-20',
    });
    const matricula = await crearMatricula(bd, {
      empresa: e.empresaId,
      usuario: juan.id,
      curso: sst.id,
      estado: 'no_iniciado',
    });
    const email = correoUnico();
    const cel = new Celular();
    const { r } = await activar(cel, e, juan.dni, email, 'qr_constancia');
    expect(c(r)).toMatchObject({
      token_type: 'Bearer',
      portal: 'trabajador',
      primer_curso: { curso_id: sst.id, matricula_id: matricula },
    });
    expect(typeof c(r).access_token).toBe('string');
    const u = await bd.usuario.findUniqueOrThrow({
      where: { id: juan.id },
      include: { activacion: true },
    });
    expect(u.estado).toBe('activo');
    expect(u.email).toBe(email);
    expect(u.correo_verificado_en).not.toBeNull();
    expect(u.privacidad_version).toBe('1.0');
    expect(u.privacidad_aceptada_en).not.toBeNull();
    expect(u.activacion).toMatchObject({ canal_origen: 'qr_constancia', paso: 'completada' });
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { entidad_id: juan.id, accion: 'activacion.completar' },
    });
    expect(auditoria).not.toBeNull();
    const login = await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: juan.dni, clave: '274915' });
    expect(login.status).toBe(200);
    expect(c(login).access_token).toBeTruthy();
    // El código salió por correo desde no-responder@ del dominio del portal (RN-NOT-06, CP-INT-10).
    const m = correosA(email)[0];
    expect(m?.de).toMatch(/no-responder@escuela-\d+\.prueba\.pe/);
  }, 60_000);

  it('CP-ACT-04: 3 apellidos errados avisan los intentos, bloquean 30 min (423) y alertan al admin', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const cel = new Celular();
    const b = await cel.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    const d = c(b).desafio_id as string;
    const r1 = await cel.post(`${base}/${d}/identidad`, { segundo_apellido: 'Mendoza' });
    const r2 = await cel.post(`${base}/${d}/identidad`, { segundo_apellido: 'Mendoza' });
    const r3 = await cel.post(`${base}/${d}/identidad`, { segundo_apellido: 'Mendoza' });
    expect(r1.status).toBe(401);
    expect(c(r1).error.mensaje).toBe('El apellido no coincide. Te quedan 2 intentos.');
    expect(c(r2).error.mensaje).toBe('El apellido no coincide. Te quedan 1 intentos.');
    expect(r3.status).toBe(423);
    expect(c(r3).error.codigo).toBe('ACTIVACION_BLOQUEADA');
    const a = await bd.activacion.findUniqueOrThrow({ where: { id: d } });
    expect(a.paso).toBe('bloqueada');
    expect((a.bloqueado_hasta?.getTime() ?? 0) - Date.now()).toBeGreaterThan(29 * 60_000);
    // El apellido correcto tampoco pasa mientras dura el bloqueo.
    expect((await cel.post(`${base}/${d}/identidad`, { segundo_apellido: 'Mamani' })).status).toBe(
      423,
    );
    const alerta = await enviosA(e.admin.id, 'activacion_alerta_identidad');
    expect(alerta.map((x) => x.canal)).toEqual(['correo']);
    // A los 30 minutos vuelve a identidad con 3 intentos nuevos (08: bloqueada → identidad).
    await bd.activacion.update({
      where: { id: d },
      data: { bloqueado_hasta: new Date(Date.now() - 1000) },
    });
    expect((await cel.post(`${base}/${d}/identidad`, { segundo_apellido: 'MAMANI' })).status).toBe(
      200,
    );
  }, 60_000);

  it('CP-ACT-05: «No soy yo» detiene la activación y alerta al admin', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const cel = new Celular();
    const b = await cel.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    const d = c(b).desafio_id as string;
    const r = await cel.post(`${base}/${d}/no-soy-yo`);
    expect(r.status).toBe(200);
    expect(c(r).mensaje).toBe(MENSAJES_ACTIVACION.noSoyYo);
    expect((await bd.activacion.findUniqueOrThrow({ where: { id: d } })).paso).toBe('bloqueada');
    expect((await enviosA(e.admin.id, 'activacion_alerta_identidad')).map((x) => x.canal)).toEqual([
      'correo',
    ]);
    expect((await cel.post(`${base}/${d}/no-soy-yo`)).status).toBe(409);
  });

  it('CP-ACT-06: el correo usado en 2 cuentas responde 409 CORREO_LIMITE y alerta al admin', async () => {
    const e = await escenario();
    const cuadrilla = correoUnico();
    // Dos cuentas de dos empresas con el mismo correo (decisión #117: se cuenta en toda la plataforma).
    const otra = await escenario('Constructora Arequipa S.A.');
    await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador', email: cuadrilla });
    await crearCuenta(bd, { empresaId: otra.empresaId, rol: 'trabajador', email: cuadrilla });
    const juan = await trabajador(e);
    const cel = new Celular();
    const d = await hastaCorreo(cel, e, juan.dni);
    const r = await cel.post(`${base}/${d}/correo`, { correo: cuadrilla.toUpperCase() });
    expect(r.status).toBe(409);
    expect(c(r).error).toMatchObject({
      codigo: 'CORREO_LIMITE',
      mensaje: MENSAJES_ACTIVACION.correoLimite,
    });
    await esperarCola();
    expect(correosA(cuadrilla)).toHaveLength(0);
    expect((await enviosA(e.admin.id, 'activacion_correo_limite')).map((x) => x.canal)).toEqual([
      'correo',
    ]);
  });

  it('CP-ACT-07: el código vencido se rechaza, solo vale el último y el 4.º reenvío en la hora responde 429', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const email = correoUnico();
    const cel = new Celular();
    const d = await hastaCorreo(cel, e, juan.dni);
    expect((await cel.post(`${base}/${d}/correo`, { correo: email })).status).toBe(200);
    const primero = await ultimoCodigo(email);
    await bd.activacion.update({
      where: { id: d },
      data: { otp_expira_en: new Date(Date.now() - 60_000), otp_reenvios: 1 },
    });
    const vencido = await cel.post(`${base}/${d}/codigo`, { codigo: primero });
    expect(vencido.status).toBe(401);
    expect(c(vencido).error.mensaje).toBe(MENSAJES_ACTIVACION.codigoVencido);
    await bd.activacion.update({
      where: { id: d },
      data: { otp_expira_en: new Date(Date.now() + 9 * 60_000) },
    });
    // RN-ACT-06: «máximo 3 reenvíos por hora»: el primer código no es un reenvío.
    for (let i = 1; i <= 3; i++) {
      expect(
        (await cel.post(`${base}/${d}/correo`, { correo: email })).status,
        `reenvío ${i}`,
      ).toBe(200);
    }
    const cuarto = await cel.post(`${base}/${d}/correo`, { correo: email });
    expect(cuarto.status).toBe(429);
    expect(c(cuarto).error.mensaje).toBe('Ya pediste 3 códigos. Espera una hora.');
    // Solo vale el último código emitido (RN-ACT-06).
    const ultimo = await ultimoCodigo(email);
    if (ultimo !== primero) {
      expect((await cel.post(`${base}/${d}/codigo`, { codigo: primero })).status).toBe(401);
    }
    expect((await cel.post(`${base}/${d}/codigo`, { codigo: ultimo })).status).toBe(204);
  }, 60_000);

  it('CP-ACT-08: 123456, 111111 y un PIN con 4 dígitos seguidos del DNI se rechazan', async () => {
    const e = await escenario();
    const juan = await trabajador(e, { dni: `4${String(randomInt(1_000_000, 9_999_999))}` });
    const email = correoUnico();
    const cel = new Celular();
    const d = await hastaCorreo(cel, e, juan.dni);
    await cel.post(`${base}/${d}/correo`, { correo: email });
    await cel.post(`${base}/${d}/codigo`, { codigo: await ultimoCodigo(email) });
    const conDni = `${juan.dni.slice(2, 6)}93`;
    for (const pin of ['123456', '111111', conDni]) {
      const r = await cel.post(`${base}/${d}/pin`, { pin, acepta_privacidad: true });
      expect(r.status, pin).toBe(422);
      expect(c(r).error.fields?.[0]).toMatchObject({ campo: 'pin' });
    }
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: juan.id } })).estado).toBe(
      'pre_matriculado',
    );
  }, 60_000);

  it('CP-ACT-28: canales qr_constancia, afiche y directo; sin aceptar la privacidad responde 422', async () => {
    const e = await escenario();
    const canales: [string | undefined, string][] = [
      ['qr_constancia', 'qr_constancia'],
      ['afiche', 'afiche'],
      [undefined, 'directo'],
    ];
    for (const [o, esperado] of canales) {
      const t = await trabajador(e);
      await activar(new Celular(), e, t.dni, correoUnico(), o);
      const a = await bd.activacion.findUniqueOrThrow({ where: { usuario_id: t.id } });
      expect(a.canal_origen).toBe(esperado);
    }
    const cuarto = await trabajador(e);
    const cel = new Celular();
    const email = correoUnico();
    const d = await hastaCorreo(cel, e, cuarto.dni);
    await cel.post(`${base}/${d}/correo`, { correo: email });
    await cel.post(`${base}/${d}/codigo`, { codigo: await ultimoCodigo(email) });
    const r = await cel.post(`${base}/${d}/pin`, { pin: '274915', acepta_privacidad: false });
    expect(r.status).toBe(422);
    expect(c(r).error.fields?.[0]).toMatchObject({
      campo: 'acepta_privacidad',
      mensaje: 'Debes aceptar la política de privacidad para continuar.',
    });
  }, 90_000);

  it('CP-ACT-21: CE de 8 caracteres se rechaza; con el CE correcto se activa e ingresa', async () => {
    const e = await escenario();
    const ce = documentoSinPin(() => `00${String(randomInt(1_000_000, 9_999_999))}`);
    const t = await trabajador(e, { tipo: 'ce', dni: ce });
    const cel = new Celular();
    const mal = await cel.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'ce',
      nro_documento: '00123456',
    });
    expect(mal.status).toBe(422);
    const b = await cel.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'ce',
      nro_documento: ce,
    });
    expect(c(b).resultado).toBe('encontrado');
    const d = c(b).desafio_id as string;
    await cel.post(`${base}/${d}/identidad`, { segundo_apellido: 'Mamani' });
    const email = correoUnico();
    await cel.post(`${base}/${d}/correo`, { correo: email });
    await cel.post(`${base}/${d}/codigo`, { codigo: await ultimoCodigo(email) });
    expect(
      (await cel.post(`${base}/${d}/pin`, { pin: '274915', acepta_privacidad: true })).status,
    ).toBe(200);
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: t.id } })).estado).toBe('activo');
    expect(
      (await request(servidor).post('/v1/auth/login').send({ identificador: ce, clave: '274915' }))
        .status,
    ).toBe(200);
  }, 60_000);

  it('08 · Usuario invitado → activo: la invitación pendiente queda anulada (decisión #37)', async () => {
    const e = await escenario();
    const t = await trabajador(e, { estado: 'invitado' });
    const inv = await bd.tokenAcceso.create({
      data: {
        usuario_id: t.id,
        empresa_id: e.empresaId,
        tipo: 'invitacion',
        token_hash: sha256(tokenAleatorio()),
        expira_en: dias(5),
      },
    });
    await activar(new Celular(), e, t.dni, correoUnico());
    expect(
      (await bd.tokenAcceso.findUniqueOrThrow({ where: { id: inv.id } })).anulado_en,
    ).not.toBeNull();
  }, 60_000);
});

describe('CP-EMI-14 · Vale el primer camino: QR o invitación (decisión #37, #306)', () => {
  async function conInvitacion(e: Escenario) {
    const t = await trabajador(e, { estado: 'invitado' });
    const token = tokenAleatorio();
    const inv = await bd.tokenAcceso.create({
      data: {
        usuario_id: t.id,
        empresa_id: e.empresaId,
        tipo: 'invitacion',
        token_hash: sha256(token),
        expira_en: dias(7),
      },
    });
    return { ...t, token, invitacion: inv.id };
  }

  it('CP-EMI-14: quien se activa por el QR y luego abre su invitación recibe 410 ENLACE_VENCIDO', async () => {
    const e = await escenario();
    const t = await conInvitacion(e);
    await activar(new Celular(), e, t.dni, correoUnico());
    const r = await request(servidor)
      .post('/v1/auth/activar')
      .send({ token: t.token, password: 'Planta2026' });
    expect(r.status).toBe(410);
    expect(c(r).error).toMatchObject({
      codigo: 'ENLACE_VENCIDO',
      mensaje: 'Este enlace venció. Pide a tu administrador que te lo reenvíe.',
    });
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: t.id } });
    expect(u.password_hash).toBeNull();
    expect(u.pin_hash).not.toBeNull();
  }, 60_000);

  it('CP-EMI-14: quien se activa por la invitación ya no puede activarse por el QR', async () => {
    const e = await escenario();
    const t = await conInvitacion(e);
    const r = await request(servidor)
      .post('/v1/auth/activar')
      .send({ token: t.token, password: 'Planta2026' });
    expect(r.status).toBe(200);
    const b = await new Celular().post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: t.dni,
    });
    expect(c(b)).toEqual({ resultado: 'ya_activo' });
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: t.id } });
    expect(u.estado).toBe('activo');
    expect(u.pin_hash).toBeNull();
  }, 60_000);
});

describe('Seguridad de los pasos (08 · activacion.paso)', () => {
  it('sin la cookie del paso 3 los pasos de correo, código y PIN responden 409 TRANSICION_INVALIDA', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const victima = new Celular();
    const d = await hastaCorreo(victima, e, juan.dni);
    // Un tercero que conoce el DNI obtiene el mismo desafio_id, pero no la cookie.
    const intruso = new Celular();
    const b = await intruso.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    expect(c(b).desafio_id).toBe(d);
    const r = await intruso.post(`${base}/${d}/correo`, { correo: correoUnico() });
    expect(r.status).toBe(409);
    expect(c(r).error.codigo).toBe('TRANSICION_INVALIDA');
    expect(
      (await intruso.post(`${base}/${d}/pin`, { pin: '274915', acepta_privacidad: true })).status,
    ).toBe(409);
    // El paso que no sigue a 08 también responde 409: el código antes del correo.
    expect((await victima.post(`${base}/${d}/codigo`, { codigo: '123456' })).status).toBe(409);
    // Una cookie alterada no sirve.
    const falsa = await request(servidor)
      .post(`${base}/${d}/correo`)
      .set('Cookie', `novit_activacion=${d}.${Date.now() + 60_000}..firma`)
      .send({ correo: correoUnico() });
    expect(falsa.status).toBe(409);
  });

  it('aislamiento: un desafío completado o de otra empresa no se puede reutilizar', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const cel = new Celular();
    const { desafio } = await activar(cel, e, juan.dni, correoUnico());
    expect(
      (await cel.post(`${base}/${desafio}/identidad`, { segundo_apellido: 'Mamani' })).status,
    ).toBe(404);
    expect(
      (
        await cel.post(`${base}/00000000-0000-4000-8000-000000000000/identidad`, {
          segundo_apellido: 'X',
        })
      ).status,
    ).toBe(404);
  }, 60_000);
});

describe('RN-ACT-09 · Solicitud de acceso', () => {
  async function verificar(cel: Celular, e: Escenario, dni: string, email: string) {
    const v = await cel.post(`${base}/${e.codigo}/solicitudes/correo`, {
      tipo_documento: 'dni',
      nro_documento: dni,
      correo: email,
    });
    expect(v.status).toBe(200);
    return { id: c(v).verificacion_id as string, codigo: await ultimoCodigo(email) };
  }
  const datos = (dni: string, sede: string | undefined, v: { id: string; codigo: string }) => ({
    tipo_documento: 'dni',
    nro_documento: dni,
    nombres: 'Carla',
    apellido_paterno: 'Rojas',
    apellido_materno: 'Vega',
    cargo: 'Operaria',
    ...(sede ? { sede_id: sede } : {}),
    verificacion_id: v.id,
    codigo: v.codigo,
  });

  it('CP-ACT-10 y CP-ACT-23: sin sede 422; con sede crea la pendiente, avisa al admin y la segunda responde 409', async () => {
    const e = await escenario();
    const dni = dniAleatorio();
    const email = correoUnico();
    const cel = new Celular();
    const b = await cel.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: dni,
    });
    expect(c(b)).toEqual({ resultado: 'no_en_planilla' });
    const v = await verificar(cel, e, dni, email);
    const sinSede = await cel.post(`${base}/${e.codigo}/solicitudes`, datos(dni, undefined, v));
    expect(sinSede.status).toBe(422);
    expect(c(sinSede).error.fields?.some((f) => f.campo === 'sede_id')).toBe(true);
    const mal = await cel.post(
      `${base}/${e.codigo}/solicitudes`,
      datos(dni, e.sedeId, { ...v, codigo: v.codigo === '000000' ? '111111' : '000000' }),
    );
    expect(mal.status).toBe(401);
    expect(c(mal).error.mensaje).toBe('Código incorrecto. Revisa tu correo (también Spam).');
    // T-138 (#569): pasados los 10 minutos el mensaje dice que venció.
    const vence = { id: v.id };
    const { otp_expira_en } = await bd.verificacionCorreo.findUniqueOrThrow({ where: vence });
    await bd.verificacionCorreo.update({
      where: vence,
      data: { otp_expira_en: new Date(Date.now() - 1000) },
    });
    const vencido = await cel.post(`${base}/${e.codigo}/solicitudes`, datos(dni, e.sedeId, v));
    expect(vencido.status).toBe(401);
    expect(c(vencido).error.mensaje).toBe('El código venció. Pide uno nuevo.');
    await bd.verificacionCorreo.update({ where: vence, data: { otp_expira_en } });
    const ok = await cel.post(`${base}/${e.codigo}/solicitudes`, datos(dni, e.sedeId, v));
    expect(ok.status).toBe(201);
    const s = await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: c(ok).id as string } });
    expect(s).toMatchObject({
      estado: 'pendiente',
      sede_id: e.sedeId,
      correo: email,
      inclusion_sctr: 'no_aplica',
    });
    expect((await enviosA(e.admin.id, 'solicitud_recibida')).map((x) => x.canal)).toEqual([
      'correo',
    ]);
    const v2 = await verificar(cel, e, dni, email);
    const otra = await cel.post(`${base}/${e.codigo}/solicitudes`, datos(dni, e.sedeId, v2));
    expect(otra.status).toBe(409);
    expect(c(otra).error.mensaje).toBe('Ya tienes una solicitud en revisión.');
  }, 60_000);

  it('la sede de otra empresa se rechaza (aislamiento entre empresas)', async () => {
    const e = await escenario();
    const otra = await escenario('Constructora Arequipa S.A.');
    const dni = dniAleatorio();
    const cel = new Celular();
    const v = await verificar(cel, e, dni, correoUnico());
    const r = await cel.post(`${base}/${e.codigo}/solicitudes`, datos(dni, otra.sedeId, v));
    expect(r.status).toBe(422);
    expect(await bd.solicitudAcceso.count({ where: { nro_documento: dni } })).toBe(0);
  });

  // ── Limpieza a los 7 días (T-57 #376) ───────────────────────────────────────
  // La depuración diaria de las 03:00 de Lima borra verificacion_correo con más de 7 días, en el
  // contexto del sistema (la RLS no deja verla a nadie más). Se llama con «ahora» real: las filas
  // que crean otras pruebas en paralelo son de hoy y no las toca.
  const depurar = (ahora: Date) =>
    app.get(BaseDatos).conSistema((tx) => depurarVerificacionesCorreo(tx, ahora));
  const MINUTO = 60_000;
  const HORA = 60 * MINUTO;
  const DIA = 24 * HORA;

  it('RN-ACT-09: la depuración diaria borra la verificación de 7 días y 1 minuto y deja la de 6 días y 23 horas', async () => {
    const e = await escenario();
    const ahora = new Date();
    const fila = (edadMs: number) =>
      bd.verificacionCorreo.create({
        data: {
          empresa_id: e.empresaId,
          tipo_documento: 'dni',
          nro_documento: dniAleatorio(),
          correo: correoUnico(),
          otp_hash: 'x',
          otp_expira_en: new Date(ahora.getTime() - edadMs + 10 * MINUTO),
          creado_en: new Date(ahora.getTime() - edadMs),
        },
      });
    const vieja = await fila(7 * DIA + MINUTO);
    const reciente = await fila(6 * DIA + 23 * HORA);
    expect(await depurar(ahora)).toBeGreaterThanOrEqual(1);
    expect(await bd.verificacionCorreo.findUnique({ where: { id: vieja.id } })).toBeNull();
    expect(await bd.verificacionCorreo.findUnique({ where: { id: reciente.id } })).not.toBeNull();
  });

  it('RN-ACT-09: borrar la verificación vieja no afecta la solicitud de acceso ya creada', async () => {
    const e = await escenario();
    const dni = dniAleatorio();
    const email = correoUnico();
    const cel = new Celular();
    const v = await verificar(cel, e, dni, email);
    const ok = await cel.post(`${base}/${e.codigo}/solicitudes`, datos(dni, e.sedeId, v));
    expect(ok.status).toBe(201);
    const antes = await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: c(ok).id as string } });
    // La verificación queda con 8 días de antigüedad.
    const ahora = new Date();
    await bd.verificacionCorreo.update({
      where: { id: v.id },
      data: { creado_en: new Date(ahora.getTime() - 8 * DIA) },
    });
    await depurar(ahora);
    expect(await bd.verificacionCorreo.findUnique({ where: { id: v.id } })).toBeNull();
    const despues = await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: antes.id } });
    expect(despues).toEqual(antes);
    expect(despues).toMatchObject({ estado: 'pendiente', correo: email, nro_documento: dni });
  }, 60_000);
});

describe('RN-ACT-10 · Aprobado por solicitud (decisión #111)', () => {
  /** Estado que deja la aprobación de HU-A14: usuario pre_matriculado, activacion en pin y enlace. */
  async function aprobado(e: Escenario) {
    const dni = dniSinPin();
    const email = correoUnico();
    const u = await bd.usuario.create({
      data: {
        empresa_id: e.empresaId,
        sede_id: e.sedeId,
        tipo_documento: 'dni',
        nro_documento: dni,
        nombres: 'Carla',
        apellido_paterno: 'Rojas',
        apellido_materno: 'Vega',
        email,
        correo_verificado_en: new Date(),
        estado: 'pre_matriculado',
        origen: 'solicitud',
        debe_cambiar_password: false,
      },
    });
    await bd.solicitudAcceso.create({
      data: {
        empresa_id: e.empresaId,
        enlace_id: e.enlaceId,
        tipo_documento: 'dni',
        nro_documento: dni,
        nombres: 'Carla',
        apellido_paterno: 'Rojas',
        apellido_materno: 'Vega',
        cargo: 'Operaria',
        sede_id: e.sedeId,
        correo: email,
        estado: 'aprobada',
        usuario_id: u.id,
        inclusion_sctr: 'pendiente',
      },
    });
    await bd.activacion.create({
      data: { usuario_id: u.id, enlace_id: e.enlaceId, canal_origen: 'solicitud', paso: 'pin' },
    });
    const token = tokenAleatorio();
    await bd.tokenAcceso.create({
      data: {
        usuario_id: u.id,
        empresa_id: e.empresaId,
        tipo: 'solicitud_aprobada',
        token_hash: sha256(token),
        expira_en: dias(7),
        creado_en: new Date(Date.now() - 60_000),
      },
    });
    return { id: u.id, dni, email, token };
  }

  const enlaceDe = async (email: string) => {
    await esperarCola();
    const m = [...correosA(email)].reverse()[0];
    return m?.texto?.match(/\/a\/enlace\/([A-Za-z0-9_-]+)/)?.[1] ?? null;
  };

  it('CP-ACT-25: búsqueda sin desafio_id, reenvío 202 en tiempo constante, enlace anterior anulado y el nuevo lleva al PIN', async () => {
    const e = await escenario();
    const carla = await aprobado(e);
    const cel = new Celular();
    const b = await cel.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: carla.dni,
    });
    expect(c(b)).toEqual({
      resultado: 'aprobado_por_solicitud',
      nombre_enmascarado: 'CARLA R. V.',
    });
    const t1 = Date.now();
    const r1 = await cel.post(`${base}/${e.codigo}/reenviar-enlace`, {
      tipo_documento: 'dni',
      nro_documento: carla.dni,
    });
    const ms1 = Date.now() - t1;
    const t2 = Date.now();
    const r2 = await cel.post(`${base}/${e.codigo}/reenviar-enlace`, {
      tipo_documento: 'dni',
      nro_documento: dniAleatorio(),
    });
    const ms2 = Date.now() - t2;
    expect([r1.status, r2.status]).toEqual([202, 202]);
    expect(r1.body).toEqual(r2.body);
    expect(c(r1).mensaje).toBe(
      'Si tus datos son correctos, te enviamos el enlace a tu correo. Revisa también Spam.',
    );
    expect(Math.min(ms1, ms2)).toBeGreaterThanOrEqual(990);
    const nuevo = await enlaceDe(carla.email);
    expect(nuevo).not.toBeNull();
    const viejo = await cel.get(`${base}/enlace/${carla.token}`);
    expect(viejo.status).toBe(410);
    expect(c(viejo).error).toMatchObject({
      codigo: 'ENLACE_VENCIDO',
      mensaje: MENSAJES_ACTIVACION.enlaceAprobadoVencido,
    });
    const ok = await cel.get(`${base}/enlace/${nuevo}`);
    expect(ok.status).toBe(200);
    expect(c(ok)).toMatchObject({ nombre_enmascarado: 'CARLA R. V.' });
    const t = await bd.tokenAcceso.findFirstOrThrow({
      where: { token_hash: sha256(nuevo as string) },
    });
    expect(t.expira_en.getTime() - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
  }, 60_000);

  it('CP-ACT-20: el 4.º reenvío en una hora responde 429; el último enlace crea el PIN y ya no vuelve a servir', async () => {
    const e = await escenario();
    const carla = await aprobado(e);
    const cel = new Celular();
    const pedir = () =>
      cel.post(`${base}/${e.codigo}/reenviar-enlace`, {
        tipo_documento: 'dni',
        nro_documento: carla.dni,
      });
    for (let i = 0; i < 3; i++) expect((await pedir()).status).toBe(202);
    const cuarto = await pedir();
    expect(cuarto.status).toBe(429);
    expect(c(cuarto).error.mensaje).toBe('Ya pediste 3 enlaces. Espera una hora.');
    const ultimo = (await enlaceDe(carla.email)) as string;
    const abre = await cel.get(`${base}/enlace/${ultimo}`);
    const d = c(abre).desafio_id as string;
    const pin = await cel.post(`${base}/${d}/pin`, { pin: '274915', acepta_privacidad: true });
    expect(pin.status).toBe(200);
    const u = await bd.usuario.findUniqueOrThrow({
      where: { id: carla.id },
      include: { activacion: true },
    });
    expect(u.estado).toBe('activo');
    expect(u.activacion?.canal_origen).toBe('solicitud');
    expect((await cel.get(`${base}/enlace/${ultimo}`)).status).toBe(410);
  }, 60_000);
});

describe('RN-ACT-07 · Olvidé mi PIN', () => {
  it('CP-ACT-27: 202 iguales, solo Juan recibe el código, el PIN nuevo desbloquea y cierra sesiones; el 4.º pedido 429', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const email = correoUnico();
    await activar(new Celular(), e, juan.dni, email);
    const sesiones = await bd.sesionAcceso.count({
      where: { usuario_id: juan.id, revocada_en: null },
    });
    expect(sesiones).toBeGreaterThan(0);
    await bd.usuario.update({
      where: { id: juan.id },
      data: {
        estado: 'bloqueado',
        bloqueado_hasta: new Date(Date.now() + 15 * 60_000),
        intentos_fallidos: 5,
      },
    });
    const antes = correosA(email).length;
    const r1 = await request(servidor)
      .post('/v1/auth/pin/recuperar')
      .send({ tipo_documento: 'dni', nro_documento: juan.dni });
    const r2 = await request(servidor)
      .post('/v1/auth/pin/recuperar')
      .send({ tipo_documento: 'dni', nro_documento: dniAleatorio() });
    expect([r1.status, r2.status]).toEqual([202, 202]);
    expect(r1.body).toEqual(r2.body);
    const codigo = await ultimoCodigo(email);
    expect(correosA(email).length).toBe(antes + 1);
    const restablecer = await request(servidor)
      .post('/v1/auth/pin/restablecer')
      .send({ tipo_documento: 'dni', nro_documento: juan.dni, codigo, pin: '583920' });
    expect(restablecer.status).toBe(204);
    expect(await bd.sesionAcceso.count({ where: { usuario_id: juan.id, revocada_en: null } })).toBe(
      0,
    );
    const login = await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: juan.dni, clave: '583920' });
    expect(login.status).toBe(200);
    await request(servidor)
      .post('/v1/auth/pin/recuperar')
      .send({ tipo_documento: 'dni', nro_documento: juan.dni });
    await request(servidor)
      .post('/v1/auth/pin/recuperar')
      .send({ tipo_documento: 'dni', nro_documento: juan.dni });
    const cuarto = await request(servidor)
      .post('/v1/auth/pin/recuperar')
      .send({ tipo_documento: 'dni', nro_documento: juan.dni });
    expect(cuarto.status).toBe(429);
    expect(c(cuarto).error.mensaje).toBe('Ya pediste 3 códigos. Espera una hora.');
  }, 60_000);
});

describe('RN-ACT-06 · Solo por correo (CP-ACT-16, CP-NOT-01, CP-INT-10)', () => {
  it('los códigos y enlaces de la activación son plantillas de correo de solicitud y nunca WhatsApp', async () => {
    for (const clave of [
      'activacion_codigo',
      'pin_recuperacion',
      'solicitud_codigo',
      'solicitud_reenvio_enlace',
    ]) {
      expect(PLANTILLAS_DE_SOLICITUD.has(clave), clave).toBe(true);
    }
    const envios = await bd.envioMensaje.count({
      where: {
        canal: 'whatsapp',
        plantilla: {
          clave: {
            in: [
              'activacion_codigo',
              'pin_recuperacion',
              'solicitud_codigo',
              'solicitud_reenvio_enlace',
              'activacion_alerta_identidad',
              'activacion_correo_limite',
              'solicitud_recibida',
            ],
          },
        },
      },
    });
    expect(envios).toBe(0);
  });

  it('la migración 20261223000000_activacion_publica deja las plantillas de correo activas', async () => {
    const claves = [
      'activacion_codigo',
      'activacion_alerta_identidad',
      'activacion_correo_limite',
      'solicitud_codigo',
      'solicitud_recibida',
      'solicitud_reenvio_enlace',
      'pin_recuperacion',
    ];
    const filas = await bd.plantillaMensaje.findMany({
      where: { clave: { in: claves }, canal: 'correo', activa: true },
    });
    expect(filas.map((f) => f.clave).sort()).toEqual([...claves].sort());
  });
});

// ── T-45 (#308): P-151 (#307), P-153 (#312) y CP-ACT-18/19 ─────────────────────────────────────

/** Fecha (UTC, 00:00) a `n` días de hoy en Lima, como compara activacion_enlace() (RN-ACT-02). */
function diasLima(n: number): Date {
  const lima = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  return new Date(new Date(`${lima}T00:00:00Z`).getTime() + n * 86_400_000);
}

async function poliza(e: Escenario, desde: number, hasta: number): Promise<string> {
  const p = await bd.polizaSctr.create({
    data: {
      empresa_id: e.empresaId,
      numero: `SCTR-PR-${letras(8)}`,
      vigencia_desde: diasLima(desde),
      vigencia_hasta: diasLima(hasta),
      estado: 'vigente',
      trabajadores_planilla: 0,
    },
  });
  return p.id;
}

const vigencia = (id: string, desde: number, hasta: number) =>
  bd.polizaSctr.update({
    where: { id },
    data: { vigencia_desde: diasLima(desde), vigencia_hasta: diasLima(hasta) },
  });

const enPlanilla = (polizaId: string, usuarioId: string) =>
  bd.planillaTrabajador.create({
    data: { poliza_id: polizaId, usuario_id: usuarioId, alta_en: diasLima(-1) },
  });

describe('RN-ACT-02 · Renovación, hueco y dos pólizas vigentes (decisión #35)', () => {
  it('CP-ACT-19: en el hueco responde 410; con la póliza siguiente activa con el mismo código; con dos vigentes cuenta la que empezó más tarde', async () => {
    const e = await escenario();
    const juan = await trabajador(e, { planilla: false });
    // Póliza hasta hace 5 días y la siguiente desde dentro de 5 (Emifast ya la envió: el enlace apunta a ella).
    await vigencia(e.polizaId, -300, -5);
    const siguiente = await poliza(e, 5, 360);
    await enPlanilla(siguiente, juan.id);
    await bd.enlaceActivacion.update({ where: { id: e.enlaceId }, data: { poliza_id: siguiente } });
    const cel = new Celular();
    const hueco = await cel.get(`${base}/${e.codigo}`);
    expect(hueco.status).toBe(410);
    expect(c(hueco).error).toMatchObject({
      codigo: 'ENLACE_VENCIDO',
      mensaje: MENSAJES_ACTIVACION.polizaNoVigente,
    });
    const buscarHueco = await cel.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    expect(buscarHueco.status).toBe(410);

    // Llega el día de la póliza siguiente: el mismo código activa cuentas otra vez.
    await vigencia(e.polizaId, -310, -15);
    await vigencia(siguiente, 0, 360);
    const numeroSiguiente = (await bd.polizaSctr.findUniqueOrThrow({ where: { id: siguiente } }))
      .numero;
    const abierto = await cel.get(`${base}/${e.codigo}`);
    expect(abierto.status).toBe(200);
    expect(c(abierto)).toMatchObject({ codigo: e.codigo, poliza_numero: numeroSiguiente });
    const correo = correoUnico();
    await activar(cel, e, juan.dni, correo);
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: juan.id } })).estado).toBe('activo');

    // Otra póliza vigente desde hoy: cuenta la de vigencia_desde más reciente, también su planilla.
    await vigencia(siguiente, -20, 360);
    const otra = await poliza(e, 0, 365);
    const pedro = await trabajador(e, { planilla: false });
    await enPlanilla(otra, pedro.id);
    const rosa = await trabajador(e, { planilla: false });
    await enPlanilla(siguiente, rosa.id);
    const numeroOtra = (await bd.polizaSctr.findUniqueOrThrow({ where: { id: otra } })).numero;
    const dos = await new Celular().get(`${base}/${e.codigo}`);
    expect(c(dos).poliza_numero).toBe(numeroOtra);
    const buscar = (dni: string) =>
      new Celular().post(`${base}/${e.codigo}/buscar`, {
        tipo_documento: 'dni',
        nro_documento: dni,
      });
    expect(c(await buscar(pedro.dni)).resultado).toBe('encontrado');
    expect(c(await buscar(rosa.dni))).toEqual({ resultado: 'no_en_planilla' });
  }, 60_000);

  it('CP-ACT-18: renovación continua: el mismo código y la activación siguen con la póliza nueva; una enviada por adelantado no cambia la planilla de hoy', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    // Emifast envía por adelantado la póliza que empieza mañana; hoy cuenta todavía la planilla actual.
    await vigencia(e.polizaId, -300, 0);
    const nueva = await poliza(e, 1, 366);
    await bd.enlaceActivacion.update({ where: { id: e.enlaceId }, data: { poliza_id: nueva } });
    const cel = new Celular();
    const b = await cel.post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    expect(c(b).resultado).toBe('encontrado');
    // Al día siguiente (continua): Juan sigue en la planilla de la póliza nueva y se activa.
    await vigencia(e.polizaId, -301, -1);
    await vigencia(nueva, 0, 365);
    await enPlanilla(nueva, juan.id);
    const r = await cel.get(`${base}/${e.codigo}`);
    expect(r.status).toBe(200);
    await activar(cel, e, juan.dni, correoUnico());
    const a = await bd.activacion.findUniqueOrThrow({ where: { usuario_id: juan.id } });
    expect(a).toMatchObject({ paso: 'completada', enlace_id: e.enlaceId });
  }, 60_000);
});

describe('P-151.3 (#307) · Empresa suspendida (RN-ACT-02, RN-ORG-03)', () => {
  it('con la empresa suspendida el enlace, la búsqueda y el PIN responden 410 ENLACE_VENCIDO; al reactivarla sigue', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const cel = new Celular();
    const d = await hastaCorreo(cel, e, juan.dni);
    const email = correoUnico();
    expect((await cel.post(`${base}/${d}/correo`, { correo: email })).status).toBe(200);
    expect(
      (await cel.post(`${base}/${d}/codigo`, { codigo: await ultimoCodigo(email) })).status,
    ).toBe(204);

    await bd.empresa.update({ where: { id: e.empresaId }, data: { estado: 'suspendida' } });
    const vencido = { codigo: 'ENLACE_VENCIDO', mensaje: MENSAJES_ACTIVACION.polizaNoVigente };
    const g = await new Celular().get(`${base}/${e.codigo}`);
    expect(g.status).toBe(410);
    expect(c(g).error).toMatchObject(vencido);
    const b = await new Celular().post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    expect(b.status).toBe(410);
    expect(c(b).error).toMatchObject(vencido);
    const p = await cel.post(`${base}/${d}/pin`, { pin: '274915', acepta_privacidad: true });
    expect(p.status).toBe(410);
    expect(c(p).error).toMatchObject(vencido);
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: juan.id } });
    expect(u.estado).toBe('pre_matriculado');
    expect(u.pin_hash).toBeNull();

    await bd.empresa.update({ where: { id: e.empresaId }, data: { estado: 'activa' } });
    const ok = await cel.post(`${base}/${d}/pin`, { pin: '274915', acepta_privacidad: true });
    expect(ok.status).toBe(200);
  }, 60_000);

  it('la suspensión de otra empresa no afecta el enlace propio (aislamiento)', async () => {
    const e = await escenario();
    const otra = await escenario('Constructora Arequipa S.A.');
    await bd.empresa.update({ where: { id: otra.empresaId }, data: { estado: 'suspendida' } });
    expect((await new Celular().get(`${base}/${e.codigo}`)).status).toBe(200);
    expect((await new Celular().get(`${base}/${otra.codigo}`)).status).toBe(410);
  });
});

describe('P-151.1 (#307) · Límite por IP y dispositivo del código de la solicitud (RN-ACT-03)', () => {
  it('el pedido 11 en 10 minutos desde el mismo dispositivo responde 429 LIMITE con Retry-After; otro dispositivo sigue', async () => {
    const e = await escenario();
    const cel = new Celular();
    const pedir = (c2: Celular) =>
      c2.post(`${base}/${e.codigo}/solicitudes/correo`, {
        tipo_documento: 'dni',
        nro_documento: dniSinPin(),
        correo: correoUnico(),
      });
    for (let i = 1; i <= 10; i++) expect((await pedir(cel)).status, `pedido ${i}`).toBe(200);
    const once = await pedir(cel);
    expect(once.status).toBe(429);
    expect(c(once).error).toMatchObject({
      codigo: 'LIMITE',
      mensaje: MENSAJES_ACTIVACION.demasiadasBusquedas,
    });
    expect(Number(once.headers['retry-after'])).toBeGreaterThan(0);
    expect((await pedir(new Celular())).status).toBe(200);
  }, 60_000);

  it('el límite por documento sigue: el 5.º código del mismo DNI en la hora responde 429 aunque cambie de dispositivo', async () => {
    const e = await escenario();
    const dni = dniSinPin();
    const pedir = () =>
      new Celular().post(`${base}/${e.codigo}/solicitudes/correo`, {
        tipo_documento: 'dni',
        nro_documento: dni,
        correo: correoUnico(),
      });
    for (let i = 1; i <= 4; i++) expect((await pedir()).status, `código ${i}`).toBe(200);
    const quinto = await pedir();
    expect(quinto.status).toBe(429);
    expect(c(quinto).error.mensaje).toBe(MENSAJES_ACTIVACION.limiteCodigos);
  });
});

describe('P-153 (#312) · «No soy yo» sin cookie, con límite y sin repetir la alerta (RN-ACT-04)', () => {
  it('CP-ACT-05: funciona sin la cookie de la activación; mientras sigue bloqueada responde 409 y no repite la alerta', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const b = await new Celular().post(`${base}/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    const d = c(b).desafio_id as string;
    // Otro celular, sin la cookie de la activación.
    const otro = new Celular();
    expect((await otro.post(`${base}/${d}/no-soy-yo`)).status).toBe(200);
    expect((await otro.post(`${base}/${d}/no-soy-yo`)).status).toBe(409);
    expect((await new Celular().post(`${base}/${d}/no-soy-yo`)).status).toBe(409);
    await esperarCola();
    expect(await enviosA(e.admin.id, 'activacion_alerta_identidad')).toHaveLength(1);
  });

  it('el «No soy yo» 11 en 10 minutos desde el mismo dispositivo responde 429 LIMITE con Retry-After', async () => {
    const cel = new Celular();
    const pedir = () => cel.post(`${base}/${randomUUID()}/no-soy-yo`);
    for (let i = 1; i <= 10; i++) expect((await pedir()).status, `pedido ${i}`).toBe(404);
    const once = await pedir();
    expect(once.status).toBe(429);
    expect(c(once).error).toMatchObject({
      codigo: 'LIMITE',
      mensaje: MENSAJES_ACTIVACION.demasiadasBusquedas,
    });
    expect(Number(once.headers['retry-after'])).toBeGreaterThan(0);
    expect((await new Celular().post(`${base}/${randomUUID()}/no-soy-yo`)).status).toBe(404);
  });
});
