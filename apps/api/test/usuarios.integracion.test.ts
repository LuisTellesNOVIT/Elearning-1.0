import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, ejecutarConAlcance, type PrismaClient } from '@novit/db';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import { generarLibroUsuarios, generarPlantilla } from '../src/usuarios/plantilla-usuarios.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { configuracionDePrueba } from './utilidades.js';

// HU-A02 (#60) contra PostgreSQL real, con la RLS de #52 y la sesión de pruebas (x-sesion-prueba).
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
    const config = configuracionDePrueba({ DATABASE_URL: url, SESION_PRUEBAS: 'habilitada' });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
    colas = app.get(SERVICIO_COLAS);
    correo = app.get(SERVICIO_CORREO);
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string | null) => {
    const conSesion = (r: request.Test) =>
      usuarioId === null ? r : r.set('x-sesion-prueba', usuarioId);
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

  it('RN-USR-09: no se quita ni desactiva al último admin activo; con dos cambios simultáneos se aplica uno', async () => {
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

    // Segundo admin activo en Arequipa: cada uno intenta quitarle el rol al otro a la vez.
    const segundo = await bd.usuario.create({
      data: {
        empresa_id: e.arequipa,
        sede_id: e.sedes.cayma,
        tipo_documento: 'dni',
        nro_documento: nuevoDni(),
        nombres: 'Sofía',
        apellido_paterno: 'Rojas',
        email: e.correo('sofia.rojas'),
        correo_verificado_en: new Date(),
        debe_cambiar_password: false,
        estado: 'activo',
        origen: 'manual',
      },
    });
    const rolAdmin = await bd.rol.findUniqueOrThrow({ where: { clave: 'admin_empresa' } });
    await bd.usuarioRol.create({ data: { usuario_id: segundo.id, rol_id: rolAdmin.id } });
    const [a, b] = await Promise.all([
      como(e.usuarios.adminArequipa).patch(`/usuarios/${segundo.id}`, {
        roles: [{ clave: 'trabajador' }],
      }),
      como(segundo.id).patch(`/usuarios/${e.usuarios.adminArequipa}`, {
        roles: [{ clave: 'trabajador' }],
      }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    if (b.status === 200) {
      // Deja a adminArequipa como admin para las pruebas siguientes.
      await como(segundo.id).patch(`/usuarios/${e.usuarios.adminArequipa}`, {
        roles: [{ clave: 'admin_empresa' }],
      });
    }
    const admins = await bd.usuario.count({
      where: {
        empresa_id: e.arequipa,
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
});
