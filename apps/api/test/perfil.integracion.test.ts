import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import {
  MENSAJE_CORREO_DUPLICADO,
  MENSAJE_CORREO_LIMITE,
  MENSAJE_PIN_TRIVIAL,
  MENSAJES_ACTIVACION,
} from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { depurarCambiosCorreo } from '../src/acceso/cambio-correo.js';
import { hashArgon2 } from '../src/acceso/criptografia.js';
import { MENSAJE_PIN_ACTUAL_INCORRECTO } from '../src/acceso/perfil.service.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import { BaseDatos } from '../src/base-datos/base-datos.js';
import { RELOJ_NOTIFICACIONES } from '../src/notificaciones/notificaciones.service.js';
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

// HU-T12 (#89): «Mi perfil» contra PostgreSQL, con la RLS (#52) y la API conectada como novit_api.
// Cubre CP-USR-18 a CP-USR-21, RN-USR-03, RN-USR-04, RN-ACT-05, RN-ACT-06, RN-ACT-07, RN-NOT-03,
// RN-NOT-05, P-135 (#256), P-142 (#271) y P-155 (#319), con el aislamiento entre personas.

type Servidor = Parameters<typeof request>[0];
interface Cuerpo {
  [k: string]: unknown;
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
const c = (r: request.Response): Cuerpo => r.body as Cuerpo;
const campos = (r: request.Response) => c(r).error.fields ?? [];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';
/** Fecha de hoy en Lima (AAAA-MM-DD). */
const hoyLima = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
const CLAVE = 'Planta2026';
const PIN = '274915';

describe('HU-T12 · Perfil y preferencias (#89)', () => {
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
    // RN-NOT-02: el aviso al correo anterior sale de día; el reloj fija las 10:00 de Lima de hoy
    // (día de Lima, no UTC) para que la prueba no dependa de la hora en que corre.
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    })
      .overrideProvider(RELOJ_NOTIFICACIONES)
      .useValue({ ahora: () => new Date(`${hoyLima()}T15:00:00Z`) })
      .compile();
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
    patch: (ruta: string, cuerpo?: object) =>
      request(servidor).patch(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
    post: (ruta: string, cuerpo?: object) =>
      request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuarioId).send(cuerpo),
  });

  /**
   * DNI al azar que no comparte 4 dígitos seguidos con el PIN nuevo 583920: RN-ACT-07 lo rechazaría
   * con 422 y la prueba fallaría 1 de cada ~800 corridas (T-68 #402).
   */
  const nuevoDni = (): string => {
    for (;;) {
      const dni = String(randomInt(10_000_000, 99_999_999));
      if (!['5839', '8392', '3920'].some((x) => dni.includes(x))) return dni;
    }
  };
  const unico = (nombre: string) => `${nombre}.${randomUUID().slice(0, 8)}@andina.test`;

  async function correosA(email: string) {
    await colas.esperarVacia();
    return correo.enviados.filter((m) => m.para.includes(email));
  }

  async function codigoDe(email: string): Promise<string> {
    const m = (await correosA(email)).at(-1);
    const codigo = /\b(\d{6})\b/.exec(m?.texto ?? '')?.[1];
    if (codigo === undefined) throw new Error(`No llegó el código a ${email}.`);
    return codigo;
  }

  const otroCodigo = (codigo: string) => (codigo === '111111' ? '222222' : '111111');

  /** Trabajador de Planta Lima de Andina, con contraseña o con PIN. */
  async function trabajador(o: {
    email?: string | null;
    celular?: string | null;
    acepta?: boolean;
    pin?: boolean;
    nombres?: string;
    empresa?: string;
  }): Promise<{ id: string; dni: string; email: string | null }> {
    const dni = nuevoDni();
    const email = o.email === undefined ? unico('rosa') : o.email;
    const u = await bd.usuario.create({
      data: {
        empresa_id: o.empresa ?? e.andina,
        sede_id: o.empresa === undefined ? e.sedes.lima : null,
        area_id: o.empresa === undefined ? e.areas.operaciones : null,
        puesto_id: o.empresa === undefined ? e.puestos.soldador : null,
        tipo_documento: 'dni',
        nro_documento: dni,
        nombres: o.nombres ?? 'Norma',
        apellido_paterno: 'Ruiz',
        apellido_materno: 'Salas',
        email,
        celular: o.celular ?? null,
        acepta_whatsapp: o.acepta ?? false,
        fecha_aceptacion_whatsapp: o.acepta ? new Date() : null,
        correo_verificado_en: email === null ? null : new Date(),
        password_hash: o.pin ? null : await hashArgon2(CLAVE),
        pin_hash: o.pin ? await hashArgon2(PIN) : null,
        debe_cambiar_password: false,
        estado: 'activo',
        origen: o.pin ? 'emifast' : 'manual',
      },
    });
    const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
    return { id: u.id, dni, email };
  }

  // ── CP-USR-18 ─────────────────────────────────────────────────────────────

  it('CP-USR-18, RN-USR-04, RN-NOT-05: ve sus datos sin editar; apellidos, documento y sede responden 422 y el celular retira el WhatsApp', async () => {
    const norma = await trabajador({ celular: '+51987654321', acepta: true });
    const yo = como(norma.id);

    const perfil = await yo.get('/me').expect(200);
    expect(c(perfil)).toMatchObject({
      nombres: 'Norma',
      apellido_paterno: 'Ruiz',
      apellido_materno: 'Salas',
      nro_documento: norma.dni,
      sede: 'Planta Lima',
      area: 'Operaciones',
      puesto: 'Soldador',
      celular: '+51987654321',
      ingreso: 'password',
      correo_pendiente: null,
      empresa: expect.objectContaining({ razon_social: 'Empresa Andina S.A.C.' }) as unknown,
    });

    const antes = await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } });
    for (const cuerpo of [
      { apellido_paterno: 'Quispe' },
      { nro_documento: '45392423' },
      { sede_id: e.sedes.callao },
      { celular: '912345678', apellido_paterno: 'Quispe' },
    ]) {
      const r = await yo.patch('/me', cuerpo).expect(422);
      expect(c(r).error.codigo).toBe('VALIDACION');
    }
    const igual = await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } });
    expect(igual).toEqual(antes);

    // RN-USR-04: formato del celular.
    const malo = await yo.patch('/me', { celular: '812345678' }).expect(422);
    expect(campos(malo)).toEqual([
      expect.objectContaining({
        campo: 'celular',
        mensaje: 'Ingresa un celular de 9 dígitos que empiece con 9.',
      }),
    ]);

    const r = await yo.patch('/me', { celular: '912345678' }).expect(200);
    expect(c(r)).toMatchObject({ celular: '+51912345678' });
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } });
    expect(despues).toMatchObject({
      celular: '+51912345678',
      acepta_whatsapp: false,
      fecha_aceptacion_whatsapp: null,
      whatsapp_registrado_por: norma.id,
      apellido_paterno: 'Ruiz',
      nro_documento: norma.dni,
      sede_id: e.sedes.lima,
    });
    // Perfil › Notificaciones pide aceptarlo de nuevo.
    const pref = await yo.get('/me/preferencias').expect(200);
    expect(c(pref)).toEqual({
      acepta_whatsapp: false,
      fecha_aceptacion_whatsapp: null,
      celular: '+51912345678',
    });
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { entidad_id: norma.id, accion: 'usuario.editar_perfil' },
    });
    expect(auditoria?.antes).toMatchObject({ celular: '+51987654321', acepta_whatsapp: true });
    expect(auditoria?.despues).toMatchObject({ celular: '+51912345678', acepta_whatsapp: false });
  });

  it('CP-USR-18: el mismo celular no retira el consentimiento', async () => {
    const t = await trabajador({ celular: '+51987654321', acepta: true });
    await como(t.id).patch('/me', { celular: '987 654 321' }).expect(200);
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: t.id } });
    expect(u.acepta_whatsapp).toBe(true);
  });

  // ── CP-USR-19 ─────────────────────────────────────────────────────────────

  it('CP-USR-19, RN-ACT-06, RN-NOT-03: el código llega solo al correo nuevo; el errado no cambia nada y el correcto cambia el correo y avisa al anterior', async () => {
    const anterior = unico('norma');
    const nuevo = unico('norma.ruiz');
    const norma = await trabajador({ email: anterior });
    await bd.usuario.update({ where: { id: norma.id }, data: { correo_invalido_en: new Date() } });
    const yo = como(norma.id);
    const alAnterior = (await correosA(anterior)).length;

    const inicio = Date.now();
    const r = await yo.patch('/me', { email: `  ${nuevo.toUpperCase()} ` }).expect(202);
    expect(c(r)).toEqual({ correo_nuevo: nuevo, vigencia_min: 10 });
    const codigo = await codigoDe(nuevo);
    expect((await correosA(anterior)).length).toBe(alAnterior);
    const pedido = await bd.cambioCorreo.findFirstOrThrow({ where: { usuario_id: norma.id } });
    expect(pedido.correo_nuevo).toBe(nuevo);
    expect(pedido.otp_hash).not.toContain(codigo);
    const vence = pedido.otp_expira_en.getTime() - inicio;
    expect(vence).toBeGreaterThan(9 * 60_000);
    expect(vence).toBeLessThanOrEqual(10 * 60_000 + 5_000);
    // El correo aún no cambia; GET /me muestra el pedido.
    expect(c(await yo.get('/me').expect(200))).toMatchObject({
      email: anterior,
      correo_pendiente: nuevo,
    });

    const errado = await yo
      .post('/me/correo/confirmar', { codigo: otroCodigo(codigo) })
      .expect(422);
    expect(campos(errado)).toEqual([
      expect.objectContaining({ campo: 'codigo', mensaje: MENSAJES_ACTIVACION.codigoIncorrecto }),
    ]);
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } })).email).toBe(anterior);

    await yo.post('/me/correo/confirmar', { codigo }).expect(204);
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: norma.id } });
    expect(u.email).toBe(nuevo);
    expect(u.correo_invalido_en).toBeNull();
    expect(u.correo_verificado_en?.getTime()).toBeGreaterThanOrEqual(inicio);
    const aviso = (await correosA(anterior)).at(-1);
    expect(aviso?.asunto).toBe('Cambiaste el correo de tu cuenta');
    expect(aviso?.texto).toContain(nuevo);
    // El código ya usado no vuelve a servir.
    await yo.post('/me/correo/confirmar', { codigo }).expect(422);
    expect(
      await bd.registroAuditoria.count({
        where: {
          entidad_id: norma.id,
          accion: { in: ['usuario.correo_pedido', 'usuario.editar_perfil'] },
        },
      }),
    ).toBe(2);
  });

  it('CP-USR-19, RN-USR-03: otra cuenta con contraseña de la empresa recibe 409 CONFLICTO al pedir y al confirmar', async () => {
    const libre = unico('compartido');
    const ana = await trabajador({ nombres: 'Ana' });
    const luis = await trabajador({ nombres: 'Luis' });
    // Ana pide el correo libre; mientras tanto Luis lo toma (el pedido de Ana no lo reserva).
    await como(ana.id).patch('/me', { email: libre }).expect(202);
    const codigoAna = await codigoDe(libre);
    await como(luis.id).patch('/me', { email: libre }).expect(202);
    await como(luis.id)
      .post('/me/correo/confirmar', { codigo: await codigoDe(libre) })
      .expect(204);

    const alConfirmar = await como(ana.id)
      .post('/me/correo/confirmar', { codigo: codigoAna })
      .expect(409);
    expect(c(alConfirmar).error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: MENSAJE_CORREO_DUPLICADO,
    });
    const alPedir = await como(ana.id).patch('/me', { email: libre }).expect(409);
    expect(c(alPedir).error.codigo).toBe('CONFLICTO');
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: ana.id } })).email).toBe(ana.email);

    // En otra empresa el mismo correo sí vale (único por empresa, decisión #116).
    const otra = await trabajador({ empresa: e.arequipa, nombres: 'José' });
    await como(otra.id).patch('/me', { email: libre }).expect(202);
  });

  it('CP-USR-19, RN-ACT-05: un correo que ya está en 2 cuentas responde 409 CORREO_LIMITE al pedir y al confirmar', async () => {
    const lleno = unico('lleno');
    await trabajador({ email: lleno, empresa: e.arequipa, pin: true });
    await trabajador({ email: lleno, empresa: e.mineraSur, pin: true });
    const t = await trabajador({ pin: true, nombres: 'Pedro' });
    const r = await como(t.id).patch('/me', { email: lleno }).expect(409);
    expect(c(r).error).toMatchObject({
      codigo: 'CORREO_LIMITE',
      mensaje: MENSAJES_ACTIVACION.correoLimite,
    });
    expect(await bd.cambioCorreo.count({ where: { usuario_id: t.id } })).toBe(0);

    // Al confirmar se vuelve a revisar: entre el pedido y la confirmación el correo llegó a 2.
    const casi = unico('casi');
    const conClave = await trabajador({ nombres: 'Lucía' });
    await como(conClave.id).patch('/me', { email: casi }).expect(202);
    const codigo = await codigoDe(casi);
    await trabajador({ email: casi, empresa: e.arequipa, pin: true });
    await trabajador({ email: casi, empresa: e.mineraSur, pin: true });
    const alConfirmar = await como(conClave.id)
      .post('/me/correo/confirmar', { codigo })
      .expect(409);
    expect(c(alConfirmar).error).toMatchObject({
      codigo: 'CORREO_LIMITE',
      mensaje: MENSAJE_CORREO_LIMITE,
    });
  });

  it('CP-USR-19, P-155: el cuarto pedido de la hora responde 429 LIMITE con Retry-After y no envía nada; solo vale el último código', async () => {
    const t = await trabajador({});
    const yo = como(t.id);
    const correos = [unico('uno'), unico('dos'), unico('tres'), unico('cuatro')];
    const codigos: string[] = [];
    for (const destino of correos.slice(0, 3)) {
      await yo.patch('/me', { email: destino }).expect(202);
      codigos.push(await codigoDe(destino));
    }
    const cuarto = await yo.patch('/me', { email: correos[3] }).expect(429);
    expect(c(cuarto).error).toMatchObject({
      codigo: 'LIMITE',
      mensaje: 'Ya pediste 3 códigos. Espera una hora.',
    });
    const espera = Number(cuarto.headers['retry-after']);
    expect(espera).toBeGreaterThan(3500);
    expect(espera).toBeLessThanOrEqual(3600);
    expect(await correosA(correos[3] ?? '')).toHaveLength(0);
    expect(await bd.cambioCorreo.count({ where: { usuario_id: t.id } })).toBe(3);

    // Solo vale el último: el primer código ya no sirve aunque no haya vencido.
    if (codigos[0] !== codigos[2]) {
      await yo.post('/me/correo/confirmar', { codigo: codigos[0] }).expect(422);
    }
    await yo.post('/me/correo/confirmar', { codigo: codigos[2] }).expect(204);
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: t.id } })).email).toBe(correos[2]);
  });

  it('RN-ACT-06: al tercer código errado hay que pedir otro, y un código vencido no sirve', async () => {
    const t = await trabajador({});
    const yo = como(t.id);
    const destino = unico('intentos');
    await yo.patch('/me', { email: destino }).expect(202);
    const codigo = await codigoDe(destino);
    for (let i = 0; i < 3; i++) {
      await yo.post('/me/correo/confirmar', { codigo: otroCodigo(codigo) }).expect(422);
    }
    await yo.post('/me/correo/confirmar', { codigo }).expect(422);
    expect(c(await yo.get('/me')).correo_pendiente).toBeNull();

    const otro = unico('vencido');
    await yo.patch('/me', { email: otro }).expect(202);
    const codigo2 = await codigoDe(otro);
    await bd.cambioCorreo.updateMany({
      where: { usuario_id: t.id, correo_nuevo: otro },
      data: { otp_expira_en: new Date(Date.now() - 1000) },
    });
    const vencido = await yo.post('/me/correo/confirmar', { codigo: codigo2 }).expect(422);
    expect(JSON.stringify(vencido.body)).toContain('El código venció. Pide uno nuevo.');
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: t.id } })).email).toBe(t.email);
  });

  it('CP-USR-19, RN-ACT-07: tras confirmar, «Olvidé mi PIN» envía el código al correo nuevo', async () => {
    const anterior = unico('norma.pin');
    const nuevo = unico('norma.ruiz.pin');
    const norma = await trabajador({ email: anterior, pin: true });
    const poliza = await bd.polizaSctr.create({
      data: {
        empresa_id: e.andina,
        numero: `SCTR-PF-${randomUUID().slice(0, 8)}`,
        vigencia_desde: new Date(Date.now() - 30 * 86_400_000),
        vigencia_hasta: new Date(Date.now() + 300 * 86_400_000),
        estado: 'vigente',
        trabajadores_planilla: 0,
      },
    });
    const codigoEnlace = `PF-${randomUUID().slice(0, 8).toUpperCase()}`;
    const enlace = await bd.enlaceActivacion.create({
      data: {
        empresa_id: e.andina,
        poliza_id: poliza.id,
        codigo: codigoEnlace,
        url: `https://escuela.prueba.pe/a/${codigoEnlace}`,
        qr_png_key: `qr/${codigoEnlace}.png`,
        activo: true,
      },
    });
    await bd.activacion.create({
      data: {
        usuario_id: norma.id,
        enlace_id: enlace.id,
        canal_origen: 'qr_constancia',
        paso: 'completada',
        correo: anterior,
        completada_en: new Date(),
      },
    });
    const yo = como(norma.id);
    expect(c(await yo.get('/me').expect(200)).ingreso).toBe('pin');
    await yo.patch('/me', { email: nuevo }).expect(202);
    await yo.post('/me/correo/confirmar', { codigo: await codigoDe(nuevo) }).expect(204);

    const antesNuevo = (await correosA(nuevo)).length;
    const antesAnterior = (await correosA(anterior)).length;
    await request(servidor)
      .post('/v1/auth/pin/recuperar')
      .send({ tipo_documento: 'dni', nro_documento: norma.dni })
      .expect(202);
    expect((await correosA(nuevo)).length).toBe(antesNuevo + 1);
    expect((await correosA(anterior)).length).toBe(antesAnterior);
  });

  it('aislamiento: el código de una persona no sirve a otra y GET /me solo muestra el pedido propio', async () => {
    const a = await trabajador({ nombres: 'Rosa' });
    const b = await trabajador({ nombres: 'Elena' });
    const destino = unico('ajeno');
    await como(a.id).patch('/me', { email: destino }).expect(202);
    const codigo = await codigoDe(destino);
    await como(b.id).post('/me/correo/confirmar', { codigo }).expect(422);
    expect(c(await como(b.id).get('/me')).correo_pendiente).toBeNull();
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: b.id } })).email).toBe(b.email);
    // La RLS de cambio_correo: con el contexto de la otra persona no se ve el pedido.
    const visto = await app
      .get(BaseDatos)
      .conContexto({ nivel: 'empresa', empresaId: e.andina, usuarioId: b.id }, (tx) =>
        tx.cambioCorreo.count({ where: { usuario_id: a.id } }),
      );
    expect(visto).toBe(0);
  });

  it('con la contraseña por cambiar, PATCH /me responde 403 (decisión #130)', async () => {
    const t = await trabajador({});
    await bd.usuario.update({ where: { id: t.id }, data: { debe_cambiar_password: true } });
    await como(t.id).patch('/me', { celular: '912345678' }).expect(403);
    await como(t.id).get('/me').expect(200);
  });

  // ── CP-USR-20 ─────────────────────────────────────────────────────────────

  it('CP-USR-20, RN-ACT-07, RN-SEG-03: PIN actual errado 422 sin sumar intentos, PIN trivial 422 y el PIN válido cierra la otra sesión', async () => {
    const juan = await trabajador({ pin: true, nombres: 'Juan Alberto' });
    // Sesión en otro celular.
    const otra = randomUUID();
    await bd.sesionAcceso.create({
      data: {
        id: otra,
        familia_id: otra,
        usuario_id: juan.id,
        refresh_hash: `prueba-${otra}`,
        expira_en: new Date(Date.now() + 86_400_000),
      },
    });
    const yo = como(juan.id);
    expect(c(await yo.get('/me').expect(200)).ingreso).toBe('pin');

    const errado = await yo
      .post('/me/pin', { pin_actual: '999999', pin_nuevo: '583920' })
      .expect(422);
    expect(campos(errado)).toEqual([
      expect.objectContaining({ campo: 'pin_actual', mensaje: MENSAJE_PIN_ACTUAL_INCORRECTO }),
    ]);
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: juan.id } })).intentos_fallidos).toBe(
      0,
    );

    const trivial = await yo.post('/me/pin', { pin_actual: PIN, pin_nuevo: '123456' }).expect(422);
    expect(campos(trivial)).toEqual([
      expect.objectContaining({ campo: 'pin_nuevo', mensaje: MENSAJE_PIN_TRIVIAL }),
    ]);
    // Cuatro dígitos seguidos del DNI tampoco (RN-ACT-07).
    await yo
      .post('/me/pin', { pin_actual: PIN, pin_nuevo: `${juan.dni.slice(0, 4)}05` })
      .expect(422);

    await yo.post('/me/pin', { pin_actual: PIN, pin_nuevo: '583920' }).expect(204);
    const sesion = await bd.sesionAcceso.findUniqueOrThrow({ where: { id: otra } });
    expect(sesion.revocada_en).not.toBeNull();
    // Ingresa con el PIN nuevo y ya no con el anterior.
    await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: juan.dni, clave: '583920' })
      .expect(200);
    await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: juan.dni, clave: PIN })
      .expect(401);
    expect(
      await bd.registroAuditoria.count({ where: { entidad_id: juan.id, accion: 'pin.cambiar' } }),
    ).toBe(1);
  });

  it('CP-USR-20, P-135: «Cambiar PIN» es solo de las cuentas con PIN y del rol trabajador', async () => {
    const conClave = await trabajador({});
    const r = await como(conClave.id)
      .post('/me/pin', { pin_actual: PIN, pin_nuevo: '583920' })
      .expect(403);
    expect(c(r).error.codigo).toBe('SIN_PERMISO');
    await como(e.usuarios.supervisorLima)
      .post('/me/pin', { pin_actual: PIN, pin_nuevo: '583920' })
      .expect(403);
    await como(e.usuarios.superadmin)
      .post('/me/pin', { pin_actual: PIN, pin_nuevo: '583920' })
      .expect(403);
  });

  // ── CP-USR-21 ─────────────────────────────────────────────────────────────

  it('CP-USR-21, RN-SEG-02, RN-NOT-05: el supervisor cambia su contraseña; el admin de FeSeguros acepta WhatsApp; el superadmin no tiene Notificaciones', async () => {
    const sup = e.usuarios.supervisorLima;
    await bd.usuario.update({
      where: { id: sup },
      data: { password_hash: await hashArgon2(CLAVE) },
    });
    expect(c(await como(sup).get('/me').expect(200))).toMatchObject({
      portal: 'admin',
      ingreso: 'password',
    });
    await como(sup).get('/me/preferencias').expect(200);
    await como(sup)
      .post('/me/password', { password_actual: CLAVE, password_nueva: 'Supervisa2027' })
      .expect(204);

    const aa = e.usuarios.adminFeSeguros;
    await como(aa).patch('/me', { celular: '987654321' }).expect(200);
    const antes = Date.now();
    const r = await como(aa).patch('/me/preferencias', { acepta_whatsapp: true }).expect(200);
    expect(c(r)).toMatchObject({ acepta_whatsapp: true, celular: '+51987654321' });
    const u = await bd.usuario.findUniqueOrThrow({ where: { id: aa } });
    expect(u.acepta_whatsapp).toBe(true);
    expect(u.whatsapp_registrado_por).toBe(aa);
    expect(u.fecha_aceptacion_whatsapp?.getTime()).toBeGreaterThanOrEqual(antes - 1000);

    const sa = e.usuarios.superadmin;
    expect(c(await como(sa).get('/me').expect(200)).portal).toBe('consola');
    await como(sa).get('/me/preferencias').expect(403);
    await como(sa).patch('/me/preferencias', { acepta_whatsapp: true }).expect(403);
  });

  it('CP-USR-21: el admin de aseguradora y el superadmin cambian su correo con el código (cuentas sin empresa)', async () => {
    const destino = unico('consola');
    const aa = e.usuarios.adminFeSeguros;
    await como(aa).patch('/me', { email: destino }).expect(202);
    await como(aa)
      .post('/me/correo/confirmar', { codigo: await codigoDe(destino) })
      .expect(204);
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: aa } })).email).toBe(destino);
    // RN-USR-03: entre las cuentas sin empresa el correo es único.
    const r = await como(e.usuarios.superadmin).patch('/me', { email: destino }).expect(409);
    expect(c(r).error.codigo).toBe('CONFLICTO');
  });

  // ── Limpieza a los 7 días (P-155 #319) ──────────────────────────────────────

  it('P-155: la depuración diaria borra los pedidos de cambio de correo con más de 7 días y deja los demás', async () => {
    const t = await trabajador({});
    // 03:00 de Lima del 15/12/2026 (08:00 UTC), hora de la depuración diaria.
    const ahora = new Date('2026-12-15T08:00:00.000Z');
    const fila = (creado: string) =>
      bd.cambioCorreo.create({
        data: {
          usuario_id: t.id,
          correo_nuevo: unico('viejo'),
          otp_hash: 'x',
          otp_expira_en: new Date(new Date(creado).getTime() + 600_000),
          creado_en: new Date(creado),
        },
      });
    const viejo = await fila('2026-12-08T07:59:00.000Z'); // 02:59 de Lima del 08/12: 7 días y 1 min
    const reciente = await fila('2026-12-08T08:01:00.000Z'); // 03:01 de Lima del 08/12
    await app.get(BaseDatos).conSistema((tx) => depurarCambiosCorreo(tx, ahora));
    expect(await bd.cambioCorreo.findUnique({ where: { id: viejo.id } })).toBeNull();
    expect(await bd.cambioCorreo.findUnique({ where: { id: reciente.id } })).not.toBeNull();
  });
});
