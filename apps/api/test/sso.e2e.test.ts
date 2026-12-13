import 'reflect-metadata';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SesionUsuario } from '../src/seguridad/index.js';
import { type AppSso, cabeceraSesion, crearAppSso, ingresarConSso, rol } from './sso-apoyo.js';

// HU-A12 (#61) sin base de datos: roles, validación, OpenAPI y la ida y vuelta del SSO hasta antes
// de consultar la base. Lo que consulta la base está en sso.integracion.test.ts.

const ANDINA = 'e0000000-0000-4000-8000-0000000000a1';
const FESEGUROS = 'a0000000-0000-4000-8000-000000000001';
const LIMA = '50000000-0000-4000-8000-0000000000a1';

const SESIONES = {
  admin: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000aa',
    empresa_id: ANDINA,
    aseguradora_id: null,
    roles: [rol('admin_empresa')],
  },
  supervisor: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000ab',
    empresa_id: ANDINA,
    aseguradora_id: null,
    roles: [rol('supervisor', { sede_id: LIMA }), rol('trabajador')],
  },
  trabajador: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000ac',
    empresa_id: ANDINA,
    aseguradora_id: null,
    roles: [rol('trabajador')],
  },
  aseguradora: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000ad',
    empresa_id: null,
    aseguradora_id: FESEGUROS,
    roles: [rol('admin_aseguradora')],
  },
  superadmin: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000ae',
    empresa_id: null,
    aseguradora_id: null,
    roles: [rol('superadmin')],
  },
} satisfies Record<string, SesionUsuario>;

describe('HU-A12 · Conexiones SSO sin base de datos (#61)', () => {
  let sso: AppSso;

  beforeAll(async () => {
    sso = await crearAppSso();
  });

  afterAll(async () => {
    await sso.app.close();
  });

  it('RN-SEG-08: /sso sin sesión responde 401 NO_AUTENTICADO', async () => {
    const r = await request(sso.servidor).get('/v1/sso').expect(401);
    expect(r.body).toEqual({
      error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
    });
  });

  it.each(['supervisor', 'trabajador', 'aseguradora'] as const)(
    'RN-SEG-08: el rol %s no administra el SSO (403 SIN_PERMISO en GET, POST, PATCH y DELETE)',
    async (quien) => {
      const h = cabeceraSesion(SESIONES[quien]);
      const id = 'c0000000-0000-4000-8000-000000000001';
      const cuerpo = { proveedor: 'microsoft', dominio_permitido: 'andina.pe' };
      for (const r of [
        await request(sso.servidor).get('/v1/sso').set(h),
        await request(sso.servidor).post('/v1/sso').set(h).send(cuerpo),
        await request(sso.servidor).patch(`/v1/sso/${id}`).set(h).send({ activa: false }),
        await request(sso.servidor).delete(`/v1/sso/${id}`).set(h),
      ]) {
        expect(r.status).toBe(403);
        expect(r.body).toEqual({
          error: { codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' },
        });
      }
    },
  );

  it('RN-SEG-10: dominio y proveedor inválidos responden 422 VALIDACION en español', async () => {
    const r = await request(sso.servidor)
      .post('/v1/sso')
      .set(cabeceraSesion(SESIONES.admin))
      .send({ proveedor: 'saml', dominio_permitido: 'andina', activa: 'si', extra: 1 })
      .expect(422);
    const error = (r.body as { error: { codigo: string; fields: unknown } }).error;
    expect(error.codigo).toBe('VALIDACION');
    const campos = (error.fields as { campo: string; mensaje: string }[]).map(
      (f) => `${f.campo}: ${f.mensaje}`,
    );
    expect(campos).toEqual(
      expect.arrayContaining([
        'proveedor: Elige Microsoft o Google.',
        'dominio_permitido: Ingresa un dominio válido, por ejemplo andina.pe.',
        'activa: Indica si la conexión está activa.',
        'extra: Este campo no está permitido.',
      ]),
    );
  });

  it('un id que no es UUID responde 404 como uno inexistente (decisión #9)', async () => {
    const r = await request(sso.servidor)
      .delete('/v1/sso/no-es-uuid')
      .set(cabeceraSesion(SESIONES.admin))
      .expect(404);
    expect(r.body).toEqual({
      error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
    });
  });

  it('el admin de empresa no crea conexiones en otra empresa (404, decisión #9)', async () => {
    const r = await request(sso.servidor)
      .post('/v1/sso')
      .set(cabeceraSesion(SESIONES.admin))
      .send({
        proveedor: 'google',
        dominio_permitido: 'arequipa.pe',
        empresa_id: 'e0000000-0000-4000-8000-0000000000a2',
      })
      .expect(404);
    expect((r.body as { error: { codigo: string } }).error.codigo).toBe('NO_ENCONTRADO');
  });

  it('el superadmin debe elegir la empresa de la conexión (422)', async () => {
    const r = await request(sso.servidor)
      .post('/v1/sso')
      .set(cabeceraSesion(SESIONES.superadmin))
      .send({ proveedor: 'google', dominio_permitido: 'andina.pe' })
      .expect(422);
    expect((r.body as { error: { fields: unknown } }).error.fields).toEqual([
      { campo: 'empresa_id', codigo: 'obligatorio', mensaje: 'Elige la empresa de la conexión.' },
    ]);
  });

  it('OpenAPI: /sso declara token y respuestas; /auth/sso es público', async () => {
    const r = await request(sso.servidor).get('/v1/openapi.json').expect(200);
    const rutas = (r.body as { paths: unknown }).paths as Record<
      string,
      Record<string, { security?: unknown; responses: object }>
    >;
    expect(Object.keys(rutas['/v1/sso'] ?? {}).sort()).toEqual(['get', 'post']);
    expect(Object.keys(rutas['/v1/sso/{id}'] ?? {}).sort()).toEqual(['delete', 'patch']);
    expect(rutas['/v1/sso']?.post?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(rutas['/v1/sso']?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '401', '403', '404', '409', '422']),
    );
    expect(rutas['/v1/auth/sso/{proveedor}']?.get?.security).toBeUndefined();
    expect(Object.keys(rutas['/v1/auth/sso/{proveedor}/retorno']?.get?.responses ?? {})).toEqual(
      expect.arrayContaining(['401', '403', '404']),
    );
  });

  it('RN-SEG-10: iniciar el SSO redirige al proveedor con PKCE y deja el estado en una cookie httpOnly', async () => {
    const r = await request(sso.servidor).get('/v1/auth/sso/microsoft').expect(302);
    const destino = new URL(String(r.headers.location));
    expect(destino.host).toBe('microsoft.proveedor.prueba');
    expect(destino.searchParams.get('redirect_uri')).toBe(
      'http://localhost:4000/v1/auth/sso/microsoft/retorno',
    );
    expect(destino.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    const cookie = String(([] as string[]).concat(r.headers['set-cookie'] ?? [])[0]);
    expect(cookie).toMatch(/^novit_sso=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/v1\/auth\/sso/);
    expect(cookie).not.toContain(destino.searchParams.get('state') ?? '¬');
  });

  it('un proveedor desconocido responde 404', async () => {
    await request(sso.servidor).get('/v1/auth/sso/saml').expect(404);
    await request(sso.servidor).get('/v1/auth/sso/saml/retorno').expect(404);
  });

  it('el retorno sin la cookie, con otro state, con la cookie de otro proveedor o con un código rechazado responde 401', async () => {
    await request(sso.servidor)
      .get('/v1/auth/sso/google/retorno')
      .query({ code: 'rosa@andina.pe', state: 'x' })
      .expect(401);

    const ida = await request(sso.servidor).get('/v1/auth/sso/google').expect(302);
    const cookie = String(([] as string[]).concat(ida.headers['set-cookie'] ?? [])[0]).split(
      ';',
    )[0];
    const state = new URL(String(ida.headers.location)).searchParams.get('state') ?? '';
    await request(sso.servidor)
      .get('/v1/auth/sso/google/retorno')
      .query({ code: 'rosa@andina.pe', state: `${state}x` })
      .set('cookie', String(cookie))
      .expect(401);
    await request(sso.servidor)
      .get('/v1/auth/sso/microsoft/retorno')
      .query({ code: 'rosa@andina.pe', state })
      .set('cookie', String(cookie))
      .expect(401);

    const r = await ingresarConSso(sso.servidor, 'google', 'rechazado');
    expect(r.status).toBe(401);
    // La cookie se borra en el retorno: sirve una sola vez.
    expect(String(([] as string[]).concat(r.headers['set-cookie'] ?? [])[0])).toMatch(
      /^novit_sso=;/,
    );
    expect(sso.iniciador.ingresos).toEqual([]);
  });
});

describe('SSO no disponible (#61, P-70 #132)', () => {
  it('fuera de local, sin SECRETOS_CLAVE_CIFRADO el SSO responde 404 aunque haya proveedor', async () => {
    const sso = await crearAppSso({ APP_ENTORNO: 'pruebas' });
    try {
      await request(sso.servidor).get('/v1/auth/sso/google').expect(404);
    } finally {
      await sso.app.close();
    }
  });
});
