import 'reflect-metadata';
import { Controller, Get, Param } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { RolAsignado } from '@novit/reglas';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import {
  type AlcanceSolicitud,
  AlcanceActual,
  estaEnAlcance,
  exigirEnAlcance,
  RequierePermiso,
  RequiereRol,
  type SesionUsuario,
  type SolicitudConSesion,
} from '../src/seguridad/index.js';
import { configuracionDePrueba } from './utilidades.js';

// Guard de rol y alcance (#52): RN-SEG-08, RN-ORG-02, CP-SEG-09 y CP-SEG-10. Los usuarios viven en
// memoria; la RLS de la base se prueba en packages/db/src/rls.integracion.test.ts.

const FESEGUROS = 'a0000000-0000-4000-8000-000000000001';
const SUR = 'a0000000-0000-4000-8000-000000000002';
const ANDINA = 'e0000000-0000-4000-8000-0000000000a1';
const AREQUIPA = 'e0000000-0000-4000-8000-0000000000a2';
const MINERA_SUR = 'e0000000-0000-4000-8000-0000000000b1';
const PLANTA_LIMA = '50000000-0000-4000-8000-0000000000a1';
const PLANTA_CALLAO = '50000000-0000-4000-8000-0000000000a2';

const ASEGURADORA_DE: Record<string, string> = {
  [ANDINA]: FESEGUROS,
  [AREQUIPA]: FESEGUROS,
  [MINERA_SUR]: SUR,
};

interface UsuarioDemo {
  id: string;
  nombres: string;
  empresa_id: string;
  sede_id: string;
}

const USUARIOS: UsuarioDemo[] = [
  {
    id: 'f0000000-0000-4000-8000-000000000001',
    nombres: 'Rosa Quispe',
    empresa_id: ANDINA,
    sede_id: PLANTA_LIMA,
  },
  {
    id: 'f0000000-0000-4000-8000-000000000002',
    nombres: 'Juan Flores',
    empresa_id: ANDINA,
    sede_id: PLANTA_LIMA,
  },
  {
    id: 'f0000000-0000-4000-8000-000000000003',
    nombres: 'Elena Ccori',
    empresa_id: ANDINA,
    sede_id: PLANTA_CALLAO,
  },
  {
    id: 'f0000000-0000-4000-8000-000000000004',
    nombres: 'José Mamani',
    empresa_id: AREQUIPA,
    sede_id: '50000000-0000-4000-8000-0000000000b2',
  },
  {
    id: 'f0000000-0000-4000-8000-000000000005',
    nombres: 'Lucía Condori',
    empresa_id: MINERA_SUR,
    sede_id: '50000000-0000-4000-8000-0000000000c1',
  },
];

const [ROSA, , , JOSE, LUCIA] = USUARIOS as [
  UsuarioDemo,
  UsuarioDemo,
  UsuarioDemo,
  UsuarioDemo,
  UsuarioDemo,
];

const conAlcance = (u: UsuarioDemo) => ({
  ...u,
  aseguradora_id: ASEGURADORA_DE[u.empresa_id] ?? null,
  usuario_id: u.id,
});

/** Rutas de prueba con la forma de las de 07-api-rest.md. */
@Controller('sonda-alcance')
class SondaAlcanceController {
  @Get('usuarios')
  @RequierePermiso('usuario.ver')
  listar(@AlcanceActual() alcance: AlcanceSolicitud): { id: string; nombres: string }[] {
    return USUARIOS.map(conAlcance)
      .filter((u) => estaEnAlcance(alcance, u))
      .map(({ id, nombres }) => ({ id, nombres }));
  }

  @Get('usuarios/:id')
  @RequierePermiso('usuario.ver')
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id') id: string): { id: string } {
    const usuario = USUARIOS.map(conAlcance).find((u) => u.id === id);
    return { id: exigirEnAlcance(alcance, usuario).id };
  }

  @Get('empresas/suspender')
  @RequierePermiso('empresa.suspender')
  suspender(): { ok: true } {
    return { ok: true };
  }

  @Get('solicitudes/aprobar')
  @RequierePermiso('activacion.aprobar')
  aprobar(@AlcanceActual() alcance: AlcanceSolicitud): AlcanceSolicitud {
    return alcance;
  }

  @Get('mis-matriculas')
  @RequiereRol('trabajador')
  misMatriculas(@AlcanceActual() alcance: AlcanceSolicitud): AlcanceSolicitud {
    return alcance;
  }

  /** Sin @RequierePermiso ni @RequiereRol: el guard la niega. */
  @Get('sin-declarar')
  sinDeclarar(): { ok: true } {
    return { ok: true };
  }
}

const rol = (clave: RolAsignado['clave'], extra: Partial<RolAsignado> = {}): RolAsignado => ({
  clave,
  sede_id: null,
  aprueba_activacion: false,
  ...extra,
});

const SESIONES = {
  adminAndina: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000aa',
    empresa_id: ANDINA,
    aseguradora_id: null,
    roles: [rol('admin_empresa')],
  },
  supervisorLima: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000ab',
    empresa_id: ANDINA,
    aseguradora_id: null,
    roles: [rol('supervisor', { sede_id: PLANTA_LIMA }), rol('trabajador')],
  },
  trabajadoraRosa: {
    usuario_id: ROSA.id,
    empresa_id: ANDINA,
    aseguradora_id: null,
    roles: [rol('trabajador')],
  },
  adminFeSeguros: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000ac',
    empresa_id: null,
    aseguradora_id: FESEGUROS,
    roles: [rol('admin_aseguradora')],
  },
  superadmin: {
    usuario_id: 'f0000000-0000-4000-8000-0000000000ad',
    empresa_id: null,
    aseguradora_id: null,
    roles: [rol('superadmin')],
  },
} satisfies Record<string, SesionUsuario>;

type Servidor = Parameters<typeof request>[0];

describe('Guard de rol y alcance (#52, RN-SEG-08)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;

  beforeAll(async () => {
    const config = configuracionDePrueba();
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
      controllers: [SondaAlcanceController],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    // Hace las veces de la autenticación: deja la sesión en la solicitud.
    app.use((req: SolicitudConSesion, _res: Response, next: NextFunction) => {
      const cabecera = req.headers['x-sesion-prueba'];
      if (typeof cabecera === 'string') req.sesion = JSON.parse(cabecera) as SesionUsuario;
      next();
    });
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  const como = (sesion: SesionUsuario | null, ruta: string) => {
    const r = request(servidor).get(`/v1/sonda-alcance/${ruta}`);
    return sesion === null ? r : r.set('x-sesion-prueba', JSON.stringify(sesion));
  };

  const ids = (body: unknown) => (body as { id: string }[]).map((u) => u.id).sort();

  it('sin sesión responde 401 NO_AUTENTICADO', async () => {
    const r = await como(null, 'usuarios').expect(401);
    expect(r.body).toEqual({
      error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
    });
  });

  it('las rutas públicas siguen sin sesión', async () => {
    await request(servidor).get('/v1/salud').expect(200);
  });

  it('CP-SEG-09: el admin de Empresa Andina recibe 404 por un usuario de otra empresa, igual que por uno inexistente', async () => {
    const otra = await como(SESIONES.adminAndina, `usuarios/${JOSE.id}`).expect(404);
    const inexistente = await como(
      SESIONES.adminAndina,
      'usuarios/f0000000-0000-4000-8000-0000000000ff',
    ).expect(404);
    expect(otra.body).toEqual({
      error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
    });
    expect(otra.body).toEqual(inexistente.body);
    await como(SESIONES.adminAndina, `usuarios/${ROSA.id}`).expect(200);
  });

  it('RN-SEG-08: el admin de empresa ve solo a los usuarios de su empresa', async () => {
    const r = await como(SESIONES.adminAndina, 'usuarios').expect(200);
    expect(ids(r.body)).toEqual(
      USUARIOS.filter((u) => u.empresa_id === ANDINA)
        .map((u) => u.id)
        .sort(),
    );
  });

  it('CP-SEG-10: el supervisor de Planta Lima solo ve trabajadores de Planta Lima', async () => {
    const r = await como(SESIONES.supervisorLima, 'usuarios').expect(200);
    expect(ids(r.body)).toEqual(
      USUARIOS.filter((u) => u.sede_id === PLANTA_LIMA)
        .map((u) => u.id)
        .sort(),
    );
    const callao = USUARIOS.find((u) => u.sede_id === PLANTA_CALLAO);
    await como(SESIONES.supervisorLima, `usuarios/${callao?.id}`).expect(404);
  });

  it('RN-ORG-02: el admin de FeSeguros ve los usuarios de sus empresas y no los de otra aseguradora', async () => {
    const r = await como(SESIONES.adminFeSeguros, 'usuarios').expect(200);
    expect(ids(r.body)).toEqual(
      USUARIOS.filter((u) => u.empresa_id !== MINERA_SUR)
        .map((u) => u.id)
        .sort(),
    );
    await como(SESIONES.adminFeSeguros, `usuarios/${LUCIA.id}`).expect(404);
  });

  it('RN-SEG-08: el superadmin ve toda la plataforma', async () => {
    const r = await como(SESIONES.superadmin, 'usuarios').expect(200);
    expect(ids(r.body)).toEqual(USUARIOS.map((u) => u.id).sort());
  });

  it('RN-SEG-08: un rol sin el permiso responde 403 SIN_PERMISO', async () => {
    const r = await como(SESIONES.trabajadoraRosa, 'usuarios').expect(403);
    expect(r.body).toEqual({
      error: { codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' },
    });
    // Solo el superadmin suspende empresas (decisión #58).
    await como(SESIONES.adminAndina, 'empresas/suspender').expect(403);
    await como(SESIONES.adminFeSeguros, 'empresas/suspender').expect(403);
    await como(SESIONES.superadmin, 'empresas/suspender').expect(200);
  });

  it('RN-ACT-10: el supervisor aprueba solicitudes solo si el admin lo habilitó', async () => {
    await como(SESIONES.supervisorLima, 'solicitudes/aprobar').expect(403);
    const habilitado: SesionUsuario = {
      ...SESIONES.supervisorLima,
      roles: [rol('supervisor', { sede_id: PLANTA_LIMA, aprueba_activacion: true })],
    };
    const r = await como(habilitado, 'solicitudes/aprobar').expect(200);
    expect(r.body).toMatchObject({ alcance: 'sede', sedes: [PLANTA_LIMA] });
  });

  it('decisión #58: el supervisor que también se capacita usa su rol de trabajador para lo propio', async () => {
    const r = await como(SESIONES.supervisorLima, 'mis-matriculas').expect(200);
    expect(r.body).toMatchObject({ alcance: 'propio', empresa_id: ANDINA, sedes: [] });
    await como(SESIONES.adminAndina, 'mis-matriculas').expect(403);
  });

  it('una ruta sin permiso ni rol declarado se niega (403 por defecto)', async () => {
    await como(SESIONES.superadmin, 'sin-declarar').expect(403);
  });

  it('una sesión incoherente no recibe alcance (falla cerrado)', async () => {
    await como({ ...SESIONES.adminAndina, empresa_id: null }, 'usuarios').expect(403);
    await como({ ...SESIONES.adminFeSeguros, aseguradora_id: null }, 'usuarios').expect(403);
    await como({ ...SESIONES.supervisorLima, roles: [rol('supervisor')] }, 'usuarios').expect(403);
  });

  it('OpenAPI: las rutas protegidas declaran el token y las respuestas 401, 403 y 404', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    const doc = r.body as {
      paths: Record<string, { get: { security?: unknown[]; responses: Record<string, unknown> } }>;
    };
    const ruta = doc.paths['/v1/sonda-alcance/usuarios/{id}']?.get;
    expect(ruta?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(ruta?.responses ?? {})).toEqual(
      expect.arrayContaining(['401', '403', '404']),
    );
    expect(doc.paths['/v1/salud']?.get.security).toBeUndefined();
  });
});
