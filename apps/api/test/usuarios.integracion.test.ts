import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, ejecutarConAlcance, type PrismaClient } from '@novit/db';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { CONFIGURACION, type Configuracion } from '../src/configuracion/configuracion.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { TEMA_IMPORTACION } from '../src/usuarios/importaciones.service.js';
import { TEMA_ENVIO } from '../src/notificaciones/notificaciones.service.js';
import { hashToken } from '../src/usuarios/alta.js';
import { generarLibroUsuarios, generarPlantilla } from '../src/usuarios/plantilla-usuarios.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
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

// HU-A02 (#60) contra PostgreSQL real, con la RLS de #52 y tokens de acceso como los del login (#139).
// Cubre RN-USR-01 a RN-USR-09, RN-ORG-04, RN-ORG-05, RN-SEG-08 y los casos CP-USR-01 a CP-USR-06,
// CP-SEG-09 y CP-SEG-10 (en usuarios y sedes).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

describe('HU-A02 · Usuarios, sedes y puestos (#60)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let colas: ColasMemoria;
  let correo: CorreoLocal;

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
    colas = app.get(SERVICIO_COLAS);
    correo = correoLocalDe(app);
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string | null) => {
    const conSesion = (r: request.Test) =>
      usuarioId === null ? r : r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => conSesion(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object) =>
        conSesion(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo: object) =>
        conSesion(request(servidor).patch(`/v1${ruta}`)).send(cuerpo),
      delete: (ruta: string) => conSesion(request(servidor).delete(`/v1${ruta}`)),
      subir: (ruta: string, archivo: Buffer, nombre: string) =>
        conSesion(request(servidor).post(`/v1${ruta}`)).attach('archivo', archivo, nombre),
    };
  };

  let dniSecuencia = 30_000_000 + Math.floor(Math.random() * 60_000_000);
  const nuevoDni = () => String((dniSecuencia += 1));

  const alta = (extra: Record<string, unknown> = {}) => ({
    tipo_documento: 'dni',
    nro_documento: nuevoDni(),
    nombres: 'Carlos',
    apellido_paterno: 'Ramos',
    apellido_materno: 'Quispe',
    celular: '987001001',
    sede_id: e.sedes.lima,
    puesto_id: e.puestos.soldador,
    ...extra,
  });

  const campo = (
    cuerpo: { error: { fields?: { campo: string; mensaje: string }[] } },
    nombre: string,
  ) => cuerpo.error.fields?.find((f) => f.campo === nombre)?.mensaje;

  // ── Alta (RN-USR-01 a RN-USR-05) ────────────────────────────────────────────

  it('CP-USR-01: operario sin correo queda invitado con WhatsApp registrado por el admin y enlace para copiar', async () => {
    const enviadosAntes = correo.enviados.length;
    const r = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ nro_documento: '41671945', acepta_whatsapp: true }),
    );
    expect(r.status).toBe(201);
    expect(r.body.usuario).toMatchObject({
      estado: 'invitado',
      origen: 'manual',
      email: null,
      celular: '+51987001001',
    });
    expect(r.body.usuario.roles).toEqual([
      { clave: 'trabajador', sede_id: null, aprueba_activacion: false },
    ]);
    expect(r.body.invitacion.enviada_por_correo).toBe(false);
    const enlace = String(r.body.invitacion.enlace);
    expect(enlace).toMatch(/^http:\/\/localhost:3000\/activar\/[A-Za-z0-9_-]{43}$/);
    const dias = (new Date(r.body.invitacion.expira_en).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.99);
    expect(dias).toBeLessThanOrEqual(7);

    const guardado = await bd.usuario.findUniqueOrThrow({ where: { id: r.body.usuario.id } });
    expect(guardado.acepta_whatsapp).toBe(true);
    expect(guardado.whatsapp_registrado_por).toBe(e.usuarios.adminAndina);
    expect(guardado.fecha_aceptacion_whatsapp).not.toBeNull();
    // Decisión #115: solo se guarda el hash del token.
    const token = enlace.split('/').pop() ?? '';
    const tokens = await bd.tokenAcceso.findMany({ where: { usuario_id: guardado.id } });
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({
      tipo: 'invitacion',
      token_hash: createHash('sha256').update(token).digest('hex'),
      emitido_por: null,
    });
    await colas.esperarVacia();
    expect(correo.enviados.length).toBe(enviadosAntes);
  });

  it('RN-USR-05: con correo, la invitación sale por correo (job) y no devuelve el enlace', async () => {
    const email = e.correo('jefe.planta');
    const r = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ puesto_id: e.puestos.jefe, email: email.toUpperCase(), celular: null }),
    );
    expect(r.status).toBe(201);
    expect(r.body.usuario.email).toBe(email);
    expect(r.body.invitacion).toMatchObject({ enviada_por_correo: true });
    expect(r.body.invitacion.enlace).toBeUndefined();
    await colas.esperarVacia();
    const enviado = correo.enviados.find((m) => m.para.includes(email));
    expect(enviado?.asunto).toBe('Tu invitación a la Escuela de Prevención');
    expect(enviado?.texto).toMatch(/\/activar\/[A-Za-z0-9_-]{43}/);
  });

  it('CP-USR-02: gerente sin correo → «Ingresa un correo válido.» y no guarda', async () => {
    const nro = nuevoDni();
    const r = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ nro_documento: nro, puesto_id: e.puestos.gerente, email: '' }),
    );
    expect(r.status).toBe(422);
    expect(r.body.error.codigo).toBe('VALIDACION');
    expect(campo(r.body, 'email')).toBe('Ingresa un correo válido.');
    expect(await bd.usuario.count({ where: { empresa_id: e.andina, nro_documento: nro } })).toBe(0);
  });

  it('CP-USR-03: documento duplicado en la empresa → 409; en otra empresa se permite (decisión #4)', async () => {
    const primero = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ nro_documento: '45392423' }),
    );
    expect(primero.status).toBe(201);
    const r = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ nro_documento: '45392423' }),
    );
    expect(r.status).toBe(409);
    expect(r.body.error).toEqual({
      codigo: 'CONFLICTO',
      mensaje: 'Ya existe un trabajador con ese documento.',
    });
    const otra = await como(e.usuarios.adminArequipa).post(
      '/usuarios',
      alta({
        nro_documento: '45392423',
        sede_id: e.sedes.cayma,
        puesto_id: e.puestos.soldadorArequipa,
      }),
    );
    expect(otra.status).toBe(201);
  });

  it('CP-USR-04: celular 887001001 → «Ingresa un celular de 9 dígitos que empiece con 9.»', async () => {
    const r = await como(e.usuarios.adminAndina).post('/usuarios', alta({ celular: '887001001' }));
    expect(r.status).toBe(422);
    expect(campo(r.body, 'celular')).toBe('Ingresa un celular de 9 dígitos que empiece con 9.');
  });

  it('RN-USR-01 y RN-USR-02: DNI inválido, nombre con números y sin correo ni celular, todo por campo', async () => {
    const r = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ nro_documento: '1234', nombres: 'Carl0s', celular: '' }),
    );
    expect(r.status).toBe(422);
    expect(campo(r.body, 'nro_documento')).toBe('Ingresa un DNI de 8 dígitos.');
    expect(campo(r.body, 'nombres')).toMatch(/solo letras/);
    expect(campo(r.body, 'celular')).toBe('Ingresa un celular de 9 dígitos que empiece con 9.');
  });

  it('decisiones #116 y #117: correo único por empresa y como máximo en 2 cuentas (CORREO_LIMITE)', async () => {
    const email = e.correo('compartido');
    const jefe = { puesto_id: e.puestos.jefe, email, celular: null };
    expect((await como(e.usuarios.adminAndina).post('/usuarios', alta(jefe))).status).toBe(201);
    const repetido = await como(e.usuarios.adminAndina).post('/usuarios', alta(jefe));
    expect(repetido.status).toBe(409);
    expect(repetido.body.error).toEqual({
      codigo: 'CONFLICTO',
      mensaje: 'Ya existe un usuario con ese correo en la empresa.',
    });
    const enArequipa = await como(e.usuarios.adminArequipa).post(
      '/usuarios',
      alta({ ...jefe, puesto_id: e.puestos.soldadorArequipa, sede_id: e.sedes.cayma }),
    );
    expect(enArequipa.status).toBe(201);
    // Tercera cuenta en otra empresa: CORREO_LIMITE.
    const tercera = await como(e.usuarios.superadmin).post('/usuarios', {
      ...alta(jefe),
      empresa_id: e.mineraSur,
      sede_id: (await bd.sede.create({ data: { empresa_id: e.mineraSur, nombre: 'Mina Sur' } })).id,
      puesto_id: (
        await bd.puesto.create({
          data: {
            empresa_id: e.mineraSur,
            nombre: 'Supervisor de mina',
            nivel: 'supervision',
            alto_riesgo: true,
          },
        })
      ).id,
    });
    expect(tercera.status).toBe(409);
    expect(tercera.body.error).toEqual({
      codigo: 'CORREO_LIMITE',
      mensaje: 'Este correo ya está en 2 cuentas. Usa otro correo.',
    });
  });

  it('B7 (#143): tres altas simultáneas con el mismo correo en tres empresas: dos se crean y la tercera responde CORREO_LIMITE', async () => {
    const email = e.correo('simultaneo');
    const sedeSur = await bd.sede.create({
      data: { empresa_id: e.mineraSur, nombre: 'Mina Sur B7' },
    });
    const puestoSur = await bd.puesto.create({
      data: {
        empresa_id: e.mineraSur,
        nombre: 'Operador B7',
        nivel: 'operativo',
        alto_riesgo: true,
      },
    });
    const respuestas = await Promise.all([
      como(e.usuarios.adminAndina).post(
        '/usuarios',
        alta({ email, celular: null, puesto_id: e.puestos.jefe }),
      ),
      como(e.usuarios.adminArequipa).post(
        '/usuarios',
        alta({
          email,
          celular: null,
          puesto_id: e.puestos.soldadorArequipa,
          sede_id: e.sedes.cayma,
        }),
      ),
      como(e.usuarios.superadmin).post('/usuarios', {
        ...alta({ email, celular: null }),
        empresa_id: e.mineraSur,
        sede_id: sedeSur.id,
        puesto_id: puestoSur.id,
      }),
    ]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 201, 409]);
    const rechazo = respuestas.find((r) => r.status === 409);
    expect(rechazo?.body.error.codigo).toBe('CORREO_LIMITE');
    expect(await bd.usuario.count({ where: { email, eliminado_en: null } })).toBe(2);
  });

  it('RN-SEG-08: el supervisor y el admin_aseguradora no crean usuarios (403); el superadmin indica la empresa', async () => {
    expect((await como(e.usuarios.supervisorLima).post('/usuarios', alta())).status).toBe(403);
    expect((await como(e.usuarios.adminFeSeguros).post('/usuarios', alta())).status).toBe(403);
    const sinEmpresa = await como(e.usuarios.superadmin).post('/usuarios', alta());
    expect(sinEmpresa.status).toBe(422);
    expect(campo(sinEmpresa.body, 'empresa_id')).toBe('Elige la empresa.');
    expect(
      (await como(e.usuarios.superadmin).post('/usuarios', { ...alta(), empresa_id: e.andina }))
        .status,
    ).toBe(201);
    // El admin_empresa no crea en otra empresa ni con una sede ajena.
    expect(
      (await como(e.usuarios.adminAndina).post('/usuarios', { ...alta(), empresa_id: e.arequipa }))
        .status,
    ).toBe(404);
    const sedeAjena = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ sede_id: e.sedes.cayma }),
    );
    expect(sedeAjena.status).toBe(422);
    expect(campo(sedeAjena.body, 'sede_id')).toBe('Elige una sede de la empresa.');
    expect((await como(null).post('/usuarios', alta())).status).toBe(401);
  });

  // ── Invitación (RN-USR-05, decisión #115) ──────────────────────────────────

  it('RN-USR-05: reenviar emite un enlace nuevo y anula el anterior; el segundo en la hora → 429 LIMITE', async () => {
    const creado = await como(e.usuarios.adminAndina).post('/usuarios', alta());
    const id = creado.body.usuario.id as string;
    const r1 = await como(e.usuarios.adminAndina).post(`/usuarios/${id}/reenviar-invitacion`, {
      canal: 'copiar',
    });
    expect(r1.status).toBe(200);
    expect(r1.body.enlace).not.toBe(creado.body.invitacion.enlace);
    const tokens = await bd.tokenAcceso.findMany({
      where: { usuario_id: id },
      orderBy: { creado_en: 'asc' },
    });
    expect(tokens).toHaveLength(2);
    expect(tokens[0]?.anulado_en).not.toBeNull();
    expect(tokens[1]).toMatchObject({ anulado_en: null, emitido_por: e.usuarios.adminAndina });

    const r2 = await como(e.usuarios.adminAndina).post(`/usuarios/${id}/reenviar-invitacion`, {});
    expect(r2.status).toBe(429);
    expect(r2.body.error).toEqual({
      codigo: 'LIMITE',
      mensaje: 'Ya reenviaste la invitación. Podrás hacerlo de nuevo en una hora.',
    });
    expect(Number(r2.headers['retry-after'])).toBeGreaterThan(3500);
    // Sin correo no se puede pedir el envío por correo.
    const otro = await como(e.usuarios.adminAndina).post('/usuarios', alta());
    const sinCorreo = await como(e.usuarios.adminAndina).post(
      `/usuarios/${otro.body.usuario.id as string}/reenviar-invitacion`,
      { canal: 'correo' },
    );
    expect(sinCorreo.status).toBe(422);
  });

  it('RN-USR-05: solo se reenvía a un usuario invitado (409)', async () => {
    const r = await como(e.usuarios.adminAndina).post(
      `/usuarios/${e.usuarios.rosaLima}/reenviar-invitacion`,
      {},
    );
    expect(r.status).toBe(409);
    expect(r.body.error.mensaje).toBe('Solo se reenvía la invitación a un usuario invitado.');
  });

  // ── Baja (RN-USR-06) ───────────────────────────────────────────────────────

  it('CP-USR-05 / RN-USR-06: desactivar deja inactivo, anula la invitación, revoca sesiones y ya no ingresa', async () => {
    const creado = await como(e.usuarios.adminAndina).post('/usuarios', alta());
    const id = creado.body.usuario.id as string;
    const activo = e.usuarios.elenaCallao;
    await bd.sesionAcceso.create({
      data: {
        usuario_id: activo,
        refresh_hash: randomUUID(),
        expira_en: new Date(Date.now() + 86_400_000),
      },
    });

    const r = await como(e.usuarios.adminAndina).post(`/usuarios/${id}/desactivar`);
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('inactivo');
    expect(await bd.tokenAcceso.count({ where: { usuario_id: id, anulado_en: null } })).toBe(0);

    const r2 = await como(e.usuarios.adminAndina).post(`/usuarios/${activo}/desactivar`);
    expect(r2.body.estado).toBe('inactivo');
    expect(await bd.sesionAcceso.count({ where: { usuario_id: activo, revocada_en: null } })).toBe(
      0,
    );
    // Ya no puede ingresar: la sesión de un inactivo no existe.
    expect((await como(activo).get('/usuarios')).status).toBe(401);
    // El historial se conserva: el usuario sigue en la base y en la lista con su estado.
    const lista = await como(e.usuarios.adminAndina).get('/usuarios?estado=inactivo');
    expect(lista.body.datos.map((u: { id: string }) => u.id)).toEqual(
      expect.arrayContaining([id, activo]),
    );
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { entidad_id: activo, accion: 'usuario.desactivar' },
    });
    expect(auditoria).toMatchObject({ usuario_id: e.usuarios.adminAndina, empresa_id: e.andina });
    // 08: inactivo → inactivo no está listado.
    const otraVez = await como(e.usuarios.adminAndina).post(`/usuarios/${activo}/desactivar`);
    expect(otraVez.status).toBe(409);
    expect(otraVez.body.error.codigo).toBe('TRANSICION_INVALIDA');
  });

  it('CP-USR-05 / RN-USR-06: la baja cierra sin nota las matrículas abiertas y conserva las aprobadas', async () => {
    const creado = await como(e.usuarios.adminAndina).post('/usuarios', alta());
    const id = creado.body.usuario.id as string;
    const categoria = await crearCategoria(bd, 'Baja');
    const curso = async (titulo: string) =>
      (await crearCurso(bd, { categoria, titulo, empresa: e.andina })).id;
    const abiertas = {
      no_iniciado: await crearMatricula(bd, {
        empresa: e.andina,
        usuario: id,
        curso: await curso('Uso de extintores'),
        estado: 'no_iniciado',
      }),
      en_curso: await crearMatricula(bd, {
        empresa: e.andina,
        usuario: id,
        curso: await curso('Trabajos en altura'),
        estado: 'en_curso',
        avance: 40,
      }),
      desaprobado: await crearMatricula(bd, {
        empresa: e.andina,
        usuario: id,
        curso: await curso('Espacios confinados'),
        estado: 'desaprobado',
        avance: 100,
        nota_final: 10,
      }),
    };
    const aprobada = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: id,
      curso: await curso('Seguridad y Salud en el Trabajo'),
      estado: 'aprobado',
      avance: 100,
      nota_final: 17,
    });

    const r = await como(e.usuarios.adminAndina).post(`/usuarios/${id}/desactivar`);
    expect(r.status).toBe(200);

    const matriculas = await bd.matricula.findMany({
      where: { usuario_id: id },
      select: { id: true, estado: true, nota_final: true },
    });
    const porId = new Map(matriculas.map((m) => [m.id, m]));
    for (const m of Object.values(abiertas)) expect(porId.get(m)?.estado).toBe('cerrado');
    expect(porId.get(abiertas.en_curso)?.nota_final).toBeNull();
    expect(porId.get(aprobada)).toMatchObject({ estado: 'aprobado' });
    expect(Number(porId.get(aprobada)?.nota_final)).toBe(17);
  });

  // ── Roles (RN-USR-08, RN-USR-09) ───────────────────────────────────────────

  it('RN-USR-08: nadie cambia su propio rol ni se desactiva; el admin_empresa no asigna superadmin', async () => {
    const propio = await como(e.usuarios.adminAndina).patch(`/usuarios/${e.usuarios.adminAndina}`, {
      roles: [{ clave: 'trabajador' }],
    });
    expect(propio.status).toBe(403);
    expect(propio.body.error).toEqual({
      codigo: 'SIN_PERMISO',
      mensaje: 'No puedes cambiar tu propio acceso.',
    });
    const baja = await como(e.usuarios.adminAndina).post(
      `/usuarios/${e.usuarios.adminAndina}/desactivar`,
    );
    expect(baja.status).toBe(403);
    expect(baja.body.error.mensaje).toBe('No puedes cambiar tu propio acceso.');
    const superadmin = await como(e.usuarios.adminAndina).patch(
      `/usuarios/${e.usuarios.rosaLima}`,
      {
        roles: [{ clave: 'superadmin' }],
      },
    );
    expect(superadmin.status).toBe(403);
  });

  it('decisiones #38 y #58: el supervisor lleva sede y correo verificado; el cambio de rol queda auditado', async () => {
    const sinCorreo = await como(e.usuarios.adminAndina).patch(`/usuarios/${e.usuarios.rosaLima}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'supervisor', sede_id: e.sedes.lima }],
    });
    expect(sinCorreo.status).toBe(422);
    expect(campo(sinCorreo.body, 'roles')).toBe(
      'El rol supervisor solo se asigna a quien tiene correo verificado.',
    );

    const nuevo = await bd.usuario.create({
      data: {
        empresa_id: e.andina,
        sede_id: e.sedes.callao,
        puesto_id: e.puestos.jefe,
        tipo_documento: 'dni',
        nro_documento: nuevoDni(),
        nombres: 'Julia',
        apellido_paterno: 'Paredes',
        email: e.correo('julia.paredes'),
        correo_verificado_en: new Date(),
        debe_cambiar_password: false,
        estado: 'activo',
        origen: 'manual',
      },
    });
    const r = await como(e.usuarios.adminAndina).patch(`/usuarios/${nuevo.id}`, {
      roles: [
        { clave: 'trabajador' },
        { clave: 'supervisor', sede_id: e.sedes.callao, aprueba_activacion: true },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body.roles).toEqual(
      expect.arrayContaining([
        { clave: 'supervisor', sede_id: e.sedes.callao, aprueba_activacion: true },
      ]),
    );
    const registro = await bd.registroAuditoria.findFirst({
      where: { entidad_id: nuevo.id, accion: 'usuario.cambiar_rol' },
    });
    expect(registro?.usuario_id).toBe(e.usuarios.adminAndina);
    expect(registro?.despues).toMatchObject({
      roles: expect.arrayContaining([expect.objectContaining({ clave: 'supervisor' })]),
    });
  });

  it('RN-USR-09: no se quita ni desactiva al último admin activo', async () => {
    const mensaje =
      'La empresa debe tener al menos un admin activo. Nombra a otro admin antes de quitar este.';
    const quitar = await como(e.usuarios.superadmin).patch(
      `/usuarios/${e.usuarios.adminArequipa}`,
      {
        roles: [{ clave: 'trabajador' }],
      },
    );
    expect(quitar.status).toBe(409);
    expect(quitar.body.error).toEqual({ codigo: 'CONFLICTO', mensaje });
    const baja = await como(e.usuarios.superadmin).post(
      `/usuarios/${e.usuarios.adminArequipa}/desactivar`,
    );
    expect(baja.status).toBe(409);
    expect(baja.body.error).toEqual({ codigo: 'CONFLICTO', mensaje });

    expect(
      await bd.usuarioRol.count({
        where: { usuario_id: e.usuarios.adminArequipa, rol: { clave: 'admin_empresa' } },
      }),
    ).toBe(1);
  });

  it('RN-USR-09: con dos cambios simultáneos sobre los dos únicos admins se aplica uno y el otro responde 409', async () => {
    // Aseguradora y empresa propias: la carrera no toca a los admins ni a las empresas que usan las
    // demás pruebas (B4, #185).
    const ruc = () => `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`;
    const aseguradora = await bd.aseguradora.create({
      data: {
        razon_social: `Seguros Cusco ${e.sufijo} S.A.`,
        ruc: ruc(),
        nombre_portal: 'Escuela de Prevención',
        dominio: `${randomUUID()}.prueba.pe`,
        logo_url: 'https://prueba.pe/logo.png',
        color_primario: '#287DA1',
        estado: 'activa',
      },
    });
    const empresa = await bd.empresa.create({
      data: {
        aseguradora_id: aseguradora.id,
        razon_social: `Constructora Cusco ${e.sufijo} S.A.C.`,
        ruc: ruc(),
        rubro: 'construccion',
        origen: 'manual',
        estado: 'activa',
      },
    });
    const sede = await bd.sede.create({ data: { empresa_id: empresa.id, nombre: 'Obra Wanchaq' } });
    const rolAdmin = await bd.rol.findUniqueOrThrow({ where: { clave: 'admin_empresa' } });
    const admin = async (nombres: string, paterno: string) => {
      const u = await bd.usuario.create({
        data: {
          empresa_id: empresa.id,
          sede_id: sede.id,
          tipo_documento: 'dni',
          nro_documento: nuevoDni(),
          nombres,
          apellido_paterno: paterno,
          email: e.correo(`${nombres}.${paterno}`.toLowerCase()),
          correo_verificado_en: new Date(),
          debe_cambiar_password: false,
          estado: 'activo',
          origen: 'manual',
        },
      });
      await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolAdmin.id } });
      return u.id;
    };
    const carmen = await admin('Carmen', 'Huanca');
    const sofia = await admin('Sofia', 'Rojas');

    // Los roles se leen de la base en cada solicitud (#143): si una solicitud confirma antes de que
    // la otra pase el guard, la otra ya no es admin y responde 403, no 409. Para probar de verdad la
    // carrera dentro del servicio, la prueba toma el mismo bloqueo de admins de la empresa
    // (pg_advisory_xact_lock) y lo suelta solo cuando las dos solicitudes esperan en él, es decir,
    // cuando las dos ya pasaron la autorización.
    const [a, b] = await enCarreraBajoBloqueo(bd, `admins:${empresa.id}`, () => [
      como(carmen).patch(`/usuarios/${sofia}`, { roles: [{ clave: 'trabajador' }] }),
      como(sofia).patch(`/usuarios/${carmen}`, { roles: [{ clave: 'trabajador' }] }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const perdedora = a.status === 409 ? a : b;
    expect(perdedora.body.error).toEqual({
      codigo: 'CONFLICTO',
      mensaje:
        'La empresa debe tener al menos un admin activo. Nombra a otro admin antes de quitar este.',
    });
    const admins = await bd.usuario.count({
      where: {
        empresa_id: empresa.id,
        estado: 'activo',
        roles: { some: { rol: { clave: 'admin_empresa' } } },
      },
    });
    expect(admins).toBe(1);
  });

  // ── Alcance (RN-SEG-08, CP-SEG-09, CP-SEG-10) ──────────────────────────────

  it('CP-SEG-09: un usuario de otra empresa responde 404 como uno inexistente, y la RLS tampoco lo devuelve', async () => {
    const ajeno = await como(e.usuarios.adminAndina).get(`/usuarios/${e.usuarios.joseArequipa}`);
    const inexistente = await como(e.usuarios.adminAndina).get(`/usuarios/${randomUUID()}`);
    expect(ajeno.status).toBe(404);
    expect(ajeno.body).toEqual(inexistente.body);
    expect(ajeno.body.error).toEqual({ codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' });
    expect((await como(e.usuarios.adminAndina).get('/usuarios/no-es-uuid')).status).toBe(404);
    for (const r of [
      await como(e.usuarios.adminAndina).patch(`/usuarios/${e.usuarios.joseArequipa}`, {
        nombres: 'Pepe',
      }),
      await como(e.usuarios.adminAndina).post(`/usuarios/${e.usuarios.joseArequipa}/desactivar`),
      await como(e.usuarios.adminAndina).post(
        `/usuarios/${e.usuarios.joseArequipa}/reenviar-invitacion`,
        {},
      ),
      await como(e.usuarios.adminAndina).delete(`/sedes/${e.sedes.cayma}`),
    ]) {
      expect(r.status).toBe(404);
    }
    const lista = await como(e.usuarios.adminAndina).get('/usuarios?por_pagina=100');
    expect(lista.body.datos.every((u: { empresa_id: string }) => u.empresa_id === e.andina)).toBe(
      true,
    );
    // Consulta directa en la BD con el rol de la app (novit_app) y el contexto de Andina.
    const directo = await ejecutarConAlcance(
      bd,
      { nivel: 'empresa', empresaId: e.andina, usuarioId: e.usuarios.adminAndina },
      (tx) => tx.usuario.findFirst({ where: { id: e.usuarios.joseArequipa } }),
    );
    expect(directo).toBeNull();
  });

  it('CP-SEG-10: el supervisor de Planta Lima solo ve usuarios y la sede de Planta Lima', async () => {
    const lista = await como(e.usuarios.supervisorLima).get('/usuarios?por_pagina=100');
    expect(lista.status).toBe(200);
    const ids = lista.body.datos.map((u: { id: string }) => u.id);
    expect(ids).toContain(e.usuarios.rosaLima);
    expect(ids).not.toContain(e.usuarios.elenaCallao);
    expect(
      lista.body.datos.every((u: { sede: { id: string } }) => u.sede.id === e.sedes.lima),
    ).toBe(true);
    expect(
      (await como(e.usuarios.supervisorLima).get(`/usuarios/${e.usuarios.elenaCallao}`)).status,
    ).toBe(404);
    const sedes = await como(e.usuarios.supervisorLima).get('/sedes');
    expect(sedes.body.map((s: { id: string }) => s.id)).toEqual([e.sedes.lima]);
    // Áreas y puestos: toda su empresa (decisión #58).
    const puestos = await como(e.usuarios.supervisorLima).get('/puestos');
    expect(puestos.body.map((p: { nombre: string }) => p.nombre)).toEqual(
      expect.arrayContaining(['Soldador', 'Gerente General', 'Jefe de planta']),
    );
    expect(
      (await como(e.usuarios.supervisorLima).post('/sedes', { nombre: 'Planta Nueva' })).status,
    ).toBe(403);
    expect((await como(e.usuarios.supervisorLima).get('/roles')).status).toBe(403);
  });

  it('RN-ORG-02: el admin_aseguradora ve los usuarios de sus empresas y no los de otra aseguradora', async () => {
    const lista = await como(e.usuarios.adminFeSeguros).get('/usuarios?por_pagina=100');
    const empresas = new Set(lista.body.datos.map((u: { empresa_id: string }) => u.empresa_id));
    expect([...empresas].sort()).toEqual([e.andina, e.arequipa].sort());
    expect((await como(e.usuarios.adminSur).get(`/usuarios/${e.usuarios.rosaLima}`)).status).toBe(
      404,
    );
    expect(
      (await como(e.usuarios.adminFeSeguros).get(`/usuarios/${e.usuarios.rosaLima}`)).status,
    ).toBe(200);
  });

  it('GET /usuarios busca por nombre o documento y filtra por sede, puesto, estado y rol', async () => {
    const porNombre = await como(e.usuarios.adminAndina).get('/usuarios?q=quisp');
    expect(porNombre.body.datos.map((u: { id: string }) => u.id)).toContain(e.usuarios.rosaLima);
    const porRol = await como(e.usuarios.adminAndina).get('/usuarios?rol=supervisor');
    expect(porRol.body.datos.map((u: { id: string }) => u.id)).toContain(e.usuarios.supervisorLima);
    const porSede = await como(e.usuarios.adminAndina).get(
      `/usuarios?sede_id=${e.sedes.callao}&por_pagina=100`,
    );
    expect(
      porSede.body.datos.every((u: { sede: { id: string } }) => u.sede.id === e.sedes.callao),
    ).toBe(true);
    const pagina = await como(e.usuarios.adminAndina).get('/usuarios?por_pagina=2&page=1');
    expect(pagina.body).toMatchObject({ page: 1, por_pagina: 2 });
    expect(pagina.body.datos).toHaveLength(2);
    expect(pagina.body.total).toBeGreaterThan(2);
  });

  it('GET /roles y /permisos: catálogo del sistema para quien gestiona usuarios', async () => {
    const roles = await como(e.usuarios.adminAndina).get('/roles');
    expect(roles.status).toBe(200);
    expect(roles.body.map((r: { clave: string }) => r.clave)).toEqual([
      'trabajador',
      'supervisor',
      'admin_empresa',
      'admin_aseguradora',
      'superadmin',
    ]);
    const permisos = await como(e.usuarios.adminAndina).get('/permisos');
    expect(permisos.body.map((p: { clave: string }) => p.clave)).toContain('usuario.gestionar');
  });

  // ── Sedes, áreas y puestos (RN-ORG-04, RN-ORG-05) ──────────────────────────

  it('RN-ORG-04: nombre de 2 a 80 caracteres, único en la empresa sin mayúsculas ni tildes', async () => {
    const corto = await como(e.usuarios.adminAndina).post('/sedes', { nombre: 'A' });
    expect(corto.status).toBe(422);
    expect(campo(corto.body, 'nombre')).toBe('Ingresa un nombre de 2 a 80 caracteres.');
    for (const nombre of ['PLANTA LIMA', 'Plánta Lima', '  planta   lima ']) {
      const r = await como(e.usuarios.adminAndina).post('/sedes', { nombre });
      expect(r.status).toBe(409);
      expect(r.body.error).toEqual({
        codigo: 'CONFLICTO',
        mensaje: 'Ya existe una sede con ese nombre.',
      });
    }
    const area = await como(e.usuarios.adminAndina).post('/areas', { nombre: 'OPERACIONES' });
    expect(area.body.error.mensaje).toBe('Ya existe un área con ese nombre.');
    const puesto = await como(e.usuarios.adminAndina).post('/puestos', {
      nombre: 'soldador',
      nivel: 'operativo',
      alto_riesgo: true,
    });
    expect(puesto.body.error.mensaje).toBe('Ya existe un puesto con ese nombre.');
    // La misma sede en otra empresa sí se permite.
    const enArequipa = await como(e.usuarios.adminArequipa).post('/sedes', {
      nombre: 'Planta Lima',
    });
    expect(enArequipa.status).toBe(201);
    const nueva = await como(e.usuarios.adminAndina).post('/sedes', {
      nombre: 'Almacén Ate',
      region: 'Lima',
    });
    expect(nueva.status).toBe(201);
    const editada = await como(e.usuarios.adminAndina).patch(`/sedes/${nueva.body.id as string}`, {
      nombre: 'Planta Callao',
    });
    expect(editada.status).toBe(409);
  });

  it('RN-ORG-05: no se elimina con usuarios asignados (salvo inactivos); el área y el puesto desvinculan a los inactivos', async () => {
    const sede = await como(e.usuarios.adminAndina).delete(`/sedes/${e.sedes.lima}`);
    expect(sede.status).toBe(409);
    expect(sede.body.error.codigo).toBe('CONFLICTO');
    expect(sede.body.error.mensaje).toMatch(
      /^Hay \d+ trabajadores en esta sede\. Reasígnalos antes de eliminarla\.$/,
    );

    const puesto = await como(e.usuarios.adminAndina).post('/puestos', {
      nombre: 'Almacenero',
      nivel: 'operativo',
      alto_riesgo: false,
    });
    const area = await como(e.usuarios.adminAndina).post('/areas', { nombre: 'Logística' });
    const sedeNueva = await como(e.usuarios.adminAndina).post('/sedes', {
      nombre: 'Planta Chilca',
    });
    const u = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ puesto_id: puesto.body.id, area_id: area.body.id, sede_id: sedeNueva.body.id }),
    );
    expect(u.status).toBe(201);
    const bloqueado = await como(e.usuarios.adminAndina).delete(
      `/puestos/${puesto.body.id as string}`,
    );
    expect(bloqueado.status).toBe(409);
    expect(bloqueado.body.error.mensaje).toBe(
      'Hay 1 trabajador en este puesto. Reasígnalo antes de eliminarlo.',
    );

    await como(e.usuarios.adminAndina).post(`/usuarios/${u.body.usuario.id as string}/desactivar`);
    expect(
      (await como(e.usuarios.adminAndina).delete(`/puestos/${puesto.body.id as string}`)).status,
    ).toBe(204);
    expect(
      (await como(e.usuarios.adminAndina).delete(`/areas/${area.body.id as string}`)).status,
    ).toBe(204);
    expect(
      (await como(e.usuarios.adminAndina).delete(`/sedes/${sedeNueva.body.id as string}`)).status,
    ).toBe(204);
    const inactivo = await bd.usuario.findUniqueOrThrow({ where: { id: u.body.usuario.id } });
    expect(inactivo).toMatchObject({
      estado: 'inactivo',
      puesto_id: null,
      area_id: null,
      sede_id: sedeNueva.body.id,
    });
    const sedes = await como(e.usuarios.adminAndina).get('/sedes');
    expect(sedes.body.map((s: { id: string }) => s.id)).not.toContain(sedeNueva.body.id);
    const registro = await bd.registroAuditoria.findFirst({
      where: { entidad_id: puesto.body.id, accion: 'puesto.eliminar' },
    });
    expect(registro?.despues).toMatchObject({
      eliminado: true,
      usuarios_inactivos_desvinculados: 1,
    });
  });

  // ── Importación (RN-USR-07, CP-USR-06) ─────────────────────────────────────

  const esperarImportacion = async (admin: string, id: string) => {
    await colas.esperarVacia();
    const r = await como(admin).get(`/usuarios/importaciones/${id}`);
    expect(r.status).toBe(200);
    return r.body as {
      estado: string;
      total_filas: number;
      creados: number;
      con_error: number;
      url_errores: string | null;
      filas: { fila: number; estado: string; errores: { campo: string; mensaje: string }[] }[];
    };
  };

  it('CP-USR-06: 100 filas con 3 DNI inválidos → 97 creados y un Excel con las 3 filas y su motivo', async () => {
    const malas = new Set([10, 50, 99]);
    const filas = Array.from({ length: 100 }, (_, i) => [
      'DNI',
      malas.has(i) ? `12${i}` : nuevoDni(),
      'Trabajador',
      'Importado',
      '',
      '987001001',
      '',
      'planta lima',
      i % 2 === 0 ? 'Operaciones' : '',
      'Soldador',
      i % 3 === 0 ? 'Sí' : 'No',
    ]);
    const libro = await generarLibroUsuarios(filas);
    const subida = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      libro,
      'usuarios.xlsx',
    );
    expect(subida.status).toBe(202);
    expect(subida.body).toMatchObject({ estado: 'validando', total_filas: 100 });

    const resultado = await esperarImportacion(e.usuarios.adminAndina, subida.body.id);
    expect(resultado).toMatchObject({
      estado: 'importada',
      total_filas: 100,
      creados: 97,
      con_error: 3,
    });
    const errores = resultado.filas.filter((f) => f.estado === 'error');
    expect(errores.map((f) => f.fila)).toEqual([12, 52, 101]);
    expect(errores[0]?.errores).toEqual([
      { campo: 'nro_documento', mensaje: 'Ingresa un DNI de 8 dígitos.' },
    ]);
    expect(
      await bd.usuario.count({
        where: { empresa_id: e.andina, origen: 'importacion', nombres: 'Trabajador' },
      }),
    ).toBe(97);

    // Excel de errores por la URL firmada.
    expect(resultado.url_errores).not.toBeNull();
    const ruta =
      new URL(resultado.url_errores ?? '').pathname + new URL(resultado.url_errores ?? '').search;
    const descarga = await request(servidor)
      .get(ruta)
      .buffer(true)
      .parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (c: Buffer) => partes.push(c));
        res.on('end', () => {
          cb(null, Buffer.concat(partes));
        });
      });
    expect(descarga.status).toBe(200);
    const xlsx = new ExcelJS.Workbook();
    await xlsx.xlsx.load(descarga.body as ArrayBuffer);
    const hoja = xlsx.getWorksheet('Usuarios');
    expect(hoja?.getCell(1, 13).text).toBe('Motivo');
    const motivos = [2, 3, 4].map((n) => hoja?.getCell(n, 13).text);
    expect(motivos).toEqual(Array(3).fill('Número de documento: Ingresa un DNI de 8 dígitos.'));
    expect(hoja?.getCell(5, 1).text ?? '').toBe('');

    const auditoria = await bd.registroAuditoria.findFirst({
      where: { entidad_id: subida.body.id, accion: 'usuario.importar' },
    });
    expect(auditoria?.despues).toMatchObject({ total_filas: 100, creados: 97, con_error: 3 });
  });

  it('RN-USR-07: mismas validaciones que el alta, sede y puesto deben existir, repetidos y correo obligatorio por nivel', async () => {
    const dniRepetido = nuevoDni();
    const filas = [
      [
        'DNI',
        dniRepetido,
        'Ana',
        'Lozano',
        '',
        '987001001',
        '',
        'Planta Lima',
        '',
        'Soldador',
        'No',
      ],
      [
        'DNI',
        dniRepetido,
        'Ana',
        'Lozano',
        '',
        '987001001',
        '',
        'Planta Lima',
        '',
        'Soldador',
        'No',
      ],
      [
        'DNI',
        nuevoDni(),
        'Beto',
        'Ríos',
        '',
        '987001001',
        '',
        'Sede Inventada',
        '',
        'Soldador',
        'No',
      ],
      [
        'DNI',
        nuevoDni(),
        'Celia',
        'Núñez',
        '',
        '987001001',
        '',
        'Planta Lima',
        '',
        'Gerente General',
        'No',
      ],
      [
        'Licencia',
        '123',
        'Dora',
        'Paz',
        '',
        '987001001',
        '',
        'Planta Lima',
        '',
        'Soldador',
        'Quizá',
      ],
      ['DNI', '45392423', 'Eva', 'Soto', '', '987001001', '', 'Planta Lima', '', 'Soldador', 'No'],
    ];
    const subida = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      await generarLibroUsuarios(filas),
      'errores.xlsx',
    );
    const r = await esperarImportacion(e.usuarios.adminAndina, subida.body.id);
    expect(r.creados).toBe(1);
    const porFila = new Map(r.filas.map((f) => [f.fila, f.errores]));
    expect(porFila.get(3)).toEqual([
      { campo: 'nro_documento', mensaje: 'El documento se repite en el archivo.' },
    ]);
    expect(porFila.get(4)).toEqual([
      { campo: 'sede', mensaje: 'La sede no existe en la empresa.' },
    ]);
    expect(porFila.get(5)).toEqual([{ campo: 'correo', mensaje: 'Ingresa un correo válido.' }]);
    expect(porFila.get(6)).toEqual([
      { campo: 'tipo_documento', mensaje: 'Escribe DNI, CE o Pasaporte.' },
      { campo: 'acepta_whatsapp', mensaje: 'Escribe Sí o No.' },
    ]);
    expect(porFila.get(7)).toEqual([
      { campo: 'nro_documento', mensaje: 'Ya existe un trabajador con ese documento.' },
    ]);
  });

  it('RN-USR-07: rechaza un archivo que no es la plantilla oficial; la plantilla vacía se reconoce sin filas', async () => {
    const otro = new ExcelJS.Workbook();
    otro.addWorksheet('Hoja1').addRow(['Nombres', 'DNI']);
    const r = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      Buffer.from(await otro.xlsx.writeBuffer()),
      'otro.xlsx',
    );
    expect(r.status).toBe(422);
    expect(campo(r.body, 'archivo')).toBe(
      'El archivo no usa la plantilla oficial. Descárgala y vuelve a intentarlo.',
    );
    const csv = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      Buffer.from('a,b'),
      'u.csv',
    );
    expect(csv.status).toBe(422);
    const vacia = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      await generarPlantilla(),
      'plantilla.xlsx',
    );
    expect(campo(vacia.body, 'archivo')).toBe('La hoja Usuarios no tiene filas para importar.');
  });

  it('RN-SEG-08: la importación de otra empresa responde 404 y el supervisor no importa (403)', async () => {
    const subida = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      await generarLibroUsuarios([
        [
          'DNI',
          nuevoDni(),
          'Fabio',
          'León',
          '',
          '987001001',
          '',
          'Planta Lima',
          '',
          'Soldador',
          'No',
        ],
      ]),
      'uno.xlsx',
    );
    await colas.esperarVacia();
    expect(
      (
        await como(e.usuarios.adminArequipa).get(
          `/usuarios/importaciones/${subida.body.id as string}`,
        )
      ).status,
    ).toBe(404);
    expect(
      (await como(e.usuarios.superadmin).get(`/usuarios/importaciones/${subida.body.id as string}`))
        .status,
    ).toBe(200);
    expect(
      (
        await como(e.usuarios.supervisorLima).subir(
          '/usuarios/importaciones',
          Buffer.from('x'),
          'x.xlsx',
        )
      ).status,
    ).toBe(403);
  });

  // ── Casos aprobados en #57 (09-casos-de-prueba.md) ─────────────────────────

  const usuarioActivo = async (d: {
    empresa?: string;
    email?: string | null;
    verificado?: boolean;
    contrasena?: boolean;
    admin?: boolean;
  }) => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: d.empresa ?? e.andina,
        sede_id: d.empresa === undefined || d.empresa === e.andina ? e.sedes.lima : e.sedes.cayma,
        puesto_id: d.empresa === undefined || d.empresa === e.andina ? e.puestos.soldador : null,
        tipo_documento: 'dni',
        nro_documento: nuevoDni(),
        nombres: 'Juan',
        apellido_paterno: 'Ramos',
        email: d.email ?? null,
        correo_verificado_en: d.verificado === true ? new Date() : null,
        password_hash:
          d.contrasena === true ? '$argon2id$v=19$m=65536,t=3,p=4$prueba$prueba' : null,
        debe_cambiar_password: false,
        estado: 'activo',
        origen: 'manual',
      },
    });
    const claves = d.admin === true ? ['admin_empresa', 'trabajador'] : ['trabajador'];
    for (const clave of claves) {
      const rol = await bd.rol.findUniqueOrThrow({ where: { clave } });
      await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
    }
    return u.id;
  };

  it("CP-USR-07: nombres «J», «Juan2», «Juan@» y de 81 letras → 422; «María-José» «D'Angelo» se guarda", async () => {
    for (const nombres of ['J', 'Juan2', 'Juan@', 'a'.repeat(81)]) {
      const nro = nuevoDni();
      const r = await como(e.usuarios.adminAndina).post(
        '/usuarios',
        alta({ nro_documento: nro, nombres }),
      );
      expect(r.status).toBe(422);
      expect(campo(r.body, 'nombres')).toBeDefined();
      expect(await bd.usuario.count({ where: { empresa_id: e.andina, nro_documento: nro } })).toBe(
        0,
      );
    }
    const ok = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ nombres: 'María-José', apellido_paterno: "D'Angelo" }),
    );
    expect(ok.status).toBe(201);
    expect(ok.body.usuario).toMatchObject({ nombres: 'María-José', apellido_paterno: "D'Angelo" });
  });

  it('CP-USR-09: reenvío a los 10 minutos → 429 sin correo; pasada la hora sale el correo con enlace de 7 días', async () => {
    const email = e.correo('reenvio');
    const creado = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ puesto_id: e.puestos.jefe, email, celular: null }),
    );
    const id = creado.body.usuario.id as string;
    expect(
      (await como(e.usuarios.adminAndina).post(`/usuarios/${id}/reenviar-invitacion`, {})).status,
    ).toBe(200);
    // El reenvío fue hace 10 minutos.
    await bd.tokenAcceso.updateMany({
      where: { usuario_id: id, emitido_por: { not: null } },
      data: { creado_en: new Date(Date.now() - 10 * 60_000) },
    });
    await colas.esperarVacia();
    const correosAntes = correo.enviados.filter((m) => m.para.includes(email)).length;
    const primera = await como(e.usuarios.adminAndina).post(
      `/usuarios/${id}/reenviar-invitacion`,
      {},
    );
    expect(primera.status).toBe(429);
    expect(Number(primera.headers['retry-after'])).toBeGreaterThan(49 * 60);
    expect(Number(primera.headers['retry-after'])).toBeLessThanOrEqual(50 * 60);
    await colas.esperarVacia();
    expect(correo.enviados.filter((m) => m.para.includes(email))).toHaveLength(correosAntes);

    // Ya pasó una hora del último reenvío.
    await bd.tokenAcceso.updateMany({
      where: { usuario_id: id, emitido_por: { not: null } },
      data: { creado_en: new Date(Date.now() - 61 * 60_000) },
    });
    const segunda = await como(e.usuarios.adminAndina).post(
      `/usuarios/${id}/reenviar-invitacion`,
      {},
    );
    expect(segunda.status).toBe(200);
    expect(segunda.body.enviada_por_correo).toBe(true);
    const dias = (new Date(segunda.body.expira_en).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.99);
    await colas.esperarVacia();
    expect(correo.enviados.filter((m) => m.para.includes(email))).toHaveLength(correosAntes + 1);
  });

  it('CP-USR-10: María no cambia su propio rol ni se desactiva (403) y conserva su rol y su estado', async () => {
    const rol = await como(e.usuarios.adminAndina).patch(`/usuarios/${e.usuarios.adminAndina}`, {
      roles: [{ clave: 'trabajador' }],
    });
    const baja = await como(e.usuarios.adminAndina).post(
      `/usuarios/${e.usuarios.adminAndina}/desactivar`,
    );
    for (const r of [rol, baja]) {
      expect(r.status).toBe(403);
      expect(r.body.error.mensaje).toBe('No puedes cambiar tu propio acceso.');
    }
    const maria = await bd.usuario.findUniqueOrThrow({
      where: { id: e.usuarios.adminAndina },
      include: { roles: { include: { rol: true } } },
    });
    expect(maria.estado).toBe('activo');
    expect(maria.roles.map((r) => r.rol.clave).sort()).toEqual(['admin_empresa', 'trabajador']);
  });

  it('CP-USR-11: CSV rechazado; de 5 filas solo se crea la correcta, 4 van al Excel de errores y no se crean sedes ni puestos', async () => {
    const csv = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      Buffer.from('Tipo de documento,Número de documento\nDNI,41671946\n'),
      'usuarios.csv',
    );
    expect(csv.status).toBe(422);
    const sedesAntes = await bd.sede.count({ where: { empresa_id: e.andina } });
    const puestosAntes = await bd.puesto.count({ where: { empresa_id: e.andina } });
    const correcto = nuevoDni();
    const filas = [
      [
        'DNI',
        correcto,
        'Lucía',
        'Huamán',
        '',
        '987001001',
        '',
        'Planta Lima',
        '',
        'Soldador',
        'No',
      ],
      [
        'DNI',
        nuevoDni(),
        'Mario',
        'Chávez',
        '',
        '987001002',
        '',
        'Planta Trujillo',
        '',
        'Soldador',
        'No',
      ],
      [
        'DNI',
        nuevoDni(),
        'Nora',
        'Vilca',
        '',
        '987001003',
        '',
        'Planta Lima',
        '',
        'Electricista',
        'No',
      ],
      [
        'DNI',
        nuevoDni(),
        'Óscar',
        'Pérez',
        '',
        '987001004',
        '',
        'Planta Lima',
        '',
        'Gerente General',
        'No',
      ],
      ['DNI', nuevoDni(), 'Pilar', 'Rojas', '', '', '', 'Planta Lima', '', 'Soldador', 'No'],
    ];
    const subida = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      await generarLibroUsuarios(filas),
      'usuarios.xlsx',
    );
    expect(subida.status).toBe(202);
    const r = await esperarImportacion(e.usuarios.adminAndina, subida.body.id);
    expect(r).toMatchObject({ creados: 1, con_error: 4 });
    expect(r.filas.filter((f) => f.estado === 'error').map((f) => f.fila)).toEqual([3, 4, 5, 6]);
    expect(r.filas.find((f) => f.fila === 6)?.errores).toEqual([
      { campo: 'celular', mensaje: 'Ingresa un celular de 9 dígitos que empiece con 9.' },
    ]);
    const creado = await bd.usuario.findFirstOrThrow({
      where: { empresa_id: e.andina, nro_documento: correcto },
      include: { roles: { include: { rol: true } } },
    });
    expect(creado.roles.map((x) => x.rol.clave)).toEqual(['trabajador']);
    expect(creado).toMatchObject({ estado: 'invitado', origen: 'importacion' });
    expect(await bd.sede.count({ where: { empresa_id: e.andina } })).toBe(sedesAntes);
    expect(await bd.puesto.count({ where: { empresa_id: e.andina } })).toBe(puestosAntes);
    expect(r.url_errores).not.toBeNull();
  });

  it('CP-USR-13: el admin asigna supervisor y admin (auditado), no roles de aseguradora; otra empresa 404; siempre queda un admin', async () => {
    const pedro = await usuarioActivo({
      email: e.correo('pedro.admin'),
      verificado: true,
      admin: true,
    });
    const maria = await usuarioActivo({
      email: e.correo('maria.admin'),
      verificado: true,
      admin: true,
    });
    const usuario = await usuarioActivo({
      email: e.correo('usuario.verificado'),
      verificado: true,
    });
    const supervisor = await como(maria).patch(`/usuarios/${usuario}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'supervisor', sede_id: e.sedes.lima }],
    });
    expect(supervisor.status).toBe(200);
    const admin = await como(maria).patch(`/usuarios/${usuario}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'admin_empresa' }],
    });
    expect(admin.status).toBe(200);
    expect(
      await bd.registroAuditoria.count({
        where: { entidad_id: usuario, accion: 'usuario.cambiar_rol' },
      }),
    ).toBe(2);
    for (const clave of ['admin_aseguradora', 'superadmin']) {
      const r = await como(maria).patch(`/usuarios/${usuario}`, { roles: [{ clave }] });
      expect(r.status).toBe(403);
    }
    const ajeno = await como(maria).patch(`/usuarios/${e.usuarios.joseArequipa}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'admin_empresa' }],
    });
    expect(ajeno.status).toBe(404);
    expect(ajeno.body.error.codigo).toBe('NO_ENCONTRADO');

    // Deja solo a María y Pedro como admins activos de una empresa nueva para la carrera.
    const empresa = (
      await bd.empresa.create({
        data: {
          aseguradora_id: e.feseguros,
          razon_social: 'Transportes Andinos S.A.C.',
          ruc: `20${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
        },
      })
    ).id;
    await bd.usuario.updateMany({
      where: { id: { in: [maria, pedro] } },
      data: { empresa_id: empresa, sede_id: null, puesto_id: null },
    });
    // Como en RN-USR-09 (carrera): sin el bloqueo de la prueba, si una solicitud confirma antes de
    // que la otra pase el guard, la otra ya no es admin y responde 403 (T-42 #297).
    const [a, b] = await enCarreraBajoBloqueo(bd, `admins:${empresa}`, () => [
      como(maria).patch(`/usuarios/${pedro}`, { roles: [{ clave: 'trabajador' }] }),
      como(pedro).patch(`/usuarios/${maria}`, { roles: [{ clave: 'trabajador' }] }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(
      await bd.usuario.count({
        where: {
          empresa_id: empresa,
          estado: 'activo',
          roles: { some: { rol: { clave: 'admin_empresa' } } },
        },
      }),
    ).toBe(1);
  });

  it('CP-USR-14: el rol supervisor exige correo verificado y sede', async () => {
    const id = await usuarioActivo({});
    const sinCorreo = await como(e.usuarios.adminAndina).patch(`/usuarios/${id}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'supervisor', sede_id: e.sedes.lima }],
    });
    expect(sinCorreo.status).toBe(422);
    await bd.usuario.update({
      where: { id },
      data: { email: e.correo('juan.ramos'), correo_verificado_en: new Date() },
    });
    const sinSede = await como(e.usuarios.adminAndina).patch(`/usuarios/${id}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'supervisor' }],
    });
    expect(sinSede.status).toBe(422);
    expect(campo(sinSede.body, 'roles')).toBe('Elige la sede del supervisor.');
    const ok = await como(e.usuarios.adminAndina).patch(`/usuarios/${id}`, {
      roles: [{ clave: 'trabajador' }, { clave: 'supervisor', sede_id: e.sedes.lima }],
    });
    expect(ok.status).toBe(200);
    expect(ok.body.roles).toEqual(
      expect.arrayContaining([
        { clave: 'supervisor', sede_id: e.sedes.lima, aprueba_activacion: false },
      ]),
    );
  });

  it('CP-USR-15: con un usuario con contraseña y correo jose.ramos, otro con JOSE.RAMOS responde 409 y no se crea', async () => {
    const email = e.correo('jose.ramos');
    await usuarioActivo({ email, verificado: true, contrasena: true });
    const nro = nuevoDni();
    const r = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ nro_documento: nro, puesto_id: e.puestos.jefe, email: email.toUpperCase() }),
    );
    expect(r.status).toBe(409);
    expect(await bd.usuario.count({ where: { empresa_id: e.andina, nro_documento: nro } })).toBe(0);
  });

  it('CP-USR-17: la importación guarda el consentimiento de WhatsApp y solo envía la invitación por correo', async () => {
    const si = nuevoDni();
    const no = nuevoDni();
    const filas = [
      [
        'DNI',
        si,
        'Raquel',
        'Soto',
        '',
        '987001005',
        e.correo('raquel.soto'),
        'Planta Lima',
        '',
        'Soldador',
        'Sí',
      ],
      [
        'DNI',
        no,
        'Samuel',
        'Tello',
        '',
        '987001006',
        e.correo('samuel.tello'),
        'Planta Lima',
        '',
        'Soldador',
        'No',
      ],
    ];
    const subida = await como(e.usuarios.adminAndina).subir(
      '/usuarios/importaciones',
      await generarLibroUsuarios(filas),
      'whatsapp.xlsx',
    );
    const r = await esperarImportacion(e.usuarios.adminAndina, subida.body.id);
    expect(r.creados).toBe(2);
    const conSi = await bd.usuario.findFirstOrThrow({
      where: { empresa_id: e.andina, nro_documento: si },
    });
    const conNo = await bd.usuario.findFirstOrThrow({
      where: { empresa_id: e.andina, nro_documento: no },
    });
    expect(conSi.acepta_whatsapp).toBe(true);
    expect(conSi.fecha_aceptacion_whatsapp).not.toBeNull();
    expect(conSi.whatsapp_registrado_por).toBe(e.usuarios.adminAndina);
    expect(conNo.acepta_whatsapp).toBe(false);
    expect(conNo.fecha_aceptacion_whatsapp).toBeNull();
    for (const email of [e.correo('raquel.soto'), e.correo('samuel.tello')]) {
      expect(correo.enviados.filter((m) => m.para.includes(email))).toHaveLength(1);
    }
    // No sale ningún WhatsApp: la etapa 0 no tiene canal de WhatsApp (decisiones #3 y #12); la
    // bitácora de envíos (notificacion) llega con el módulo de notificaciones.
  });

  // ── #141: un fallo al encolar no deja datos a medias (hallazgo A2) ─────────

  /** La próxima vez que se encole en `tema`, la cola falla (como Vercel sin ruta de entrega). */
  const fallarAlEncolar = (tema: string) => {
    const original = colas.encolar.bind(colas);
    return vi
      .spyOn(colas, 'encolar')
      .mockImplementation((t, carga, opciones) =>
        t === tema ? Promise.reject(new Error('cola no disponible')) : original(t, carga, opciones),
      );
  };

  it('RN-USR-05 (#141): si no se puede encolar la invitación, el alta con correo no crea al usuario', async () => {
    const espia = fallarAlEncolar(TEMA_ENVIO);
    const dni = nuevoDni();
    try {
      const r = await como(e.usuarios.adminAndina).post(
        '/usuarios',
        alta({ nro_documento: dni, email: e.correo('sin.cola'), celular: null }),
      );
      expect(r.status).toBe(500);
    } finally {
      espia.mockRestore();
    }
    expect(
      await bd.usuario.findFirst({ where: { empresa_id: e.andina, nro_documento: dni } }),
    ).toBeNull();
    // Con la cola de vuelta, la misma alta se puede hacer: no quedó nada que choque.
    const otra = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ nro_documento: dni, email: e.correo('sin.cola'), celular: null }),
    );
    expect(otra.status).toBe(201);
  });

  it('RN-USR-05 (#141): si no se puede encolar el reenvío, el enlace anterior sigue vigente y el reenvío no se gasta', async () => {
    const creado = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ email: e.correo('reenvio.sin.cola'), celular: null }),
    );
    expect(creado.status).toBe(201);
    const id = creado.body.usuario.id as string;
    await colas.esperarVacia();

    const espia = fallarAlEncolar(TEMA_ENVIO);
    try {
      const r = await como(e.usuarios.adminAndina).post(`/usuarios/${id}/reenviar-invitacion`, {
        canal: 'correo',
      });
      expect(r.status).toBe(500);
    } finally {
      espia.mockRestore();
    }
    const tokens = await bd.tokenAcceso.findMany({ where: { usuario_id: id } });
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.anulado_en).toBeNull();

    const reintento = await como(e.usuarios.adminAndina).post(
      `/usuarios/${id}/reenviar-invitacion`,
      { canal: 'correo' },
    );
    expect(reintento.status).toBe(200);
    expect(reintento.body.enviada_por_correo).toBe(true);
  });

  // ── #149: la invitación se encola con el enlace ya confirmado (hallazgo N1 de #93) ──

  /**
   * Al encolar la invitación (TEMA_ENVIO, T-24 #193), mira desde otra conexión (la del dueño) si el enlace ya está
   * confirmado en la base: si se encolara dentro de la transacción, todavía no se vería.
   */
  const mirarAlEncolar = () => {
    const vistos: { usuario: string | null; anulado: boolean }[] = [];
    const original = colas.encolar.bind(colas);
    const espia = vi.spyOn(colas, 'encolar').mockImplementation(async (t, carga, opciones) => {
      if (t === TEMA_ENVIO) {
        // El enlace termina en el token: {WEB_ORIGEN}/activar/{token}.
        const { variables } = carga as { variables: { enlace: string } };
        const token = variables.enlace.split('/').pop() ?? '';
        const fila = await bd.tokenAcceso.findUnique({
          where: { token_hash: hashToken(token) },
          select: { usuario_id: true, anulado_en: true },
        });
        vistos.push({ usuario: fila?.usuario_id ?? null, anulado: fila?.anulado_en != null });
      }
      return original(t, carga, opciones);
    });
    return { vistos, espia };
  };

  it('RN-USR-05 (#149): la invitación del alta se encola cuando el usuario y su enlace ya están confirmados', async () => {
    const { vistos, espia } = mirarAlEncolar();
    let id: string;
    try {
      const r = await como(e.usuarios.adminAndina).post(
        '/usuarios',
        alta({ email: e.correo('tras.commit'), celular: null }),
      );
      expect(r.status).toBe(201);
      id = r.body.usuario.id as string;
    } finally {
      espia.mockRestore();
    }
    expect(vistos).toEqual([{ usuario: id, anulado: false }]);
  });

  it('RN-USR-05 (#149): el reenvío se encola con el enlace nuevo ya confirmado y el anterior ya anulado', async () => {
    const creado = await como(e.usuarios.adminAndina).post(
      '/usuarios',
      alta({ email: e.correo('reenvio.tras.commit'), celular: null }),
    );
    const id = creado.body.usuario.id as string;
    await colas.esperarVacia();
    const { vistos, espia } = mirarAlEncolar();
    try {
      const r = await como(e.usuarios.adminAndina).post(`/usuarios/${id}/reenviar-invitacion`, {
        canal: 'correo',
      });
      expect(r.status).toBe(200);
    } finally {
      espia.mockRestore();
    }
    expect(vistos).toEqual([{ usuario: id, anulado: false }]);
    const tokens = await bd.tokenAcceso.findMany({ where: { usuario_id: id } });
    expect(tokens.filter((t) => t.anulado_en === null)).toHaveLength(1);
  });

  it('RN-USR-05 (#149): si no se puede encolar, el alta confirmada se deshace sin dejar roles ni enlaces y queda en la auditoría', async () => {
    const espia = fallarAlEncolar(TEMA_ENVIO);
    const dni = nuevoDni();
    const antes = new Date();
    try {
      const r = await como(e.usuarios.adminAndina).post(
        '/usuarios',
        alta({ nro_documento: dni, email: e.correo('deshecho'), celular: null }),
      );
      expect(r.status).toBe(500);
    } finally {
      espia.mockRestore();
    }
    const deshecho = await bd.registroAuditoria.findFirst({
      where: {
        accion: 'usuario.crear_deshecho',
        usuario_id: e.usuarios.adminAndina,
        creado_en: { gte: antes },
      },
    });
    expect(deshecho).not.toBeNull();
    const usuarioId = deshecho?.entidad_id ?? '';
    expect(await bd.usuario.findUnique({ where: { id: usuarioId } })).toBeNull();
    expect(await bd.usuarioRol.count({ where: { usuario_id: usuarioId } })).toBe(0);
    expect(await bd.tokenAcceso.count({ where: { usuario_id: usuarioId } })).toBe(0);
    // El alta llegó a confirmarse y la auditoría (solo inserción) lo cuenta: creado y deshecho.
    expect(
      await bd.registroAuditoria.count({
        where: { entidad_id: usuarioId, accion: 'usuario.crear' },
      }),
    ).toBe(1);
  });

  it('RN-USR-07 (#141): si no se puede encolar la importación, no queda archivo ni resultado guardado', async () => {
    const config = app.get<Configuracion>(CONFIGURACION);
    const carpeta = join(config.ARCHIVOS_LOCAL_DIRECTORIO, 'importaciones-usuarios');
    const contar = () =>
      existsSync(carpeta)
        ? readdirSync(carpeta, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
            .length
        : 0;
    const antes = contar();
    const espia = fallarAlEncolar(TEMA_IMPORTACION);
    try {
      const subida = await como(e.usuarios.adminAndina).subir(
        '/usuarios/importaciones',
        await generarLibroUsuarios([
          [
            'DNI',
            nuevoDni(),
            'Lucía',
            'Paredes',
            '',
            '987001007',
            '',
            'Planta Lima',
            '',
            'Soldador',
            'No',
          ],
        ]),
        'sin-cola.xlsx',
      );
      expect(subida.status).toBe(500);
    } finally {
      espia.mockRestore();
    }
    expect(contar()).toBe(antes);
  });

  it('RN-USR-07 (#141): una fila cuya invitación no se puede encolar no crea al usuario', async () => {
    const dni = nuevoDni();
    const espia = fallarAlEncolar(TEMA_ENVIO);
    try {
      const subida = await como(e.usuarios.adminAndina).subir(
        '/usuarios/importaciones',
        await generarLibroUsuarios([
          [
            'DNI',
            dni,
            'Mario',
            'Huamán',
            '',
            '987001008',
            e.correo('mario.huaman'),
            'Planta Lima',
            '',
            'Soldador',
            'No',
          ],
        ]),
        'fila-sin-cola.xlsx',
      );
      expect(subida.status).toBe(202);
      const r = await esperarImportacion(e.usuarios.adminAndina, subida.body.id);
      expect(r.estado).toBe('fallida');
    } finally {
      espia.mockRestore();
    }
    expect(
      await bd.usuario.findFirst({ where: { empresa_id: e.andina, nro_documento: dni } }),
    ).toBeNull();
  });
});

/**
 * Corre dos solicitudes «a la vez» dentro del servicio (RN-USR-09): la prueba toma el bloqueo de
 * admins de la empresa (pg_advisory_xact_lock con la misma clave que el servicio) y lo suelta solo
 * cuando las dos esperan en él, es decir, cuando las dos ya pasaron la autorización. Así el
 * resultado no depende de cuál llegue primero al guard (T-42 #297).
 */
async function enCarreraBajoBloqueo<T>(
  bd: PrismaClient,
  clave: string,
  lanzar: () => [PromiseLike<T>, PromiseLike<T>],
): Promise<[T, T]> {
  let soltar!: () => void;
  const liberado = new Promise<void>((r) => (soltar = r));
  let tomado!: () => void;
  const bloqueado = new Promise<void>((r) => (tomado = r));
  const bloqueo = bd.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}, 0))`;
      tomado();
      await liberado;
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
  await bloqueado;
  const [x, y] = lanzar();
  const solicitudes = Promise.all([x, y]);
  try {
    const limite = Date.now() + 15_000;
    for (;;) {
      const [fila] = await bd.$queryRaw<{ esperando: bigint }[]>`
        SELECT count(*) AS esperando FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted
          AND ((classid::bigint << 32) | objid::bigint) = hashtextextended(${clave}, 0)`;
      if (Number(fila?.esperando ?? 0) >= 2) break;
      if (Date.now() > limite) throw new Error('Las dos solicitudes no llegaron al bloqueo.');
      await new Promise((r) => setTimeout(r, 20));
    }
  } finally {
    soltar();
    await bloqueo;
  }
  return solicitudes;
}
