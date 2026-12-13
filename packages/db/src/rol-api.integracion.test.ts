import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  type ContextoRls,
  crearClientePrisma,
  ejecutarConAlcance,
  type PrismaClient,
  ROL_API,
  ROL_APP,
  type TransaccionPrisma as Tx,
} from './index.js';
import { TABLAS_MIGRADAS } from './pruebas/especificacion.js';

// Rol de conexión de la API (#142, hallazgo M1 de la revisión de calidad en #93; RN-SEG-08 y
// CP-SEG-09). La prueba inicia sesión de verdad como `novit_api`: le asigna una contraseña al azar
// solo para esta ejecución y al final se la quita (PASSWORD NULL). Por eso DATABASE_URL_PRUEBAS
// nunca debe apuntar a una base donde la API ya use ese rol.
//
// Los datos los crea el propio novit_api con el contexto del sistema y todo corre en transacciones
// que se deshacen: no deja filas ni interfiere con las otras pruebas que corren en paralelo.

class Deshacer extends Error {}

const FESEGUROS = '00000000-0000-4000-8000-000000142001';
const ANDINA = '00000000-0000-4000-8000-0000001420a1';
const AREQUIPA = '00000000-0000-4000-8000-0000001420a2';
const SEDE_LIMA = '00000000-0000-4000-8000-0000001425a1';
const SEDE_CAYMA = '00000000-0000-4000-8000-0000001425a2';
const ROSA = '00000000-0000-4000-8000-000000142101'; // trabajadora de Andina
const JOSE = '00000000-0000-4000-8000-000000142102'; // trabajador de Arequipa

const ctxAndina: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: ROSA };

const RLS = /42501|row-level security/i;
const SIN_PRIVILEGIO = /42501|permission denied|must be owner|debe ser dueño/i;

async function datos(tx: Tx): Promise<void> {
  await tx.$executeRawUnsafe(`
    INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
    VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20142142141', 'Escuela de Prevención',
            'escuela.rol-api.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
      ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20142142142', 'mineria', 'lead', 'activa'),
      ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20142142143', 'construccion', 'emifast', 'activa')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO sede (id, empresa_id, nombre) VALUES
      ('${SEDE_LIMA}', '${ANDINA}', 'Planta Lima'),
      ('${SEDE_CAYMA}', '${AREQUIPA}', 'Obra Cayma')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO usuario (id, empresa_id, aseguradora_id, sede_id, tipo_documento, nro_documento,
                         nombres, apellido_paterno, email, debe_cambiar_password, estado, origen)
    VALUES
      ('${ROSA}', '${ANDINA}', NULL, '${SEDE_LIMA}', 'dni', '48142001', 'Rosa', 'Quispe', NULL, false, 'activo', 'emifast'),
      ('${JOSE}', '${AREQUIPA}', NULL, '${SEDE_CAYMA}', 'dni', '48142002', 'José', 'Mamani', NULL, false, 'activo', 'emifast')`);
}

/** Vuelve de novit_app a novit_api y borra el contexto: la conexión queda como la de la API. */
async function sinRolNiContexto(tx: Tx): Promise<void> {
  await tx.$executeRawUnsafe('RESET ROLE');
  await tx.$queryRaw`
    SELECT set_config('app.nivel', '', true), set_config('app.empresa_id', '', true),
           set_config('app.aseguradora_id', '', true), set_config('app.usuario_id', '', true)`;
}

/** Fija el contexto como lo hace `aplicarAlcance`, pero sin el SET ROLE. */
async function soloContexto(tx: Tx, empresaId: string): Promise<void> {
  await tx.$queryRaw`
    SELECT set_config('app.nivel', 'empresa', true), set_config('app.empresa_id', ${empresaId}, true)`;
}

async function usuarioActual(tx: Tx): Promise<string> {
  const [fila] = await tx.$queryRaw<{ usuario: string }[]>`SELECT current_user::text AS usuario`;
  return fila?.usuario ?? '';
}

const ids = async (tx: Tx, sql: string): Promise<string[]> =>
  (await tx.$queryRawUnsafe<{ id: string }[]>(sql)).map((f) => f.id).sort();

const conteo = async (tx: Tx, tabla: string): Promise<number> => {
  const [fila] = await tx.$queryRawUnsafe<{ total: number }[]>(
    `SELECT count(*)::int AS total FROM ${tabla}`,
  );
  return fila?.total ?? -1;
};

/** La sentencia falla sin abortar la transacción. */
async function esperaRechazo(tx: Tx, sql: string, patron: RegExp): Promise<void> {
  await tx.$executeRawUnsafe('SAVEPOINT intento');
  let error: unknown;
  try {
    await tx.$executeRawUnsafe(sql);
  } catch (e) {
    error = e;
  }
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT intento');
  expect(error, `debió fallar: ${sql}`).toBeDefined();
  expect(JSON.stringify(error, Object.getOwnPropertyNames(error)) + String(error)).toMatch(patron);
}

describe('Rol de conexión de la API: novit_api (#142, RN-SEG-08)', () => {
  let dueno: PrismaClient;
  let api: PrismaClient;
  let nombreDueno: string;

  beforeAll(async () => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    dueno = crearClientePrisma(url);
    const [fila] = await dueno.$queryRaw<
      { usuario: string }[]
    >`SELECT current_user::text AS usuario`;
    nombreDueno = fila?.usuario ?? '';
    // Hexadecimal: no necesita comillas escapadas. Nunca se registra.
    const clave = randomBytes(24).toString('hex');
    await dueno.$executeRawUnsafe(`ALTER ROLE ${ROL_API} PASSWORD '${clave}'`);
    const urlApi = new URL(url);
    urlApi.username = ROL_API;
    urlApi.password = clave;
    api = crearClientePrisma(urlApi.toString());
  });

  afterAll(async () => {
    await api.$disconnect();
    await dueno.$executeRawUnsafe(`ALTER ROLE ${ROL_API} PASSWORD NULL`);
    await dueno.$disconnect();
  });

  async function enTransaccion(prueba: (tx: Tx) => Promise<void>): Promise<void> {
    await expect(
      api.$transaction(
        async (tx) => {
          await aplicarAlcance(tx, CONTEXTO_SISTEMA);
          await datos(tx);
          await sinRolNiContexto(tx);
          await prueba(tx);
          throw new Deshacer();
        },
        { timeout: 30_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }

  it('tiene LOGIN, hereda de novit_app, no salta la RLS y no es dueño de nada', async () => {
    const [rol] = await dueno.$queryRaw<
      {
        login: boolean;
        hereda: boolean;
        superusuario: boolean;
        salta_rls: boolean;
        crea_roles: boolean;
        crea_bases: boolean;
      }[]
    >`SELECT rolcanlogin AS login, rolinherit AS hereda, rolsuper AS superusuario,
             rolbypassrls AS salta_rls, rolcreaterole AS crea_roles, rolcreatedb AS crea_bases
      FROM pg_roles WHERE rolname = ${ROL_API}`;
    expect(rol).toEqual({
      login: true,
      hereda: true,
      superusuario: false,
      salta_rls: false,
      crea_roles: false,
      crea_bases: false,
    });

    // Solo es miembro de novit_app, con INHERIT y SET.
    const membresias = await dueno.$queryRaw<{ rol: string; hereda: boolean; set: boolean }[]>`
      SELECT m.roleid::regrole::text AS rol, m.inherit_option AS hereda, m.set_option AS set
      FROM pg_auth_members m WHERE m.member = ${ROL_API}::regrole`;
    expect(membresias).toEqual([{ rol: ROL_APP, hereda: true, set: true }]);

    const [propios] = await dueno.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM pg_class WHERE relowner = ${ROL_API}::regrole`;
    expect(propios?.total).toBe(0);

    // Hereda los permisos de novit_app, pero no toca el historial de migraciones.
    const [privilegios] = await dueno.$queryRaw<{ empresa: boolean; migraciones: boolean }[]>`
      SELECT has_table_privilege(${ROL_API}, 'empresa', 'SELECT') AS empresa,
             has_table_privilege(${ROL_API}, '_prisma_migrations', 'SELECT') AS migraciones`;
    expect(privilegios).toEqual({ empresa: true, migraciones: false });
  });

  it('CP-SEG-09: conectada como novit_api y sin contexto, la API no ve ni escribe ninguna fila', async () => {
    // Fuera de una transacción, tal como consultaría un servicio que olvidó `ejecutarConAlcance`.
    const [sesion] = await api.$queryRaw<
      { usuario: string }[]
    >`SELECT current_user::text AS usuario`;
    expect(sesion?.usuario).toBe(ROL_API);
    expect(await api.empresa.findMany({ select: { id: true } })).toEqual([]);
    expect(await api.rol.count()).toBe(0);

    await enTransaccion(async (tx) => {
      expect(await usuarioActual(tx)).toBe(ROL_API);
      for (const tabla of TABLAS_MIGRADAS) expect(await conteo(tx, tabla), tabla).toBe(0);
      await esperaRechazo(
        tx,
        `INSERT INTO sede (empresa_id, nombre) VALUES ('${ANDINA}', 'Planta Callao')`,
        RLS,
      );
      expect(await tx.$executeRawUnsafe(`UPDATE usuario SET nombres = 'X'`)).toBe(0);
      expect(await tx.$executeRawUnsafe(`DELETE FROM sede`)).toBe(0);
    });
  });

  it('RN-SEG-08: con contexto, la RLS aplica aunque falle o falte el SET ROLE', async () => {
    await enTransaccion(async (tx) => {
      // El SET ROLE al dueño falla: novit_api no puede escalar.
      await esperaRechazo(tx, `SET LOCAL ROLE "${nombreDueno}"`, SIN_PRIVILEGIO);
      await soloContexto(tx, ANDINA);
      expect(await usuarioActual(tx)).toBe(ROL_API);

      expect(await ids(tx, `SELECT id::text FROM empresa`)).toEqual([ANDINA]);
      expect(await ids(tx, `SELECT id::text FROM sede`)).toEqual([SEDE_LIMA]);
      expect(await ids(tx, `SELECT id::text FROM usuario`)).toEqual([ROSA]);
      expect(await ids(tx, `SELECT id::text FROM usuario WHERE id = '${JOSE}'`)).toEqual([]);
      expect(
        await tx.$executeRawUnsafe(`UPDATE usuario SET nombres = 'X' WHERE id = '${JOSE}'`),
      ).toBe(0);
      await esperaRechazo(
        tx,
        `INSERT INTO sede (empresa_id, nombre) VALUES ('${AREQUIPA}', 'Obra Yanahuara')`,
        RLS,
      );
    });
  });

  it('RN-SEG-08: ejecutarConAlcance pasa a novit_app y aísla por empresa', async () => {
    await enTransaccion(async (tx) => {
      await aplicarAlcance(tx, ctxAndina);
      expect(await usuarioActual(tx)).toBe(ROL_APP);
      expect(await ids(tx, `SELECT id::text FROM empresa`)).toEqual([ANDINA]);
      expect(await ids(tx, `SELECT id::text FROM usuario`)).toEqual([ROSA]);
    });
    // Con el cliente real y una transacción propia (sin los datos de arriba, ya deshechos).
    const actual = await ejecutarConAlcance(api, ctxAndina, (tx) => usuarioActual(tx));
    expect(actual).toBe(ROL_APP);
  });

  it('novit_api no puede desactivar la RLS, cambiar el esquema ni leer las migraciones', async () => {
    await enTransaccion(async (tx) => {
      await esperaRechazo(tx, `ALTER TABLE empresa DISABLE ROW LEVEL SECURITY`, SIN_PRIVILEGIO);
      await esperaRechazo(tx, `DROP POLICY empresa_alcance ON empresa`, SIN_PRIVILEGIO);
      await esperaRechazo(tx, `CREATE TABLE intruso (id int)`, SIN_PRIVILEGIO);
      await esperaRechazo(tx, `SELECT 1 FROM _prisma_migrations`, SIN_PRIVILEGIO);
      await esperaRechazo(tx, `ALTER ROLE ${ROL_API} BYPASSRLS`, SIN_PRIVILEGIO);
    });
  });

  it('la migración no cambia en silencio un novit_api que salta la RLS', async (contexto) => {
    const [sesion] = await dueno.$queryRaw<{ super: boolean }[]>`
      SELECT rolsuper AS super FROM pg_roles WHERE rolname = current_user`;
    // Solo un superusuario puede dar BYPASSRLS (la CI lo es; el dueño en Neon no).
    if (sesion?.super !== true) contexto.skip();

    const sql = readFileSync(
      resolve(import.meta.dirname, '../prisma/migrations/20261214010000_rol_api/migration.sql'),
      'utf8',
    );
    await expect(
      dueno.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`ALTER ROLE ${ROL_API} BYPASSRLS`);
        await tx.$executeRawUnsafe(sql);
      }),
    ).rejects.toThrow(/atributos que saltan la RLS/);

    // Se deshizo: el rol sigue sin BYPASSRLS, y la migración vuelve a correr sin cambios.
    const [rol] = await dueno.$queryRaw<{ salta_rls: boolean }[]>`
      SELECT rolbypassrls AS salta_rls FROM pg_roles WHERE rolname = ${ROL_API}`;
    expect(rol?.salta_rls).toBe(false);
    await expect(dueno.$executeRawUnsafe(sql)).resolves.toBeDefined();
  });
});
