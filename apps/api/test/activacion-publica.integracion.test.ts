import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { MENSAJES_ACTIVACION } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256, tokenAleatorio } from '../src/acceso/criptografia.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import { PLANTILLAS_DE_SOLICITUD } from '../src/notificaciones/reglas-envio.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import {
  clienteDuenio,
  crearCuenta,
  crearEmpresa,
  dniAleatorio,
  URL_PRUEBAS,
} from './datos-acceso.js';
import { candadoIntegraciones, configuracionDePrueba } from './utilidades.js';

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
  correo = app.get<CorreoLocal>(SERVICIO_CORREO);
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
const hoy = () => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
const dias = (n: number) => new Date(hoy().getTime() + n * 86_400_000);

/** DNI que no comparte 4 dígitos seguidos con los PIN de prueba (RN-ACT-07). */
function dniSinPin(): string {
  for (;;) {
    const d = dniAleatorio();
    if (!['2749', '7491', '4915', '5839', '8392', '3920'].some((x) => d.includes(x))) return d;
  }
}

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
    expect(c(vencido).error.mensaje).toBe(MENSAJES_ACTIVACION.codigoIncorrecto);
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
    const ce = `00${String(randomInt(1_000_000, 9_999_999))}`;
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
});

describe('RN-ACT-10 · Aprobado por solicitud (decisión #111)', () => {
  /** Estado que deja la aprobación de HU-A14: usuario pre_matriculado, activacion en pin y enlace. */
  async function aprobado(e: Escenario) {
    const dni = dniAleatorio();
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
