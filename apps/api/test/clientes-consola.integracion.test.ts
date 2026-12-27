import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import {
  MENSAJE_CONFIRMAR_SUSPENSION,
  MENSAJE_EMPRESA_CON_ADMIN,
  MENSAJE_MOTIVO_SUSPENSION,
  MENSAJE_TRANSICION_EMPRESA,
  normalizarBusqueda,
} from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashArgon2 } from '../src/acceso/criptografia.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { MENSAJE_FALTA_ADMIN } from '../src/organizacion/admin-inicial.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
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

// HU-S01 (#90): consola de clientes contra PostgreSQL, con la RLS (#52) y la API como novit_api.
// Cubre CP-ORG-01, 02, 10, 11, 15, 16, 17 y 18, el caso propuesto CP-ORG-19 (P-160 #330),
// RN-ORG-01, RN-ORG-02, RN-ORG-03, RN-ORG-08, RN-REP-04, RN-USR-05 y el aislamiento por aseguradora.

type Servidor = Parameters<typeof request>[0];
interface Cuerpo {
  [k: string]: unknown;
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
const c = (r: request.Response): Cuerpo => r.body as Cuerpo;
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const CLAVE = 'Consola2026';
const DIA = 86_400_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** RUC con dígito verificador válido (RN-ORG-01), al azar. */
function rucValidoAleatorio(): string {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const base = `20${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
  const suma = pesos.reduce((s, p, i) => s + p * Number(base.charAt(i)), 0);
  const resto = 11 - (suma % 11);
  return `${base}${resto === 10 ? 0 : resto === 11 ? 1 : resto}`;
}
const nuevoDni = () => String(randomInt(10_000_000, 99_999_999));

describe('HU-S01 · Consola de clientes (#90)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let correo: CorreoLocal;
  let colas: ColasMemoria;
  let rolTrabajador: string;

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
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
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
  const activar = (token: string, password = CLAVE) =>
    request(servidor).post('/v1/auth/activar').send({ token, password });

  const admin = (o: Record<string, unknown> = {}) => ({
    tipo_documento: 'dni',
    nro_documento: nuevoDni(),
    nombres: 'Carmen',
    apellido_paterno: 'Quispe',
    apellido_materno: 'Huamán',
    email: `carmen.quispe.${randomUUID().slice(0, 8)}@example.com`,
    ...o,
  });
  const alta = (o: Record<string, unknown> = {}) => ({
    ruc: rucValidoAleatorio(),
    razon_social: 'Constructora Los Andes S.A.C.',
    rubro: 'construccion',
    aseguradora_id: e.feseguros,
    admin: admin(),
    ...o,
  });

  async function correosA(email: string) {
    await colas.esperarVacia();
    return correo.enviados.filter((x) => x.para.includes(email));
  }
  async function enlaceDe(email: string): Promise<string> {
    const m = (await correosA(email)).reverse().find((x) => /\/activar\//.test(x.texto ?? ''));
    const token = /\/activar\/([A-Za-z0-9_-]+)/.exec(m?.texto ?? '')?.[1];
    if (token === undefined) throw new Error(`No llegó la invitación a ${email}.`);
    return token;
  }

  /** Empresa de FeSeguros sin admin, como la deja Emifast (P-145). */
  async function empresaSinAdmin(aseguradora = e.feseguros, razon = 'Minera Huancané S.A.C.') {
    return (
      await bd.empresa.create({
        data: {
          aseguradora_id: aseguradora,
          razon_social: razon,
          ruc: rucValidoAleatorio(),
          rubro: 'mineria',
          origen: 'emifast',
          estado: 'activa',
        },
      })
    ).id;
  }

  async function usuario(
    empresa: string,
    o: {
      estado?: 'activo' | 'pre_matriculado' | 'inactivo' | 'invitado';
      email?: string | null;
      password?: string;
      pin?: string;
      ultimoAcceso?: Date | null;
      dni?: string;
    } = {},
  ) {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        tipo_documento: 'dni',
        nro_documento: o.dni ?? nuevoDni(),
        nombres: 'Rosa',
        apellido_paterno: 'Díaz',
        email: o.email ?? null,
        estado: o.estado ?? 'activo',
        origen: 'emifast',
        debe_cambiar_password: false,
        ultimo_acceso: o.ultimoAcceso ?? null,
        password_hash: o.password === undefined ? null : await hashArgon2(o.password),
        pin_hash: o.pin === undefined ? null : await hashArgon2(o.pin),
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    return u;
  }

  // ── CP-ORG-01 · CP-ORG-02 · CP-ORG-10 ─────────────────────────────────────

  it('CP-ORG-01, RN-ORG-01: RUC de 10 dígitos, que no empieza con 10 o 20 o con verificador errado → 422 y no se crea', async () => {
    for (const ruc of ['2051234567', '15512345678', '20512345678']) {
      const r = await como(e.usuarios.adminFeSeguros).post('/empresas', alta({ ruc }));
      expect(r.status).toBe(422);
      expect(c(r).error.fields).toContainEqual(
        expect.objectContaining({ campo: 'ruc', mensaje: 'El RUC no es válido.' }),
      );
      expect(await bd.empresa.count({ where: { ruc } })).toBe(0);
    }
  });

  it('CP-ORG-02, RN-ORG-01: un RUC de otra aseguradora → 409 «Ya existe una empresa con ese RUC.»', async () => {
    const ruc = rucValidoAleatorio();
    await bd.empresa.create({
      data: {
        aseguradora_id: e.otraAseguradora,
        razon_social: 'Otra S.A.',
        ruc,
        rubro: 'otro',
        origen: 'manual',
        estado: 'activa',
      },
    });
    const datos = alta({ ruc });
    const r = await como(e.usuarios.adminFeSeguros).post('/empresas', datos);
    expect(r.status).toBe(409);
    expect(c(r).error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Ya existe una empresa con ese RUC.',
    });
    expect(await bd.empresa.count({ where: { ruc } })).toBe(1);
    expect(
      await bd.usuario.count({ where: { email: (datos.admin as { email: string }).email } }),
    ).toBe(0);
  });

  it('CP-ORG-10, RN-ORG-08, RN-USR-05: sin admin → 422; con los datos se crea manual y activa, con el admin invitado y su enlace por correo', async () => {
    const ruc = rucValidoAleatorio();
    const sin = await como(e.usuarios.adminFeSeguros).post(
      '/empresas',
      alta({ ruc, admin: undefined }),
    );
    expect(sin.status).toBe(422);
    expect(c(sin).error.codigo).toBe('VALIDACION');
    expect(c(sin).error.fields).toContainEqual(
      expect.objectContaining({ campo: 'admin', mensaje: MENSAJE_FALTA_ADMIN }),
    );
    expect(await bd.empresa.count({ where: { ruc } })).toBe(0);

    const datos = alta({ ruc, aseguradora_id: undefined });
    const r = await como(e.usuarios.adminFeSeguros).post('/empresas', datos).expect(201);
    const cuerpo = r.body as {
      empresa: { id: string; origen: string; estado: string };
      admin: { usuario_id: string; estado: string; invitacion: { expira_en: string } };
    };
    expect(cuerpo.empresa).toMatchObject({ origen: 'manual', estado: 'activa' });
    const empresa = await bd.empresa.findUniqueOrThrow({ where: { id: cuerpo.empresa.id } });
    expect(empresa).toMatchObject({
      aseguradora_id: e.feseguros,
      ruc,
      rubro: 'construccion',
      vigencia_certificado_meses: 12,
      alerta_vencimiento_dias: 30,
    });
    expect(Number(empresa.nota_minima)).toBe(14);
    const u = await bd.usuario.findUniqueOrThrow({
      where: { id: cuerpo.admin.usuario_id },
      include: { roles: { include: { rol: true } } },
    });
    expect(u).toMatchObject({ estado: 'invitado', empresa_id: empresa.id, origen: 'manual' });
    expect(u.roles.map((x) => x.rol.clave)).toEqual(['admin_empresa']);
    const expira = new Date(cuerpo.admin.invitacion.expira_en).getTime();
    expect(Math.abs(expira - (Date.now() + 7 * DIA))).toBeLessThan(60_000);
    await enlaceDe((datos.admin as { email: string }).email);
    expect(
      await bd.registroAuditoria.count({
        where: {
          accion: 'empresa.crear',
          entidad_id: empresa.id,
          usuario_id: e.usuarios.adminFeSeguros,
        },
      }),
    ).toBe(1);
  });

  it('RN-ORG-08: el superadmin con varias aseguradoras activas elige una; sin ella → 422', async () => {
    const r = await como(e.usuarios.superadmin).post(
      '/empresas',
      alta({ aseguradora_id: undefined }),
    );
    expect(r.status).toBe(422);
    expect(c(r).error.fields).toContainEqual(expect.objectContaining({ campo: 'aseguradora_id' }));
    const ok = await como(e.usuarios.superadmin).post(
      '/empresas',
      alta({ aseguradora_id: e.otraAseguradora }),
    );
    expect(ok.status).toBe(201);
    const id = (ok.body as { empresa: { id: string } }).empresa.id;
    expect((await bd.empresa.findUniqueOrThrow({ where: { id } })).aseguradora_id).toBe(
      e.otraAseguradora,
    );
  });

  it('RN-ACT-05: el correo del admin que ya está en 2 cuentas → 409 CORREO_LIMITE y no se crea la empresa', async () => {
    const email = `repetido.${randomUUID().slice(0, 8)}@example.com`;
    await usuario(e.andina, { email, pin: '1234' });
    await usuario(e.arequipa, { email, pin: '1234' });
    const ruc = rucValidoAleatorio();
    const r = await como(e.usuarios.adminFeSeguros).post(
      '/empresas',
      alta({ ruc, admin: admin({ email }) }),
    );
    expect(r.status).toBe(409);
    expect(c(r).error.codigo).toBe('CORREO_LIMITE');
    expect(await bd.empresa.count({ where: { ruc } })).toBe(0);
  });

  // ── CP-ORG-15 ─────────────────────────────────────────────────────────────

  it('CP-ORG-15, RN-ORG-02: el admin de FeSeguros ve solo sus clientes; la otra responde 404; el admin_empresa recibe 403; el superadmin ve las dos', async () => {
    const lista = await como(e.usuarios.adminFeSeguros).get('/empresas?por_pagina=100').expect(200);
    const ids = (lista.body as { datos: { id: string }[] }).datos.map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining([e.andina, e.arequipa]));
    expect(ids).not.toContain(e.mineraSur);
    const empresas = await bd.empresa.findMany({
      where: { aseguradora_id: e.feseguros, eliminado_en: null },
      select: { id: true },
    });
    expect(new Set(ids)).toEqual(new Set(empresas.map((x) => x.id)));

    const otra = await como(e.usuarios.adminFeSeguros).get(`/empresas/${e.mineraSur}`);
    expect(otra.status).toBe(404);
    expect(c(otra).error.codigo).toBe('NO_ENCONTRADO');
    for (const ruta of [`/empresas/${e.mineraSur}/admin`]) {
      const r = await como(e.usuarios.adminFeSeguros).post(ruta, admin());
      expect(r.status).toBe(404);
    }

    const ae = await como(e.usuarios.adminAndina).get('/empresas');
    expect(ae.status).toBe(403);
    expect(c(ae).error.codigo).toBe('SIN_PERMISO');
    expect((await como(e.usuarios.adminAndina).post('/empresas', alta())).status).toBe(403);

    // T-173 (#626): el superadmin ve las dos, de una en una.
    for (const [id, aseguradora] of [
      [e.andina, e.feseguros],
      [e.mineraSur, e.otraAseguradora],
    ] as const) {
      const r = await como(e.usuarios.superadmin)
        .get(`/empresas?q=${encodeURIComponent(e.sufijo)}`)
        .set('X-Marca', await claveDeMarca(bd, aseguradora));
      expect(r.status).toBe(200);
      expect((await como(e.usuarios.superadmin).get(`/empresas/${id}`)).status).toBe(200);
    }
    const sa = await como(e.usuarios.superadmin)
      .get('/empresas?por_pagina=100&q=minera%20del%20sur')
      .set('X-Marca', await claveDeMarca(bd, e.otraAseguradora));
    expect((sa.body as { datos: { id: string }[] }).datos.map((d) => d.id)).toContain(e.mineraSur);
  });

  // ── CP-ORG-16 ─────────────────────────────────────────────────────────────

  it('CP-ORG-16, RN-REP-04: 48 activos, 30 con ingreso en 30 días → 63 %, el mismo cumplimiento del Tablero, y filtro y búsqueda sin tildes', async () => {
    const razon = `Compañía Ándina ${e.sufijo} S.A.C.`;
    const andina = await empresaSinAdmin(e.feseguros, razon);
    const hace = (dias: number) => new Date(Date.now() - dias * DIA);
    const usuarios: string[] = [];
    for (let i = 0; i < 48; i++) {
      usuarios.push((await usuario(andina, { ultimoAcceso: i < 30 ? hace(3) : hace(45) })).id);
    }
    await usuario(andina, { estado: 'inactivo', ultimoAcceso: hace(1) });
    // RN-REP-04: un curso obligatorio aprobado con certificado vigente y otro en curso → 50 %.
    const categoria = await crearCategoria(bd, 'Consola');
    const curso = await crearCurso(bd, {
      categoria,
      titulo: `Trabajos en altura ${randomUUID().slice(0, 8)}`,
      obligatorio: true,
    });
    const aprobada = await crearMatricula(bd, {
      empresa: andina,
      usuario: usuarios[0] ?? '',
      curso: curso.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 16,
    });
    const codigo = `FS-${curso.codigo}-2026-${Array.from({ length: 8 }, () => CROCKFORD[randomInt(0, 32)]).join('')}`;
    await bd.certificado.create({
      data: {
        empresa_id: andina,
        matricula_id: aprobada,
        usuario_id: usuarios[0] ?? '',
        curso_id: curso.id,
        codigo,
        nota: 16,
        emitido_en: hace(10),
        vence_en: new Date(Date.now() + 300 * DIA),
        estado: 'vigente',
        pdf_key: `certificados/prueba/${codigo}.pdf`,
        hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
      },
    });
    await crearMatricula(bd, {
      empresa: andina,
      usuario: usuarios[1] ?? '',
      curso: curso.id,
      estado: 'en_curso',
    });

    const r = await como(e.usuarios.superadmin)
      .get(`/empresas?origen=emifast&q=${encodeURIComponent('andina ' + e.sufijo)}`)
      .set('X-Marca', await claveDeMarca(bd, e.feseguros))
      .expect(200);
    const cuerpo = r.body as {
      indicadores: Record<string, unknown>;
      datos: {
        id: string;
        origen: string;
        razon_social: string;
        usuarios_activos: number;
        porcentaje_ingreso_30d: number;
        porcentaje_cumplimiento: number;
      }[];
    };
    expect(cuerpo.datos.map((d) => d.id)).toEqual([andina]);
    const fila = cuerpo.datos[0];
    expect(fila).toMatchObject({ usuarios_activos: 48, porcentaje_ingreso_30d: 63 });
    const tablero = await como(e.usuarios.superadmin)
      .get(`/tablero?empresa_id=${andina}`)
      .expect(200);
    const delTablero = (tablero.body as { cumplimiento: { porcentaje: number } }).cumplimiento
      .porcentaje;
    expect(delTablero).toBe(50);
    expect(fila?.porcentaje_cumplimiento).toBe(delTablero);
    // Sin planes, pagos, almacenamiento ni «Entrar como soporte» (decisión #45).
    const texto = JSON.stringify(r.body).toLowerCase();
    for (const prohibido of ['plan', 'pago', 'almacenamiento', 'soporte', 'renov']) {
      expect(texto).not.toContain(prohibido);
    }
    // El filtro y la búsqueda traen solo lo que corresponde.
    const todas = await como(e.usuarios.superadmin)
      .get('/empresas?origen=emifast&q=ANDINA&por_pagina=100')
      .set('X-Marca', await claveDeMarca(bd, e.feseguros))
      .expect(200);
    for (const d of (todas.body as typeof cuerpo).datos) {
      expect(d.origen).toBe('emifast');
      expect(normalizarBusqueda(d.razon_social)).toContain('andina');
    }
    const manual = await como(e.usuarios.superadmin)
      .get(`/empresas?origen=manual&q=${encodeURIComponent(e.sufijo)}`)
      .set('X-Marca', await claveDeMarca(bd, e.feseguros))
      .expect(200);
    expect((manual.body as typeof cuerpo).datos.map((d) => d.id)).not.toContain(andina);

    // El detalle trae los mismos indicadores.
    const detalle = await como(e.usuarios.adminFeSeguros).get(`/empresas/${andina}`).expect(200);
    expect(detalle.body).toMatchObject({
      origen: 'emifast',
      indicadores: {
        usuarios_activos: 48,
        usuarios_ingreso_30d: 30,
        porcentaje_ingreso_30d: 63,
        cumplimiento: { porcentaje: 50 },
      },
      admins: [],
      poliza_vigente: null,
      puede_nombrar_admin: true,
    });
  });

  // ── CP-ORG-11 · CP-ORG-17 ─────────────────────────────────────────────────

  it('CP-ORG-11, CP-ORG-17, RN-ORG-03: solo el superadmin suspende; sin motivo 422; con motivo queda auditado; otra vez 409; al reactivar vuelven a ingresar', async () => {
    const empresa = await empresaSinAdmin();
    const dni = nuevoDni();
    await usuario(empresa, { dni, password: CLAVE, email: `rosa.${dni}@example.com` });
    const login = () =>
      request(servidor).post('/v1/auth/login').send({ identificador: dni, clave: CLAVE });
    expect((await login()).status).toBe(200);

    const aa = await como(e.usuarios.adminFeSeguros).post(`/empresas/${empresa}/suspender`, {
      accion: 'suspender',
      motivo: 'Solicitud del cliente',
    });
    expect(aa.status).toBe(403);
    expect(c(aa).error.codigo).toBe('SIN_PERMISO');

    const sin = await como(e.usuarios.superadmin).post(`/empresas/${empresa}/suspender`, {
      accion: 'suspender',
    });
    expect(sin.status).toBe(422);
    expect(c(sin).error.fields).toContainEqual(
      expect.objectContaining({ campo: 'motivo', mensaje: MENSAJE_MOTIVO_SUSPENSION }),
    );
    expect((await bd.empresa.findUniqueOrThrow({ where: { id: empresa } })).estado).toBe('activa');

    await como(e.usuarios.superadmin)
      .post(`/empresas/${empresa}/suspender`, {
        accion: 'suspender',
        motivo: 'Solicitud del cliente',
      })
      .expect(200, { id: empresa, estado: 'suspendida' });
    const auditoria = await bd.registroAuditoria.findFirstOrThrow({
      where: { accion: 'empresa.suspender', entidad_id: empresa },
    });
    expect(auditoria.usuario_id).toBe(e.usuarios.superadmin);
    expect(auditoria.despues).toMatchObject({
      estado: 'suspendida',
      motivo: 'Solicitud del cliente',
    });
    expect((await login()).status).toBe(403);

    const otra = await como(e.usuarios.superadmin).post(`/empresas/${empresa}/suspender`, {
      accion: 'suspender',
      motivo: 'Solicitud del cliente',
    });
    expect(otra.status).toBe(409);
    expect(c(otra).error).toMatchObject({
      codigo: 'TRANSICION_INVALIDA',
      mensaje: MENSAJE_TRANSICION_EMPRESA,
    });

    await como(e.usuarios.superadmin)
      .post(`/empresas/${empresa}/suspender`, { accion: 'reactivar' })
      .expect(200, { id: empresa, estado: 'activa' });
    expect((await login()).status).toBe(200);
    const reactivar = await como(e.usuarios.superadmin).post(`/empresas/${empresa}/suspender`, {
      accion: 'reactivar',
    });
    expect(reactivar.status).toBe(409);
    expect(MENSAJE_CONFIRMAR_SUSPENSION).toContain('Sus datos se conservan.');
  });

  // ── CP-ORG-18 ─────────────────────────────────────────────────────────────

  it('CP-ORG-18, RN-ORG-08, RN-ACT-16: «Nombrar admin» solo sin admin; la persona queda invitada, al aceptar recibe el Kit; Andina responde 409; queda auditado', async () => {
    const empresa = await empresaSinAdmin();
    const poliza = await bd.polizaSctr.create({
      data: {
        empresa_id: empresa,
        numero: `SCTR-S01-${nuevoDni()}`,
        vigencia_desde: new Date(Date.now() - 10 * DIA),
        vigencia_hasta: new Date(Date.now() + 300 * DIA),
        estado: 'vigente',
        trabajadores_planilla: 0,
      },
    });
    const codigo = `S01${nuevoDni()}`;
    await bd.enlaceActivacion.create({
      data: {
        empresa_id: empresa,
        poliza_id: poliza.id,
        codigo,
        url: `https://escuela.prueba.pe/a/${codigo}`,
        qr_png_key: `activacion/${codigo}/qr.png`,
        activo: true,
      },
    });
    const sin = await como(e.usuarios.adminFeSeguros).get(`/empresas/${empresa}`).expect(200);
    expect(sin.body).toMatchObject({ puede_nombrar_admin: true, admins: [] });
    expect((sin.body as { poliza_vigente: { numero: string } }).poliza_vigente.numero).toBe(
      poliza.numero,
    );
    const conAdmin = await como(e.usuarios.adminFeSeguros).get(`/empresas/${e.andina}`).expect(200);
    expect(conAdmin.body).toMatchObject({ puede_nombrar_admin: false });
    // El admin de empresa no nombra admins: el botón solo es de la consola.
    const propia = await como(e.usuarios.adminAndina).get(`/empresas/${e.andina}`).expect(200);
    expect(propia.body).toMatchObject({ puede_nombrar_admin: false });
    expect(
      (await como(e.usuarios.adminAndina).post(`/empresas/${e.andina}/admin`, admin())).status,
    ).toBe(403);

    const datos = admin();
    const r = await como(e.usuarios.adminFeSeguros)
      .post(`/empresas/${empresa}/admin`, datos)
      .expect(201);
    const nombrado = r.body as { usuario_id: string; estado: string; cuenta_existente: boolean };
    expect(nombrado).toMatchObject({ estado: 'invitado', cuenta_existente: false });
    const u = await bd.usuario.findUniqueOrThrow({
      where: { id: nombrado.usuario_id },
      include: { roles: { include: { rol: true } } },
    });
    expect(u.roles.map((x) => x.rol.clave)).toEqual(['admin_empresa']);
    const token = await enlaceDe(datos.email);
    expect((await como(e.usuarios.adminFeSeguros).get(`/empresas/${empresa}`)).body).toMatchObject({
      puede_nombrar_admin: false,
    });

    expect((await activar(token)).status).toBe(200);
    expect((await bd.usuario.findUniqueOrThrow({ where: { id: u.id } })).estado).toBe('activo');
    await colas.esperarVacia();
    expect(
      await bd.envioMensaje.count({
        where: { usuario_id: u.id, plantilla: { clave: 'kit_arranque' } },
      }),
    ).toBe(1);

    const otra = await como(e.usuarios.adminFeSeguros).post(`/empresas/${e.andina}/admin`, admin());
    expect(otra.status).toBe(409);
    expect(c(otra).error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: MENSAJE_EMPRESA_CON_ADMIN,
    });
    const segunda = await como(e.usuarios.superadmin).post(`/empresas/${empresa}/admin`, admin());
    expect(segunda.status).toBe(409);

    const auditoria = await bd.registroAuditoria.findFirstOrThrow({
      where: { accion: 'empresa.nombrar_admin', entidad_id: u.id },
    });
    expect(auditoria).toMatchObject({ usuario_id: e.usuarios.adminFeSeguros, empresa_id: empresa });
  });

  // ── CP-ORG-19 (@propuesto, P-160 #330) ────────────────────────────────────

  it('CP-ORG-19, P-160: a una pre-matriculada de la planilla se le suma el rol en su misma cuenta, conserva su estado y define su contraseña con el enlace', async () => {
    const empresa = await empresaSinAdmin();
    const rosa = await usuario(empresa, { estado: 'pre_matriculado' });
    const datos = admin({ nro_documento: rosa.nro_documento });
    const r = await como(e.usuarios.adminFeSeguros)
      .post(`/empresas/${empresa}/admin`, datos)
      .expect(201);
    expect(r.body).toMatchObject({
      usuario_id: rosa.id,
      estado: 'pre_matriculado',
      cuenta_existente: true,
      email: datos.email,
    });
    const antes = await bd.usuario.findUniqueOrThrow({
      where: { id: rosa.id },
      include: { roles: { include: { rol: true } } },
    });
    expect(antes.estado).toBe('pre_matriculado');
    expect(antes.roles.map((x) => x.rol.clave).sort()).toEqual(['admin_empresa', 'trabajador']);
    expect(await bd.usuario.count({ where: { empresa_id: empresa } })).toBe(1);
    // Con el enlace vigente cuenta como admin invitado: no se nombra otro.
    expect(
      (await como(e.usuarios.adminFeSeguros).post(`/empresas/${empresa}/admin`, admin())).status,
    ).toBe(409);

    const token = await enlaceDe(datos.email);
    expect((await activar(token)).status).toBe(200);
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: rosa.id } });
    expect(despues.estado).toBe('activo');
    expect(despues.password_hash).toMatch(/^\$argon2id\$/);
    const auditoria = await bd.registroAuditoria.findFirstOrThrow({
      where: { accion: 'usuario.activar', entidad_id: rosa.id },
    });
    expect(auditoria.antes).toMatchObject({ estado: 'pre_matriculado' });
  });

  it('CP-ORG-19, P-160: el trabajador activo con PIN sigue activo, define su contraseña y el PIN deja de servir', async () => {
    const empresa = await empresaSinAdmin();
    const email = `pin.${randomUUID().slice(0, 8)}@example.com`;
    const jose = await usuario(empresa, { pin: '4821', email });
    const r = await como(e.usuarios.superadmin)
      .post(
        `/empresas/${empresa}/admin`,
        admin({ nro_documento: jose.nro_documento, email: 'otro@example.com' }),
      )
      .expect(201);
    // Conserva el correo que verificó al activarse.
    expect(r.body).toMatchObject({ estado: 'activo', cuenta_existente: true, email });
    const token = await enlaceDe(email);
    expect((await activar(token)).status).toBe(200);
    const despues = await bd.usuario.findUniqueOrThrow({ where: { id: jose.id } });
    expect(despues).toMatchObject({ estado: 'activo', pin_hash: null });
    const conPin = await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: jose.nro_documento, clave: '4821' });
    expect(conPin.status).toBe(401);
    const conClave = await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: jose.nro_documento, clave: CLAVE });
    expect(conClave.status).toBe(200);
  });

  it('CP-ORG-19, P-160: quien ya tiene contraseña solo recibe el rol y un aviso por correo, sin enlace', async () => {
    const empresa = await empresaSinAdmin();
    const email = `clave.${randomUUID().slice(0, 8)}@example.com`;
    const luis = await usuario(empresa, { password: CLAVE, email });
    const r = await como(e.usuarios.adminFeSeguros)
      .post(`/empresas/${empresa}/admin`, admin({ nro_documento: luis.nro_documento, email }))
      .expect(201);
    expect(r.body).toMatchObject({ estado: 'activo', cuenta_existente: true, invitacion: null });
    expect(await bd.tokenAcceso.count({ where: { usuario_id: luis.id } })).toBe(0);
    const avisos = await bd.envioMensaje.count({
      where: { usuario_id: luis.id, plantilla: { clave: 'admin_nombrado' } },
    });
    expect(avisos).toBe(1);
  });

  it('RN-USR-06: nombrar a alguien dado de baja en la empresa → 409 y no cambia nada', async () => {
    const empresa = await empresaSinAdmin();
    const baja = await usuario(empresa, { estado: 'inactivo' });
    const r = await como(e.usuarios.adminFeSeguros).post(
      `/empresas/${empresa}/admin`,
      admin({ nro_documento: baja.nro_documento }),
    );
    expect(r.status).toBe(409);
    expect(await bd.usuarioRol.count({ where: { usuario_id: baja.id } })).toBe(1);
  });
});
