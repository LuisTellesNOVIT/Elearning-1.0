import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  type ContextoRls,
  crearClientePrisma,
  ejecutarConAlcance,
  type PrismaClient,
  ROL_APP,
  type TransaccionPrisma as Tx,
} from './index.js';
import { TABLAS_MIGRADAS } from './pruebas/especificacion.js';

// Row Level Security por empresa (#52): RN-SEG-08, RN-ORG-02 y CP-SEG-09. Los datos se crean como
// dueño de las tablas y se consultan «directo en la BD con el rol de la app» (novit_app). Todo corre
// en transacciones que se deshacen: la base queda como estaba.

class Deshacer extends Error {}

// Identificadores propios de este archivo (distintos de esquema.integracion.test.ts, que corre en
// paralelo) para no esperar por los mismos índices únicos.
const FESEGUROS = '00000000-0000-4000-8000-00000000b001';
const SUR = '00000000-0000-4000-8000-00000000b002';
const ANDINA = '00000000-0000-4000-8000-00000000b0a1';
const AREQUIPA = '00000000-0000-4000-8000-00000000b0a2';
const MINERA_SUR = '00000000-0000-4000-8000-00000000b0b1';
const SEDE_LIMA = '00000000-0000-4000-8000-00000000b5a1';
const SEDE_CAYMA = '00000000-0000-4000-8000-00000000b5a2';
const ROSA = '00000000-0000-4000-8000-00000000b101'; // trabajadora de Andina
const CARLOS = '00000000-0000-4000-8000-00000000b102'; // admin de Andina
const JOSE = '00000000-0000-4000-8000-00000000b103'; // trabajador de Arequipa
const LUCIA = '00000000-0000-4000-8000-00000000b104'; // trabajadora de Minera Sur
const ADMIN_FESEGUROS = '00000000-0000-4000-8000-00000000b105'; // admin_aseguradora, sin empresa
const SUPERADMIN = '00000000-0000-4000-8000-00000000b106'; // superadmin, sin empresa

const ctxAndina: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: CARLOS };
const ctxFeSeguros: ContextoRls = {
  nivel: 'aseguradora',
  aseguradoraId: FESEGUROS,
  usuarioId: ADMIN_FESEGUROS,
};

/** Tablas que se pueblan con una fila por empresa (o por usuario) para contar lo visible. */
const TABLAS_CON_DATOS = [
  'empresa',
  'sede',
  'area',
  'puesto',
  'usuario',
  'usuario_rol',
  'codigo_verificacion',
  'dispositivo_confiable',
  'sesion_acceso',
  'token_acceso',
  'conexion_sso',
  'registro_auditoria',
] as const;

async function datos(tx: Tx): Promise<void> {
  await tx.$executeRawUnsafe(`
    INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
    VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20888888881', 'Escuela de Prevención',
            'escuela.rls.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa'),
           ('${SUR}', 'Seguros del Sur S.A.', '20888888882', 'Prevención Sur',
            'sur.rls.prueba.pe', 'https://prueba.pe/sur.png', '#1F6F8B', 'activa')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
      ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20888888883', 'mineria', 'lead', 'activa'),
      ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20888888884', 'construccion', 'emifast', 'activa'),
      ('${MINERA_SUR}', '${SUR}', 'Minera del Sur S.A.', '20888888885', 'mineria', 'manual', 'activa')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO sede (id, empresa_id, nombre) VALUES
      ('${SEDE_LIMA}', '${ANDINA}', 'Planta Lima'),
      ('${SEDE_CAYMA}', '${AREQUIPA}', 'Obra Cayma'),
      (gen_random_uuid(), '${MINERA_SUR}', 'Mina Sur')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO area (empresa_id, nombre)
    SELECT id, 'Operaciones' FROM empresa WHERE id IN ('${ANDINA}', '${AREQUIPA}', '${MINERA_SUR}')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO puesto (empresa_id, nombre, nivel, alto_riesgo)
    SELECT id, 'Operario de planta', 'operativo', true FROM empresa
    WHERE id IN ('${ANDINA}', '${AREQUIPA}', '${MINERA_SUR}')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO usuario (id, empresa_id, aseguradora_id, sede_id, tipo_documento, nro_documento,
                         nombres, apellido_paterno, email, debe_cambiar_password, estado, origen)
    VALUES
      ('${ROSA}', '${ANDINA}', NULL, '${SEDE_LIMA}', 'dni', '48100001', 'Rosa', 'Quispe', NULL, false, 'activo', 'emifast'),
      ('${CARLOS}', '${ANDINA}', NULL, NULL, 'dni', '48100002', 'Carlos', 'Huamán', 'carlos.huaman@andina.pe', false, 'activo', 'manual'),
      ('${JOSE}', '${AREQUIPA}', NULL, '${SEDE_CAYMA}', 'dni', '48100003', 'José', 'Mamani', NULL, false, 'activo', 'emifast'),
      ('${LUCIA}', '${MINERA_SUR}', NULL, NULL, 'dni', '48100004', 'Lucía', 'Condori', NULL, false, 'activo', 'manual'),
      ('${ADMIN_FESEGUROS}', NULL, '${FESEGUROS}', NULL, 'dni', '48100005', 'Ana', 'Torres', 'ana.torres@feseguros.pe', false, 'activo', 'manual'),
      ('${SUPERADMIN}', NULL, NULL, NULL, 'dni', '48100006', 'Jorge', 'Salas', 'jorge.salas@novit.pe', false, 'activo', 'manual')`);
  const porUsuario = `FROM usuario WHERE id IN ('${ROSA}', '${CARLOS}', '${JOSE}', '${LUCIA}', '${ADMIN_FESEGUROS}', '${SUPERADMIN}')`;
  await tx.$executeRawUnsafe(`
    INSERT INTO usuario_rol (usuario_id, rol_id)
    SELECT u.id, (SELECT id FROM rol WHERE clave = 'trabajador') ${porUsuario.replace('FROM usuario', 'FROM usuario u')}`);
  await tx.$executeRawUnsafe(`
    INSERT INTO codigo_verificacion (usuario_id, canal, codigo_hash, expira_en)
    SELECT id, 'correo', 'hash-' || nro_documento, now() + interval '5 minutes' ${porUsuario}`);
  await tx.$executeRawUnsafe(`
    INSERT INTO dispositivo_confiable (usuario_id, huella, expira_en)
    SELECT id, 'huella-' || nro_documento, now() + interval '30 days' ${porUsuario}`);
  await tx.$executeRawUnsafe(`
    INSERT INTO sesion_acceso (usuario_id, refresh_hash, expira_en)
    SELECT id, 'refresh-' || nro_documento, now() + interval '30 days' ${porUsuario}`);
  await tx.$executeRawUnsafe(`
    INSERT INTO token_acceso (usuario_id, empresa_id, tipo, token_hash, expira_en)
    SELECT id, empresa_id, 'invitacion', 'token-' || nro_documento, now() + interval '7 days' ${porUsuario}`);
  await tx.$executeRawUnsafe(`
    INSERT INTO conexion_sso (empresa_id, proveedor, dominio_permitido, activa)
    SELECT id, 'microsoft', lower(replace(razon_social, ' ', '')) || '.pe', true FROM empresa
    WHERE id IN ('${ANDINA}', '${AREQUIPA}', '${MINERA_SUR}')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO registro_auditoria (empresa_id, usuario_id, accion, entidad, entidad_id)
    SELECT empresa_id, id, 'sesion.iniciar', 'usuario', id ${porUsuario}`);
  await tx.$executeRawUnsafe(`
    INSERT INTO integracion (tipo, aseguradora_id, activa, config, secretos_cifrados, estado)
    VALUES ('token_2fa', NULL, true, '{}', '\\x00'::bytea, 'conectada')
    ON CONFLICT (tipo, aseguradora_id) DO NOTHING`);
}

describe('Row Level Security por empresa en PostgreSQL 18 (#52)', () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  async function enTransaccion(prueba: (tx: Tx) => Promise<void>): Promise<void> {
    await expect(
      cliente.$transaction(
        async (tx) => {
          await prueba(tx);
          throw new Deshacer();
        },
        { timeout: 30_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }

  /** Ejecuta `consulta` como novit_app con el contexto y vuelve al dueño de las tablas. */
  async function como<T>(tx: Tx, contexto: ContextoRls, consulta: () => Promise<T>): Promise<T> {
    await aplicarAlcance(tx, contexto);
    try {
      return await consulta();
    } finally {
      await tx.$executeRawUnsafe('RESET ROLE');
    }
  }

  const filas = async (tx: Tx, sql: string): Promise<string[]> =>
    (await tx.$queryRawUnsafe<{ id: string }[]>(sql)).map((f) => f.id).sort();

  const conteo = async (tx: Tx, tabla: string): Promise<number> => {
    const [fila] = await tx.$queryRawUnsafe<{ total: number }[]>(
      `SELECT count(*)::int AS total FROM ${tabla}`,
    );
    return fila?.total ?? -1;
  };

  const conteos = async (tx: Tx): Promise<Record<string, number>> => {
    const resultado: Record<string, number> = {};
    for (const tabla of TABLAS_CON_DATOS) resultado[tabla] = await conteo(tx, tabla);
    return resultado;
  };

  /** La sentencia falla (RLS o permisos) sin abortar la transacción. */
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
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error)) + String(error)).toMatch(
      patron,
    );
  }

  const RLS = /42501|row-level security/i;
  const SIN_PRIVILEGIO = /42501|permission denied/i;

  it('RN-SEG-08: RLS activa en toda tabla de las etapas 0 y 1 y el rol de la app no la salta', async () => {
    const tablas = await cliente.$queryRaw<{ tabla: string; rls: boolean }[]>`
      SELECT c.relname AS tabla, c.relrowsecurity AS rls
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND c.relname <> '_prisma_migrations'
      ORDER BY c.relname`;
    expect(tablas.map((t) => t.tabla)).toEqual([...TABLAS_MIGRADAS].sort());
    expect(tablas.filter((t) => !t.rls)).toEqual([]);

    const [rol] = await cliente.$queryRaw<
      { superusuario: boolean; salta_rls: boolean; login: boolean }[]
    >`SELECT rolsuper AS superusuario, rolbypassrls AS salta_rls, rolcanlogin AS login
      FROM pg_roles WHERE rolname = ${ROL_APP}`;
    expect(rol).toEqual({ superusuario: false, salta_rls: false, login: false });

    // novit_app no toca el historial de migraciones de Prisma.
    const [privilegio] = await cliente.$queryRaw<{ puede: boolean }[]>`
      SELECT has_table_privilege(${ROL_APP}, '_prisma_migrations', 'SELECT') AS puede`;
    expect(privilegio?.puede).toBe(false);
  });

  it('RN-SEG-08: sin contexto el rol de la app no ve ni escribe nada (falla cerrado)', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      for (const tabla of [...TABLAS_MIGRADAS]) expect(await conteo(tx, tabla), tabla).toBe(0);
      await esperaRechazo(
        tx,
        `INSERT INTO sede (empresa_id, nombre) VALUES ('${ANDINA}', 'Planta Callao')`,
        RLS,
      );
    });
  });

  it('CP-SEG-09: con el contexto de Empresa Andina, la consulta directa no devuelve datos de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await como(tx, ctxAndina, async () => {
        // El usuario de otra empresa no existe para Andina, ni buscándolo por su id.
        expect(await filas(tx, `SELECT id::text FROM usuario WHERE id = '${JOSE}'`)).toEqual([]);
        expect(await filas(tx, `SELECT id::text FROM usuario`)).toEqual([ROSA, CARLOS].sort());
        expect(await filas(tx, `SELECT id::text FROM empresa`)).toEqual([ANDINA]);
        expect(await conteos(tx)).toEqual({
          empresa: 1,
          sede: 1,
          area: 1,
          puesto: 1,
          usuario: 2,
          usuario_rol: 2,
          codigo_verificacion: 2,
          dispositivo_confiable: 2,
          sesion_acceso: 2,
          token_acceso: 2,
          conexion_sso: 1,
          registro_auditoria: 2,
        });
        const otras = await tx.$queryRawUnsafe<{ total: number }[]>(`
          SELECT (SELECT count(*) FROM sede WHERE empresa_id <> '${ANDINA}')
               + (SELECT count(*) FROM area WHERE empresa_id <> '${ANDINA}')
               + (SELECT count(*) FROM puesto WHERE empresa_id <> '${ANDINA}')
               + (SELECT count(*) FROM token_acceso WHERE empresa_id IS DISTINCT FROM '${ANDINA}')
               + (SELECT count(*) FROM registro_auditoria WHERE empresa_id IS DISTINCT FROM '${ANDINA}')
               AS total`);
        expect(Number(otras[0]?.total)).toBe(0);
      });
    });
  });

  it('CP-SEG-09: Empresa Andina no crea, modifica ni borra datos de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await como(tx, ctxAndina, async () => {
        await esperaRechazo(
          tx,
          `INSERT INTO sede (empresa_id, nombre) VALUES ('${AREQUIPA}', 'Obra Yanahuara')`,
          RLS,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO usuario (empresa_id, tipo_documento, nro_documento, nombres, apellido_paterno,
                                debe_cambiar_password, estado, origen)
           VALUES ('${AREQUIPA}', 'dni', '48100009', 'Pedro', 'Ramos', true, 'pre_matriculado', 'manual')`,
          RLS,
        );
        // Mover a un trabajador propio a otra empresa tampoco se permite.
        await esperaRechazo(
          tx,
          `UPDATE usuario SET empresa_id = '${AREQUIPA}' WHERE id = '${ROSA}'`,
          RLS,
        );
        expect(
          await tx.$executeRawUnsafe(`UPDATE usuario SET nombres = 'X' WHERE id = '${JOSE}'`),
        ).toBe(0);
        expect(
          await tx.$executeRawUnsafe(`DELETE FROM area WHERE empresa_id = '${AREQUIPA}'`),
        ).toBe(0);
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE empresa SET nombre_portal = 'X' WHERE id <> '${ANDINA}'`,
          ),
        ).toBe(0);
        // Dentro de su empresa sí trabaja con normalidad.
        expect(
          await tx.$executeRawUnsafe(
            `INSERT INTO sede (empresa_id, nombre) VALUES ('${ANDINA}', 'Planta Callao')`,
          ),
        ).toBe(1);
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE usuario SET celular = '+51987001001' WHERE id = '${ROSA}'`,
          ),
        ).toBe(1);
      });
    });
  });

  it('RN-NOT-08, CP-NOT-19: plantilla_ajuste: todos leen la fila de NOVIT, cada uno escribe solo la suya', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      const [p] = await tx.$queryRawUnsafe<{ id: string }[]>(
        `INSERT INTO plantilla_mensaje (clave, canal, asunto, cuerpo, activa)
         VALUES ('rls_t135', 'correo', 'Asunto', 'Cuerpo', true) RETURNING id::text`,
      );
      const plantilla = p?.id ?? '';
      const fila = (empresa: string | null, aseguradora: string | null, asunto: string | null) => {
        const v = (x: string | null) => (x === null ? 'NULL' : `'${x}'`);
        return `INSERT INTO plantilla_ajuste (plantilla_id, empresa_id, aseguradora_id, asunto, activa, actualizado_por)
                VALUES ('${plantilla}', ${v(empresa)}, ${v(aseguradora)}, ${v(asunto)}, false, '${CARLOS}')`;
      };
      for (const f of [
        fila(null, null, 'De NOVIT'),
        fila(AREQUIPA, null, null),
        fila(null, SUR, null),
      ])
        await tx.$executeRawUnsafe(f);
      // Una sola fila de la plataforma, un solo alcance por fila y el texto solo en la de NOVIT.
      await esperaRechazo(tx, fila(null, null, null), /23505|unique/i);
      await esperaRechazo(tx, fila(ANDINA, FESEGUROS, null), /23514|check/i);
      await esperaRechazo(tx, fila(ANDINA, null, 'Hola'), /23514|check/i);

      const visibles = () =>
        filas(
          tx,
          `SELECT coalesce(empresa_id::text, aseguradora_id::text, 'novit') AS id
           FROM plantilla_ajuste WHERE plantilla_id = '${plantilla}'`,
        );
      const cambiar = (donde: string) =>
        tx.$executeRawUnsafe(
          `UPDATE plantilla_ajuste SET activa = true WHERE plantilla_id = '${plantilla}' AND ${donde}`,
        );
      await como(tx, ctxAndina, async () => {
        expect(await visibles()).toEqual(['novit']);
        await esperaRechazo(tx, fila(AREQUIPA, null, null), RLS);
        await esperaRechazo(tx, fila(null, FESEGUROS, null), RLS);
        expect(await cambiar('empresa_id IS NULL')).toBe(0);
        expect(await tx.$executeRawUnsafe(fila(ANDINA, null, null))).toBe(1);
        expect(await cambiar(`empresa_id = '${ANDINA}'`)).toBe(1);
      });
      await como(tx, ctxFeSeguros, async () => {
        expect(await visibles()).toEqual([ANDINA, AREQUIPA, 'novit'].sort());
        // Ve lo de sus empresas, pero no decide por ellas ni por NOVIT.
        expect(await cambiar('aseguradora_id IS NULL')).toBe(0);
        await esperaRechazo(tx, fila(null, SUR, null), RLS);
        expect(await tx.$executeRawUnsafe(fila(null, FESEGUROS, null))).toBe(1);
      });
    });
  });

  it('RN-RPS-01, CP-RPS-01: repaso_config: la empresa lee la general y la suya, y solo cambia la suya', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      const fila = (empresa: string | null, aseguradora: string | null, extra = '') => {
        const v = (x: string | null) => (x === null ? 'NULL' : `'${x}'`);
        return `INSERT INTO repaso_config (empresa_id, aseguradora_id, activo, dias, preguntas, alcance, plazo_dias, avisar_correo, actualizado_por)
                VALUES (${v(empresa)}, ${v(aseguradora)}, true, ${extra === '' ? "'{7}'" : extra}, 3, 'todos', 7, true, '${CARLOS}')`;
      };
      for (const f of [fila(AREQUIPA, null), fila(null, FESEGUROS), fila(null, SUR)])
        await tx.$executeRawUnsafe(f);
      await esperaRechazo(tx, fila(null, null), /23514|check/i);
      await esperaRechazo(tx, fila(ANDINA, FESEGUROS), /23514|check/i);
      await esperaRechazo(tx, fila(ANDINA, null, "'{366}'"), /23514|check/i);

      const visibles = () =>
        filas(tx, `SELECT coalesce(empresa_id, aseguradora_id)::text AS id FROM repaso_config`);
      const cambiar = (donde: string) =>
        tx.$executeRawUnsafe(`UPDATE repaso_config SET preguntas = 5 WHERE ${donde}`);
      await como(tx, ctxAndina, async () => {
        expect(await visibles()).toEqual([FESEGUROS]);
        expect(await cambiar('aseguradora_id IS NOT NULL')).toBe(0);
        await esperaRechazo(tx, fila(AREQUIPA, null), RLS);
        expect(await tx.$executeRawUnsafe(fila(ANDINA, null))).toBe(1);
        expect(await cambiar(`empresa_id = '${ANDINA}'`)).toBe(1);
      });
      await como(tx, ctxFeSeguros, async () => {
        expect(await visibles()).toEqual([ANDINA, AREQUIPA, FESEGUROS].sort());
        expect(await cambiar(`empresa_id = '${ANDINA}'`)).toBe(0);
        expect(await cambiar(`aseguradora_id = '${FESEGUROS}'`)).toBe(1);
      });
    });
  });

  it('RN-PRA-01, CP-PRA-08: practica_config: la empresa lee la general y la suya, y solo cambia la suya', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      const fila = (empresa: string | null, aseguradora: string | null, plazo = 30) => {
        const v = (x: string | null) => (x === null ? 'NULL' : `'${x}'`);
        return `INSERT INTO practica_config (empresa_id, aseguradora_id, activa, cursos, activaciones, plazo_dias, quien_registra, repeticion_dias, vigencia, avisar_correo)
                VALUES (${v(empresa)}, ${v(aseguradora)}, true, '{LOTO}', '{}', ${String(plazo)}, 'supervisor', 7, 'certificado', true)`;
      };
      for (const f of [fila(AREQUIPA, null), fila(null, FESEGUROS), fila(null, SUR)])
        await tx.$executeRawUnsafe(f);
      await esperaRechazo(tx, fila(null, null), /23514|check/i);
      await esperaRechazo(tx, fila(ANDINA, FESEGUROS), /23514|check/i);
      await esperaRechazo(tx, fila(ANDINA, null, 20), /23514|check/i);

      const visibles = () =>
        filas(tx, `SELECT coalesce(empresa_id, aseguradora_id)::text AS id FROM practica_config`);
      const cambiar = (donde: string) =>
        tx.$executeRawUnsafe(`UPDATE practica_config SET plazo_dias = 7 WHERE ${donde}`);
      await como(tx, ctxAndina, async () => {
        expect(await visibles()).toEqual([FESEGUROS]);
        expect(await cambiar('aseguradora_id IS NOT NULL')).toBe(0);
        await esperaRechazo(tx, fila(AREQUIPA, null), RLS);
        expect(await tx.$executeRawUnsafe(fila(ANDINA, null))).toBe(1);
        expect(await cambiar(`empresa_id = '${ANDINA}'`)).toBe(1);
      });
      await como(tx, ctxFeSeguros, async () => {
        expect(await visibles()).toEqual([ANDINA, AREQUIPA, FESEGUROS].sort());
        expect(await cambiar(`empresa_id = '${ANDINA}'`)).toBe(0);
        expect(await cambiar(`aseguradora_id = '${FESEGUROS}'`)).toBe(1);
      });
    });
  });

  it('RN-PRA-05 y RN-PRA-08, CP-PRA-06 y CP-PRA-07: practica: registra quien corresponde y nadie la cambia', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      const curso = '00000000-0000-4000-8000-00000000b701';
      await tx.$executeRawUnsafe(`
        INSERT INTO categoria (id, nombre, orden)
        VALUES ('00000000-0000-4000-8000-00000000b700', 'Prácticas RLS', 50)`);
      await tx.$executeRawUnsafe(`
        INSERT INTO curso (id, categoria_id, codigo, titulo, descripcion, portada_url, duracion_min, nivel, obligatorio, alto_riesgo, estado, version)
        VALUES ('${curso}', '00000000-0000-4000-8000-00000000b700', 'RLSPRA', 'Curso', 'Curso', '/x.jpg', 60, 'basico', false, false, 'publicado', 1)`);
      const personas = [
        [ROSA, ANDINA, '1'],
        [CARLOS, ANDINA, '2'],
        [JOSE, AREQUIPA, '3'],
      ] as const;
      const id = (tipo: string, n: string) => `00000000-0000-4000-8000-00000000b${tipo}${n}`;
      for (const [u, em, n] of personas) {
        await tx.$executeRawUnsafe(`
          INSERT INTO matricula (id, empresa_id, usuario_id, curso_id, origen, estado, avance_pct, nota_minima, version_curso)
          VALUES ('${id('80', n)}', '${em}', '${u}', '${curso}', 'admin', 'aprobado', 100, 14, 1)`);
        await tx.$executeRawUnsafe(`
          INSERT INTO certificado (id, empresa_id, matricula_id, usuario_id, curso_id, codigo, nota, emitido_en, vence_en, estado, pdf_key, hash_verificacion)
          VALUES ('${id('90', n)}', '${em}', '${id('80', n)}', '${u}', '${curso}', 'FS-RL-2027-0000000${n}', 17, now(), now() + interval '1 year', 'vigente', 'x/${n}.pdf', '${n.repeat(64)}')`);
      }
      const practica = (n: 0 | 1 | 2, por: string, fechas = `'demostrada', now(), NULL`) => {
        const [u, em, k] = personas[n];
        return `INSERT INTO practica (empresa_id, usuario_id, curso_id, matricula_id, certificado_id, registrado_por, clave, pasos, resultado, vigente_hasta, proxima_en)
                VALUES ('${em}', '${u}', '${curso}', '${id('80', k)}', '${id('90', k)}', '${por}', gen_random_uuid(), '[{"id":"apaga"}]', ${fechas})`;
      };
      const enSede = (sede: string): ContextoRls => ({ ...ctxAndina, sedes: [sede] });

      await como(tx, ctxAndina, async () => {
        expect(await tx.$executeRawUnsafe(practica(0, CARLOS))).toBe(1);
        // A nombre de otro, la propia y la de otra empresa.
        await esperaRechazo(tx, practica(0, JOSE), RLS);
        await esperaRechazo(tx, practica(1, CARLOS), RLS);
        await esperaRechazo(tx, practica(2, CARLOS), RLS);
        await esperaRechazo(tx, practica(0, CARLOS, `'demostrada', NULL, now()`), /23514|check/i);
        await esperaRechazo(tx, `UPDATE practica SET nota = 'x'`, /42501|permission denied/i);
        await esperaRechazo(tx, `DELETE FROM practica`, /42501|permission denied/i);
      });
      // Ni el dueño de las tablas puede guardar una práctica propia.
      await esperaRechazo(tx, practica(1, CARLOS), /23514|check/i);
      await como(tx, enSede(SEDE_LIMA), async () => {
        expect(await conteo(tx, 'practica')).toBe(1);
        expect(await tx.$executeRawUnsafe(practica(0, CARLOS))).toBe(1);
      });
      await como(tx, enSede(SEDE_CAYMA), async () => {
        expect(await conteo(tx, 'practica')).toBe(0);
        await esperaRechazo(tx, practica(0, CARLOS), RLS);
      });
      await como(tx, ctxFeSeguros, async () => {
        expect(await conteo(tx, 'practica')).toBe(2);
        await esperaRechazo(tx, practica(0, ADMIN_FESEGUROS), RLS);
      });
      await como(tx, { nivel: 'todo', usuarioId: SUPERADMIN }, async () => {
        await esperaRechazo(tx, practica(0, SUPERADMIN), RLS);
      });
      const propio = (usuarioId: string): ContextoRls => ({
        nivel: 'empresa',
        empresaId: ANDINA,
        usuarioId,
        propio: true,
      });
      await como(tx, propio(ROSA), async () => {
        expect(await conteo(tx, 'practica')).toBe(2);
        await esperaRechazo(tx, practica(1, ROSA), RLS);
      });
      await como(tx, propio(CARLOS), async () => {
        expect(await conteo(tx, 'practica')).toBe(0);
      });
    });
  });

  it('RN-ORG-02: el admin de FeSeguros ve solo las empresas de su aseguradora y sus datos', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await como(tx, ctxFeSeguros, async () => {
        expect(await filas(tx, `SELECT id::text FROM empresa`)).toEqual([ANDINA, AREQUIPA].sort());
        expect(await filas(tx, `SELECT id::text FROM empresa WHERE id = '${MINERA_SUR}'`)).toEqual(
          [],
        );
        expect(await filas(tx, `SELECT id::text FROM aseguradora`)).toEqual([FESEGUROS]);
        // Usuarios de sus empresas y su propia cuenta; no el superadmin ni los de otra aseguradora.
        expect(await filas(tx, `SELECT id::text FROM usuario`)).toEqual(
          [ROSA, CARLOS, JOSE, ADMIN_FESEGUROS].sort(),
        );
        expect(await conteo(tx, 'sede')).toBe(2);
        await esperaRechazo(
          tx,
          `INSERT INTO empresa (aseguradora_id, razon_social, ruc, rubro, origen, estado)
           VALUES ('${SUR}', 'Otra S.A.', '20888888886', 'otro', 'manual', 'activa')`,
          RLS,
        );
        // empresa.crear dentro de su aseguradora.
        expect(
          await tx.$executeRawUnsafe(`
            INSERT INTO empresa (aseguradora_id, razon_social, ruc, rubro, origen, estado)
            VALUES ('${FESEGUROS}', 'Servicios Callao S.A.C.', '20888888887', 'servicios', 'manual', 'activa')`),
        ).toBe(1);
      });
    });
  });

  it('RN-SEG-08: el superadmin y los procesos del sistema ven toda la plataforma', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await como(tx, { nivel: 'todo', usuarioId: SUPERADMIN }, async () => {
        expect(await filas(tx, `SELECT id::text FROM empresa WHERE id::text LIKE '%b0%'`)).toEqual(
          [ANDINA, AREQUIPA, MINERA_SUR].sort(),
        );
        expect(await conteo(tx, 'integracion')).toBeGreaterThan(0);
      });
      await como(tx, ctxAndina, async () => {
        expect(await conteo(tx, 'integracion')).toBe(0);
        expect(await conteo(tx, 'integracion_flujo')).toBe(0);
      });
      await como(tx, ctxFeSeguros, async () => {
        expect(await conteo(tx, 'integracion')).toBe(0);
      });
    });
  });

  it('RN-SEG-08: cada cuenta sin empresa ve su propia fila; un trabajador no se cambia de empresa', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await como(
        tx,
        { nivel: 'aseguradora', aseguradoraId: FESEGUROS, usuarioId: ADMIN_FESEGUROS },
        async () => {
          expect(
            await tx.$executeRawUnsafe(
              `UPDATE usuario SET celular = '+51987002002' WHERE id = '${ADMIN_FESEGUROS}'`,
            ),
          ).toBe(1);
          expect(
            await filas(
              tx,
              `SELECT usuario_id::text AS id FROM sesion_acceso WHERE usuario_id = '${ADMIN_FESEGUROS}'`,
            ),
          ).toEqual([ADMIN_FESEGUROS]);
        },
      );
      await como(tx, { nivel: 'empresa', empresaId: ANDINA, usuarioId: ROSA }, async () => {
        await esperaRechazo(
          tx,
          `UPDATE usuario SET empresa_id = '${AREQUIPA}' WHERE id = '${ROSA}'`,
          RLS,
        );
      });
    });
  });

  it('tablas sin empresa_id (usuario_rol, códigos, dispositivos, sesiones) se filtran por la empresa del usuario', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await como(tx, ctxAndina, async () => {
        for (const tabla of [
          'usuario_rol',
          'codigo_verificacion',
          'dispositivo_confiable',
          'sesion_acceso',
        ]) {
          expect(
            await filas(tx, `SELECT DISTINCT usuario_id::text AS id FROM ${tabla}`),
            tabla,
          ).toEqual([ROSA, CARLOS].sort());
        }
        await esperaRechazo(
          tx,
          `INSERT INTO sesion_acceso (usuario_id, refresh_hash, expira_en)
           VALUES ('${JOSE}', 'refresh-robado', now() + interval '1 day')`,
          RLS,
        );
        expect(
          await tx.$executeRawUnsafe(
            `DELETE FROM dispositivo_confiable WHERE usuario_id = '${JOSE}'`,
          ),
        ).toBe(0);
      });
    });
  });

  it('RN-USR-08 y RN-SEG-08: Andina asigna roles de empresa con sus sedes, no roles altos ni sedes ajenas', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      const rol = (clave: string) => `(SELECT id FROM rol WHERE clave = '${clave}')`;
      await como(tx, ctxAndina, async () => {
        expect(
          await tx.$executeRawUnsafe(`
            INSERT INTO usuario_rol (usuario_id, rol_id, sede_id)
            VALUES ('${ROSA}', ${rol('supervisor')}, '${SEDE_LIMA}')`),
        ).toBe(1);
        await esperaRechazo(
          tx,
          `INSERT INTO usuario_rol (usuario_id, rol_id, sede_id)
           VALUES ('${ROSA}', ${rol('supervisor')}, '${SEDE_CAYMA}')`,
          RLS,
        );
        for (const alto of ['superadmin', 'admin_aseguradora']) {
          await esperaRechazo(
            tx,
            `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${CARLOS}', ${rol(alto)})`,
            RLS,
          );
        }
        // El catálogo de roles y permisos se lee, pero no se modifica.
        expect(await conteo(tx, 'rol')).toBe(5);
        expect(await conteo(tx, 'permiso')).toBeGreaterThan(0);
        expect(await tx.$executeRawUnsafe(`UPDATE permiso SET descripcion = 'X'`)).toBe(0);
      });
      await como(tx, { nivel: 'todo', usuarioId: SUPERADMIN }, async () => {
        expect(
          await tx.$executeRawUnsafe(
            `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${ADMIN_FESEGUROS}', ${rol('admin_aseguradora')})`,
          ),
        ).toBe(1);
      });
    });
  });

  describe('token_acceso frente a la RLS (pendientes de #51)', () => {
    const token = (usuario: string, empresa: string | null, hash: string, tipo = 'invitacion') => `
      INSERT INTO token_acceso (usuario_id, empresa_id, tipo, token_hash, expira_en)
      VALUES ('${usuario}', ${empresa === null ? 'NULL' : `'${empresa}'`}, '${tipo}', '${hash}',
              now() + interval '7 days')`;

    it('decisión #115: el token se emite desde un contexto que ve al usuario; si no lo ve, se rechaza', async () => {
      await enTransaccion(async (tx) => {
        await datos(tx);
        await como(tx, ctxAndina, async () => {
          expect(await tx.$executeRawUnsafe(token(ROSA, ANDINA, 'inv-rosa-2'))).toBe(1);
          // Trabajador de otra empresa y cuenta sin empresa: el trigger no los ve y rechaza.
          await esperaRechazo(tx, token(JOSE, AREQUIPA, 'inv-jose-2'), /23503|42501|row-level/i);
          await esperaRechazo(tx, token(ADMIN_FESEGUROS, null, 'rec-ana'), /23503|no coincide/i);
        });
        // /auth/recuperar: el flujo público emite con el contexto del sistema, que ve a la cuenta.
        await como(tx, CONTEXTO_SISTEMA, async () => {
          expect(
            await tx.$executeRawUnsafe(token(ADMIN_FESEGUROS, null, 'rec-ana', 'recuperacion')),
          ).toBe(1);
        });
      });
    });

    it('caso B3: si una cuenta sin empresa pasa a tener una, sus tokens pendientes se anulan', async () => {
      await enTransaccion(async (tx) => {
        await datos(tx);
        await tx.$executeRawUnsafe(`
          UPDATE token_acceso SET usado_en = now()
          WHERE token_hash = 'token-48100005'`);
        await tx.$executeRawUnsafe(
          token(ADMIN_FESEGUROS, null, 'rec-ana-pendiente', 'recuperacion'),
        );
        await como(tx, { nivel: 'todo', usuarioId: SUPERADMIN }, async () => {
          await tx.$executeRawUnsafe(
            `UPDATE usuario SET empresa_id = '${ANDINA}' WHERE id = '${ADMIN_FESEGUROS}'`,
          );
        });
        const tokens = await tx.$queryRawUnsafe<
          { token_hash: string; usado: boolean; anulado: boolean }[]
        >(`
          SELECT token_hash, usado_en IS NOT NULL AS usado, anulado_en IS NOT NULL AS anulado
          FROM token_acceso WHERE usuario_id = '${ADMIN_FESEGUROS}' ORDER BY token_hash`);
        expect(tokens).toEqual([
          { token_hash: 'rec-ana-pendiente', usado: false, anulado: true },
          // El ya usado queda como estaba.
          { token_hash: 'token-48100005', usado: true, anulado: false },
        ]);
      });
    });

    it('caso B3: al cambiar de empresa los tokens pendientes se anulan y siguen la empresa del usuario', async () => {
      await enTransaccion(async (tx) => {
        await datos(tx);
        await como(tx, ctxFeSeguros, async () => {
          expect(
            await tx.$executeRawUnsafe(
              `UPDATE usuario SET empresa_id = '${AREQUIPA}', sede_id = NULL WHERE id = '${ROSA}'`,
            ),
          ).toBe(1);
        });
        const [fila] = await tx.$queryRawUnsafe<{ empresa_id: string; anulado: boolean }[]>(`
          SELECT empresa_id::text, anulado_en IS NOT NULL AS anulado
          FROM token_acceso WHERE token_hash = 'token-48100001'`);
        expect(fila).toEqual({ empresa_id: AREQUIPA, anulado: true });
        // Cambiar otro dato del usuario no toca sus tokens.
        await tx.$executeRawUnsafe(token(JOSE, AREQUIPA, 'inv-jose-nuevo'));
        await tx.$executeRawUnsafe(`UPDATE usuario SET nombres = 'José Luis' WHERE id = '${JOSE}'`);
        const [nuevo] = await tx.$queryRawUnsafe<{ anulado: boolean }[]>(`
          SELECT anulado_en IS NOT NULL AS anulado FROM token_acceso WHERE token_hash = 'inv-jose-nuevo'`);
        expect(nuevo?.anulado).toBe(false);
      });
    });
  });

  it('RN-SEG-12: con el rol de la app la auditoría solo se agrega y se lee en su alcance', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await como(tx, ctxAndina, async () => {
        expect(
          await tx.$executeRawUnsafe(`
            INSERT INTO registro_auditoria (empresa_id, usuario_id, accion, entidad)
            VALUES ('${ANDINA}', '${CARLOS}', 'usuario.crear', 'usuario')`),
        ).toBe(1);
        await esperaRechazo(
          tx,
          `INSERT INTO registro_auditoria (empresa_id, usuario_id, accion, entidad)
           VALUES ('${AREQUIPA}', '${CARLOS}', 'usuario.crear', 'usuario')`,
          RLS,
        );
        await esperaRechazo(tx, `UPDATE registro_auditoria SET accion = 'x'`, SIN_PRIVILEGIO);
        await esperaRechazo(tx, `DELETE FROM registro_auditoria`, SIN_PRIVILEGIO);
      });
    });
  });

  it('ejecutarConAlcance usa novit_app solo dentro de la transacción', async () => {
    const dentro = await ejecutarConAlcance(cliente, ctxAndina, async (tx) => {
      const [fila] = await tx.$queryRaw<{ rol: string; nivel: string; empresa: string }[]>`
        SELECT current_user::text AS rol, current_setting('app.nivel') AS nivel,
               current_setting('app.empresa_id') AS empresa`;
      return fila;
    });
    expect(dentro).toEqual({ rol: ROL_APP, nivel: 'empresa', empresa: ANDINA });

    const [despues] = await cliente.$queryRaw<{ rol: string; nivel: string | null }[]>`
      SELECT current_user::text AS rol,
             nullif(current_setting('app.nivel', true), '') AS nivel`;
    expect(despues?.rol).not.toBe(ROL_APP);
    expect(despues?.nivel).toBeNull();
  });
});
