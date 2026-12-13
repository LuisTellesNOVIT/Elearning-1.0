import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SesionUsuario } from '../src/seguridad/index.js';
import { type AppSso, cabeceraSesion, crearAppSso, ingresarConSso, rol } from './sso-apoyo.js';

// HU-A12 (#61) contra PostgreSQL: /sso con la RLS de #52 y su auditoría (RN-SEG-08, RN-SEG-12) y
// el ingreso con SSO (RN-SEG-10, CP-SEG-14 y CP-SEG-15 propuestos en #57). Los datos usan
// identificadores y dominios nuevos en cada corrida: no chocan con otras pruebas ni con la semilla.

const sufijo = randomUUID().slice(0, 8);
const idDe = (r: request.Response): string => (r.body as { id: string }).id;
const ruc = () => `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`;

const ASEGURADORA = randomUUID();
const ANDINA = randomUUID();
const AREQUIPA = randomUUID();
const DOMINIO_ANDINA = `andina-${sufijo}.pe`;
const DOMINIO_AREQUIPA = `arequipa-${sufijo}.pe`;

const MARIA = randomUUID(); // admin_empresa de Andina
const ROSA = randomUUID(); // trabajadora activa de Andina, con correo corporativo
const JOSE = randomUUID(); // admin_empresa de Arequipa
const SUPERADMIN = randomUUID();
const CORREO_ROSA = `rosa.quispe@${DOMINIO_ANDINA}`;

const sesion = (
  usuario_id: string,
  empresa_id: string | null,
  clave: 'admin_empresa' | 'superadmin',
): SesionUsuario => ({
  usuario_id,
  empresa_id,
  aseguradora_id: null,
  roles: [rol(clave)],
});

const ADMIN_ANDINA = sesion(MARIA, ANDINA, 'admin_empresa');
const ADMIN_AREQUIPA = sesion(JOSE, AREQUIPA, 'admin_empresa');
const SA = sesion(SUPERADMIN, null, 'superadmin');

describe('HU-A12 · Integraciones de la empresa con PostgreSQL (#61)', () => {
  let db: PrismaClient;
  let sso: AppSso;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    db = crearClientePrisma(url);
    await db.aseguradora.create({
      data: {
        id: ASEGURADORA,
        razon_social: 'FeSeguros S.A.',
        ruc: ruc(),
        nombre_portal: 'Escuela de Prevención',
        dominio: `escuela-${sufijo}.prueba.pe`,
        logo_url: 'https://prueba.pe/logo.png',
        color_primario: '#287DA1',
        estado: 'activa',
      },
    });
    for (const [id, razon_social] of [
      [ANDINA, 'Empresa Andina S.A.C.'],
      [AREQUIPA, 'Constructora Arequipa S.A.'],
    ] as const) {
      await db.empresa.create({
        data: {
          id,
          aseguradora_id: ASEGURADORA,
          razon_social,
          ruc: ruc(),
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
        },
      });
    }
    const usuario = (
      id: string,
      empresa_id: string | null,
      nombres: string,
      email: string,
      estado: 'activo' | 'invitado' = 'activo',
    ) => ({
      id,
      empresa_id,
      tipo_documento: 'dni' as const,
      nro_documento: String(randomInt(10_000_000, 99_999_999)),
      nombres,
      apellido_paterno: 'Prueba',
      email,
      debe_cambiar_password: false,
      estado,
      origen: 'manual' as const,
    });
    await db.usuario.createMany({
      data: [
        usuario(MARIA, ANDINA, 'María Fuentes', `maria.fuentes@${DOMINIO_ANDINA}`),
        usuario(ROSA, ANDINA, 'Rosa Quispe', CORREO_ROSA),
        usuario(JOSE, AREQUIPA, 'José Mamani', `jose.mamani@${DOMINIO_AREQUIPA}`),
        usuario(SUPERADMIN, null, 'Soporte NOVIT', `soporte-${sufijo}@novit.pe`),
      ],
    });
    sso = await crearAppSso({ DATABASE_URL: url });
  });

  afterAll(async () => {
    await sso.app.close();
    await db.$disconnect();
  });

  beforeEach(async () => {
    sso.iniciador.ingresos.length = 0;
    // Cada prueba arma sus conexiones.
    await db.conexionSso.deleteMany({ where: { empresa_id: { in: [ANDINA, AREQUIPA] } } });
  });

  const crear = (s: SesionUsuario, cuerpo: object) =>
    request(sso.servidor).post('/v1/sso').set(cabeceraSesion(s)).send(cuerpo);

  const auditoria = (entidad_id: string) =>
    db.registroAuditoria.findMany({
      where: { entidad: 'conexion_sso', entidad_id },
      orderBy: { creado_en: 'asc' },
    });

  it('HU-A12 · RN-SEG-10: el admin de empresa conecta Microsoft con su dominio, normalizado y activo', async () => {
    const r = await crear(ADMIN_ANDINA, {
      proveedor: 'microsoft',
      dominio_permitido: ` @${DOMINIO_ANDINA.toUpperCase()} `,
    }).expect(201);
    expect(r.body).toMatchObject({
      empresa_id: ANDINA,
      proveedor: 'microsoft',
      dominio_permitido: DOMINIO_ANDINA,
      activa: true,
    });
    const lista = await request(sso.servidor)
      .get('/v1/sso')
      .set(cabeceraSesion(ADMIN_ANDINA))
      .expect(200);
    expect(lista.body).toEqual([r.body]);
  });

  it('RN-SEG-12: crear, editar y eliminar una conexión quedan auditados con antes, después, usuario e IP', async () => {
    const creada = await crear(ADMIN_ANDINA, {
      proveedor: 'google',
      dominio_permitido: DOMINIO_ANDINA,
    }).expect(201);
    const id = idDe(creada);
    const editada = await request(sso.servidor)
      .patch(`/v1/sso/${id}`)
      .set(cabeceraSesion(ADMIN_ANDINA))
      .send({ activa: false })
      .expect(200);
    expect((editada.body as { activa: boolean }).activa).toBe(false);
    await request(sso.servidor)
      .delete(`/v1/sso/${id}`)
      .set(cabeceraSesion(ADMIN_ANDINA))
      .expect(204);
    expect(await db.conexionSso.count({ where: { id } })).toBe(0);

    const registros = await auditoria(id);
    expect(registros.map((a) => a.accion)).toEqual(['sso.crear', 'sso.editar', 'sso.eliminar']);
    for (const a of registros) {
      expect(a).toMatchObject({ usuario_id: MARIA, empresa_id: ANDINA });
      expect(a.ip).not.toBeNull();
    }
    const [alta, cambio, baja] = registros;
    expect(alta?.antes).toBeNull();
    expect(alta?.despues).toEqual({
      empresa_id: ANDINA,
      proveedor: 'google',
      dominio_permitido: DOMINIO_ANDINA,
      activa: true,
    });
    expect(cambio?.antes).toMatchObject({ activa: true });
    expect(cambio?.despues).toMatchObject({ activa: false });
    expect(baja?.antes).toMatchObject({ activa: false });
    expect(baja?.despues).toBeNull();
  });

  it('un PATCH sin cambios no audita nada', async () => {
    const creada = await crear(ADMIN_ANDINA, {
      proveedor: 'google',
      dominio_permitido: DOMINIO_ANDINA,
    }).expect(201);
    await request(sso.servidor)
      .patch(`/v1/sso/${idDe(creada)}`)
      .set(cabeceraSesion(ADMIN_ANDINA))
      .send({ activa: true })
      .expect(200);
    expect((await auditoria(idDe(creada))).map((a) => a.accion)).toEqual(['sso.crear']);
  });

  it('P-70: una conexión repetida (empresa, proveedor y dominio) responde 409 CONFLICTO', async () => {
    await crear(ADMIN_ANDINA, { proveedor: 'microsoft', dominio_permitido: DOMINIO_ANDINA }).expect(
      201,
    );
    const r = await crear(ADMIN_ANDINA, {
      proveedor: 'microsoft',
      dominio_permitido: DOMINIO_ANDINA.toUpperCase(),
    }).expect(409);
    expect(r.body).toEqual({
      error: {
        codigo: 'CONFLICTO',
        mensaje: 'Ya existe una conexión de ese proveedor para ese dominio.',
      },
    });
    // Otro proveedor con el mismo dominio sí vale; y editar hacia un duplicado también es 409.
    const google = await crear(ADMIN_ANDINA, {
      proveedor: 'google',
      dominio_permitido: DOMINIO_ANDINA,
    }).expect(201);
    await request(sso.servidor)
      .patch(`/v1/sso/${idDe(google)}`)
      .set(cabeceraSesion(ADMIN_ANDINA))
      .send({ proveedor: 'microsoft' })
      .expect(409);
  });

  it('CP-SEG-09 · RN-SEG-08: un admin de empresa no ve ni cambia las conexiones de otra empresa (404)', async () => {
    const ajena = await crear(ADMIN_AREQUIPA, {
      proveedor: 'microsoft',
      dominio_permitido: DOMINIO_AREQUIPA,
    }).expect(201);
    const id = idDe(ajena);
    const lista = await request(sso.servidor)
      .get('/v1/sso')
      .set(cabeceraSesion(ADMIN_ANDINA))
      .expect(200);
    expect(lista.body).toEqual([]);
    const filtrada = await request(sso.servidor)
      .get('/v1/sso')
      .query({ empresa_id: AREQUIPA })
      .set(cabeceraSesion(ADMIN_ANDINA))
      .expect(200);
    expect(filtrada.body).toEqual([]);
    const inexistente = await request(sso.servidor)
      .patch(`/v1/sso/${randomUUID()}`)
      .set(cabeceraSesion(ADMIN_ANDINA))
      .send({ activa: false })
      .expect(404);
    const patch = await request(sso.servidor)
      .patch(`/v1/sso/${id}`)
      .set(cabeceraSesion(ADMIN_ANDINA))
      .send({ activa: false })
      .expect(404);
    expect(patch.body).toEqual(inexistente.body);
    await request(sso.servidor)
      .delete(`/v1/sso/${id}`)
      .set(cabeceraSesion(ADMIN_ANDINA))
      .expect(404);
    expect(await db.conexionSso.findUnique({ where: { id } })).toMatchObject({ activa: true });
  });

  it('RN-SEG-08: el superadmin administra las conexiones de cualquier empresa', async () => {
    const r = await crear(SA, {
      proveedor: 'google',
      dominio_permitido: DOMINIO_AREQUIPA,
      empresa_id: AREQUIPA,
      activa: false,
    }).expect(201);
    expect(r.body).toMatchObject({ empresa_id: AREQUIPA, activa: false });
    await crear(ADMIN_ANDINA, { proveedor: 'google', dominio_permitido: DOMINIO_ANDINA }).expect(
      201,
    );
    const solo = await request(sso.servidor)
      .get('/v1/sso')
      .query({ empresa_id: AREQUIPA })
      .set(cabeceraSesion(SA))
      .expect(200);
    expect((solo.body as { empresa_id: string }[]).map((c) => c.empresa_id)).toEqual([AREQUIPA]);
    await crear(SA, {
      proveedor: 'google',
      dominio_permitido: DOMINIO_AREQUIPA,
      empresa_id: randomUUID(),
    }).expect(404);
    const [a] = await auditoria(idDe(r));
    expect(a).toMatchObject({ accion: 'sso.crear', usuario_id: SUPERADMIN, empresa_id: AREQUIPA });
  });

  describe('Ingreso con SSO (RN-SEG-10)', () => {
    const usuarios = () => db.usuario.count({ where: { empresa_id: { in: [ANDINA, AREQUIPA] } } });

    it('CP-SEG-14: SSO rechazado por dominio o por usuario inexistente; no se crea ningún usuario', async () => {
      await crear(ADMIN_ANDINA, {
        proveedor: 'microsoft',
        dominio_permitido: DOMINIO_ANDINA,
      }).expect(201);
      const antes = await usuarios();
      for (const correo of [`rosa.quispe@otraempresa-${sufijo}.pe`, `nuevo@${DOMINIO_ANDINA}`]) {
        const r = await ingresarConSso(sso.servidor, 'microsoft', correo);
        expect(r.status).toBe(403);
        expect(r.body).toEqual({
          error: {
            codigo: 'SIN_PERMISO',
            mensaje: 'Tu cuenta no está registrada en esta empresa.',
          },
        });
      }
      expect(await usuarios()).toBe(antes);
      expect(sso.iniciador.ingresos).toEqual([]);
      // RN-SEG-12: los intentos rechazados quedan auditados con el dominio, sin el correo.
      const rechazos = await db.registroAuditoria.findMany({
        where: {
          accion: 'sso.ingreso_rechazado',
          OR: [DOMINIO_ANDINA, `otraempresa-${sufijo}.pe`].map((dominio) => ({
            despues: { path: ['dominio'], equals: dominio },
          })),
        },
      });
      expect(rechazos.map((a) => a.despues)).toEqual(
        expect.arrayContaining([
          { proveedor: 'microsoft', dominio: DOMINIO_ANDINA },
          { proveedor: 'microsoft', dominio: `otraempresa-${sufijo}.pe` },
        ]),
      );
      expect(rechazos).toHaveLength(2);
      expect(rechazos.every((a) => a.usuario_id === null && a.empresa_id === null)).toBe(true);
      expect(JSON.stringify(rechazos)).not.toContain('nuevo@');
    });

    it('CP-SEG-15: SSO con dominio permitido y usuario existente sigue con su cuenta, sin crear otra', async () => {
      await crear(ADMIN_ANDINA, { proveedor: 'google', dominio_permitido: DOMINIO_ANDINA }).expect(
        201,
      );
      const antes = await usuarios();
      const r = await ingresarConSso(sso.servidor, 'google', CORREO_ROSA.toUpperCase());
      expect(r.status).toBe(200);
      expect(sso.iniciador.ingresos).toHaveLength(1);
      expect(sso.iniciador.ingresos[0]).toMatchObject({
        proveedor: 'google',
        email: CORREO_ROSA,
        cuentas: [
          { usuario_id: ROSA, empresa_id: ANDINA, estado: 'activo', empresa_estado: 'activa' },
        ],
      });
      expect(await usuarios()).toBe(antes);
    });

    it('RN-SEG-10: con la conexión inactiva, de otro proveedor o con el correo sin verificar, responde 403', async () => {
      const google = await crear(ADMIN_ANDINA, {
        proveedor: 'google',
        dominio_permitido: DOMINIO_ANDINA,
        activa: false,
      }).expect(201);
      expect((await ingresarConSso(sso.servidor, 'google', CORREO_ROSA)).status).toBe(403);
      await request(sso.servidor)
        .patch(`/v1/sso/${idDe(google)}`)
        .set(cabeceraSesion(ADMIN_ANDINA))
        .send({ activa: true })
        .expect(200);
      expect((await ingresarConSso(sso.servidor, 'microsoft', CORREO_ROSA)).status).toBe(403);
      expect(
        (await ingresarConSso(sso.servidor, 'google', `${CORREO_ROSA}#no-verificado`)).status,
      ).toBe(403);
      expect(sso.iniciador.ingresos).toEqual([]);
      expect((await ingresarConSso(sso.servidor, 'google', CORREO_ROSA)).status).toBe(200);
    });

    it('RN-SEG-10: el dominio de otra empresa no da acceso a una cuenta de Andina', async () => {
      // Arequipa conecta el dominio de Andina: Rosa no existe en Arequipa.
      await crear(ADMIN_AREQUIPA, {
        proveedor: 'google',
        dominio_permitido: DOMINIO_ANDINA,
      }).expect(201);
      expect((await ingresarConSso(sso.servidor, 'google', CORREO_ROSA)).status).toBe(403);
    });

    it('decisiones #4 y #116: si el correo existe en dos empresas con SSO, llegan las dos cuentas para elegir', async () => {
      const rosaArequipa = randomUUID();
      await db.usuario.create({
        data: {
          id: rosaArequipa,
          empresa_id: AREQUIPA,
          tipo_documento: 'dni',
          nro_documento: String(randomInt(10_000_000, 99_999_999)),
          nombres: 'Rosa',
          apellido_paterno: 'Quispe',
          email: CORREO_ROSA,
          debe_cambiar_password: false,
          estado: 'activo',
          origen: 'manual',
        },
      });
      try {
        await crear(ADMIN_ANDINA, {
          proveedor: 'google',
          dominio_permitido: DOMINIO_ANDINA,
        }).expect(201);
        await crear(ADMIN_AREQUIPA, {
          proveedor: 'google',
          dominio_permitido: DOMINIO_ANDINA,
        }).expect(201);
        expect((await ingresarConSso(sso.servidor, 'google', CORREO_ROSA)).status).toBe(200);
        expect(sso.iniciador.ingresos[0]?.cuentas.map((c) => c.usuario_id).sort()).toEqual(
          [ROSA, rosaArequipa].sort(),
        );
      } finally {
        await db.usuario.update({
          where: { id: rosaArequipa },
          data: { eliminado_en: new Date() },
        });
      }
      // Un usuario con borrado lógico ya no cuenta.
      sso.iniciador.ingresos.length = 0;
      expect((await ingresarConSso(sso.servidor, 'google', CORREO_ROSA)).status).toBe(200);
      expect(sso.iniciador.ingresos[0]?.cuentas.map((c) => c.usuario_id)).toEqual([ROSA]);
    });
  });
});
