import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from './index.js';
import {
  esquemaPrisma,
  matrizDePermisos,
  PERMISOS_PENDIENTES_DE_MIGRACION,
  TABLAS_MIGRADAS,
} from './pruebas/especificacion.js';

// Esquema real tras `prisma migrate deploy` en PostgreSQL 18 (#51). La CI aplica las migraciones
// antes de este archivo. Las pruebas que escriben datos corren dentro de una transacción que se
// deshace al final: la base queda como estaba.

type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

class Deshacer extends Error {}

describe('Esquema de la etapa 0 en PostgreSQL 18 (#51)', () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  /** Ejecuta `prueba` en una transacción que siempre se deshace. */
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

  /** Comprueba que la sentencia falla con el código de PostgreSQL esperado, sin abortar la transacción. */
  async function esperaRechazo(
    tx: Tx,
    sql: string,
    codigo: '23503' | '23505' | '23514',
  ): Promise<void> {
    await tx.$executeRawUnsafe('SAVEPOINT intento');
    let error: unknown;
    try {
      await tx.$executeRawUnsafe(sql);
    } catch (e) {
      error = e;
    }
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT intento');
    expect(error, `debió fallar: ${sql}`).toBeDefined();
    const detalle = JSON.stringify(error, Object.getOwnPropertyNames(error)) + String(error);
    const patron = {
      '23503': /23503|foreign key|no coincide con la empresa/i,
      '23505': /23505|unique constraint/i,
      '23514': /23514|check constraint|violates check/i,
    }[codigo];
    expect(detalle).toMatch(patron);
  }

  it('las migraciones crearon exactamente las tablas de las etapas 0 y 1 (#164)', async () => {
    const filas = await cliente.$queryRaw<{ tabla: string }[]>`
      SELECT table_name::text AS tabla FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'
      ORDER BY 1`;
    expect(filas.map((f) => f.tabla)).toEqual([...TABLAS_MIGRADAS].sort());
  });

  it('los enums de la base tienen los valores del esquema, con empresa_origen corregido', async () => {
    const filas = await cliente.$queryRaw<{ nombre: string; valores: string[] }[]>`
      SELECT t.typname::text AS nombre, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS valores
      FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
      JOIN pg_namespace n ON n.oid = t.typnamespace AND n.nspname = 'public'
      GROUP BY t.typname`;
    const enBase = new Map(filas.map((f) => [f.nombre, f.valores]));
    expect(enBase).toEqual(esquemaPrisma().enums);
    expect(enBase.get('empresa_origen')).toEqual(['manual', 'emifast', 'lead']);
  });

  it('existen los índices clave de la etapa 0', async () => {
    const filas = await cliente.$queryRaw<{ nombre: string; definicion: string }[]>`
      SELECT indexname::text AS nombre, indexdef::text AS definicion FROM pg_indexes
      WHERE schemaname = 'public'`;
    const indices = new Map(filas.map((f) => [f.nombre, f.definicion]));
    const esperados: Record<string, RegExp> = {
      usuario_empresa_id_tipo_documento_nro_documento_key:
        /UNIQUE INDEX .* \(empresa_id, tipo_documento, nro_documento\) NULLS NOT DISTINCT$/,
      usuario_empresa_id_email_key:
        /UNIQUE INDEX .* \(empresa_id, email\) NULLS NOT DISTINCT WHERE \(\(pin_hash IS NULL\) AND \(email IS NOT NULL\)\)$/,
      usuario_id_empresa_id_key: /UNIQUE INDEX .* \(id, empresa_id\)$/,
      token_acceso_token_hash_key: /UNIQUE INDEX .* \(token_hash\)$/,
      token_acceso_usuario_id_tipo_creado_en_idx: /INDEX .* \(usuario_id, tipo, creado_en\)$/,
      sede_empresa_id_nombre_key: /UNIQUE INDEX .* \(empresa_id, lower\(sin_tildes\(/,
      area_empresa_id_nombre_key: /UNIQUE INDEX .* \(empresa_id, lower\(sin_tildes\(/,
      puesto_empresa_id_nombre_key: /UNIQUE INDEX .* \(empresa_id, lower\(sin_tildes\(/,
      aseguradora_ruc_key: /UNIQUE INDEX .* \(ruc\)$/,
      empresa_ruc_key: /UNIQUE INDEX .* \(ruc\)$/,
      empresa_emifast_id_key: /UNIQUE INDEX .* \(emifast_id\)$/,
      empresa_estado_idx: /INDEX .* \(estado\)$/,
      usuario_estado_idx: /INDEX .* \(estado\)$/,
      usuario_celular_idx: /INDEX .* \(celular\)$/,
      rol_clave_key: /UNIQUE INDEX .* \(clave\)$/,
      permiso_clave_key: /UNIQUE INDEX .* \(clave\)$/,
      rol_permiso_pkey: /UNIQUE INDEX .* \(rol_id, permiso_id\)$/,
      sesion_acceso_refresh_hash_key: /UNIQUE INDEX .* \(refresh_hash\)$/,
      dispositivo_confiable_huella_idx: /INDEX .* \(huella\)$/,
      // Decisión #133 (#152, migración de la etapa 2): una fila de plataforma por tipo y una de
      // Emifast por aseguradora.
      integracion_tipo_aseguradora_id_key:
        /UNIQUE INDEX .* \(tipo, aseguradora_id\) NULLS NOT DISTINCT$/,
      registro_auditoria_accion_idx: /INDEX .* \(accion\)$/,
    };
    for (const [nombre, patron] of Object.entries(esperados)) {
      expect(indices.get(nombre), nombre).toMatch(patron);
    }
  });

  it('toda clave foránea tiene un índice que empieza por ella (convenciones, sección 2)', async () => {
    const sinIndice = await cliente.$queryRaw<{ tabla: string; columna: string }[]>`
      SELECT c.conrelid::regclass::text AS tabla, a.attname::text AS columna
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])`;
    expect(sinIndice).toEqual([]);
  });

  it('catálogo de permisos y roles del sistema según la matriz aprobada (decisión #58)', async () => {
    const roles = await cliente.$queryRaw<{ clave: string; es_sistema: boolean }[]>`
      SELECT clave, es_sistema FROM rol WHERE empresa_id IS NULL ORDER BY clave`;
    expect(roles).toEqual(
      ['admin_aseguradora', 'admin_empresa', 'superadmin', 'supervisor', 'trabajador'].map(
        (clave) => ({ clave, es_sistema: true }),
      ),
    );

    const filas = await cliente.$queryRaw<{ clave: string; roles: string[] | null }[]>`
      SELECT p.clave, array_agg(r.clave::text ORDER BY r.clave) FILTER (WHERE r.clave IS NOT NULL) AS roles
      FROM permiso p
      LEFT JOIN rol_permiso rp ON rp.permiso_id = p.id
      LEFT JOIN rol r ON r.id = rp.rol_id
      GROUP BY p.clave`;
    const enBase = new Map(filas.map((f) => [f.clave, f.roles ?? []]));
    // Solo se descuentan los roles que llegan con una migración posterior (decisión #113).
    const matriz = new Map(
      matrizDePermisos().map((p) => {
        const pendientes = PERMISOS_PENDIENTES_DE_MIGRACION[p.clave] ?? [];
        return [p.clave, p.roles.filter((r) => !pendientes.includes(r)).sort()];
      }),
    );
    expect(enBase).toEqual(matriz);
    expect(enBase.get('activacion.aprobar')).toEqual(['admin_empresa', 'supervisor']);
  });

  it('usuario_rol.aprueba_activacion empieza en false (RN-ACT-10, decisión #58)', async () => {
    const [fila] = await cliente.$queryRaw<{ predeterminado: string }[]>`
      SELECT column_default AS predeterminado FROM information_schema.columns
      WHERE table_name = 'usuario_rol' AND column_name = 'aprueba_activacion'`;
    expect(fila?.predeterminado).toBe('false');
  });

  describe('restricciones con datos (se deshacen al terminar)', () => {
    const datosBase = async (tx: Tx) => {
      await tx.$executeRawUnsafe(`
        INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
        VALUES ('00000000-0000-4000-8000-000000000001', 'FeSeguros S.A.', '20999999991',
                'Escuela de Prevención', 'escuela.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa')`);
      await tx.$executeRawUnsafe(`
        INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
          ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001',
           'Empresa Andina S.A.C.', '20999999992', 'mineria', 'lead', 'activa'),
          ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000001',
           'Constructora Arequipa S.A.', '20999999993', 'construccion', 'emifast', 'activa')`);
    };

    const usuario = (
      empresa: string | null,
      documento: string,
      opciones: { email?: string; pin?: boolean; tipo?: string } = {},
    ) => `
      INSERT INTO usuario (empresa_id, tipo_documento, nro_documento, nombres, apellido_paterno,
                           email, pin_hash, debe_cambiar_password, estado, origen)
      VALUES (${empresa === null ? 'NULL' : `'${empresa}'`}, '${opciones.tipo ?? 'dni'}', '${documento}',
              'Rosa', 'Quispe', ${opciones.email === undefined ? 'NULL' : `'${opciones.email}'`},
              ${opciones.pin === true ? `'hash-pin'` : 'NULL'}, false, 'activo', 'manual')`;

    const ANDINA = '00000000-0000-4000-8000-0000000000a1';
    const AREQUIPA = '00000000-0000-4000-8000-0000000000a2';

    it('RN-USR-01: el mismo DNI vale en dos empresas pero no dos veces en la misma (decisión #4)', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        await tx.$executeRawUnsafe(usuario(ANDINA, '45678912'));
        await tx.$executeRawUnsafe(usuario(AREQUIPA, '45678912'));
        await tx.$executeRawUnsafe(usuario(ANDINA, '45678912', { tipo: 'ce' }));
        await esperaRechazo(tx, usuario(ANDINA, '45678912'), '23505');
      });
    });

    it('RN-USR-01: dos cuentas sin empresa no repiten documento (decisión #118)', async () => {
      await enTransaccion(async (tx) => {
        await tx.$executeRawUnsafe(usuario(null, '40123456'));
        await esperaRechazo(tx, usuario(null, '40123456'), '23505');
      });
    });

    it('decisión #116: el correo de una cuenta con contraseña es único dentro de su empresa, no en la plataforma', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        await tx.$executeRawUnsafe(usuario(ANDINA, '41111111', { email: 'rosa.quispe@andina.pe' }));
        await esperaRechazo(
          tx,
          usuario(ANDINA, '41111112', { email: 'rosa.quispe@andina.pe' }),
          '23505',
        );
        // La misma persona con contraseña en otra empresa usa el mismo correo (selector de #4).
        await tx.$executeRawUnsafe(
          usuario(AREQUIPA, '41111111', { email: 'rosa.quispe@andina.pe' }),
        );
        // Varias cuentas con contraseña y sin correo en la misma empresa (operarios, RN-USR-03).
        await tx.$executeRawUnsafe(usuario(ANDINA, '41111113'));
        await tx.$executeRawUnsafe(usuario(ANDINA, '41111114'));
      });
    });

    it('decisión #116: entre cuentas sin empresa el correo con contraseña no se repite (NULLS NOT DISTINCT)', async () => {
      await enTransaccion(async (tx) => {
        await tx.$executeRawUnsafe(usuario(null, '40000001', { email: 'admin@feseguros.pe' }));
        await esperaRechazo(
          tx,
          usuario(null, '40000002', { email: 'admin@feseguros.pe' }),
          '23505',
        );
        await tx.$executeRawUnsafe(usuario(null, '40000003'));
        await tx.$executeRawUnsafe(usuario(null, '40000004', { tipo: 'ce' }));
      });
    });

    it('RN-ACT-05: las cuentas con PIN quedan fuera del índice; el límite de 2 lo cuenta la API (decisiones #110 y #117)', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        await tx.$executeRawUnsafe(
          usuario(ANDINA, '42222220', { email: 'familia.huaman@gmail.com' }),
        );
        await tx.$executeRawUnsafe(
          usuario(ANDINA, '42222221', { email: 'familia.huaman@gmail.com', pin: true }),
        );
        await tx.$executeRawUnsafe(
          usuario(ANDINA, '42222222', { email: 'familia.huaman@gmail.com', pin: true }),
        );
      });
    });

    it('decisión #115: token_acceso guarda un hash único por token y se cuenta por usuario, tipo y fecha', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        await tx.$executeRawUnsafe(usuario(ANDINA, '45555555', { email: 'jose.mamani@andina.pe' }));
        const token = (tipo: string, hash: string) => `
          INSERT INTO token_acceso (usuario_id, empresa_id, tipo, token_hash, expira_en)
          SELECT id, empresa_id, '${tipo}', '${hash}', now() + interval '7 days'
          FROM usuario WHERE nro_documento = '45555555'`;
        await tx.$executeRawUnsafe(token('invitacion', 'hash-a'));
        await tx.$executeRawUnsafe(token('invitacion', 'hash-b'));
        await tx.$executeRawUnsafe(token('recuperacion', 'hash-c'));
        await esperaRechazo(tx, token('recuperacion', 'hash-a'), '23505');
        const [conteo] = await tx.$queryRawUnsafe<{ total: number }[]>(`
          SELECT count(*)::int AS total FROM token_acceso t JOIN usuario u ON u.id = t.usuario_id
          WHERE u.nro_documento = '45555555' AND t.tipo = 'invitacion'
            AND t.creado_en > now() - interval '1 hour'`);
        expect(conteo?.total).toBe(2);
      });
    });

    it('decisión #115: token_acceso.empresa_id es siempre la empresa de su usuario (FK compuesta y trigger)', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        await tx.$executeRawUnsafe(usuario(ANDINA, '46666666'));
        await tx.$executeRawUnsafe(usuario(null, '46666667'));
        const token = (documento: string, empresa: string | null, hash: string) => `
          INSERT INTO token_acceso (usuario_id, empresa_id, tipo, token_hash, expira_en)
          SELECT id, ${empresa === null ? 'NULL' : `'${empresa}'`}, 'invitacion', '${hash}',
                 now() + interval '7 days'
          FROM usuario WHERE nro_documento = '${documento}'`;
        await tx.$executeRawUnsafe(token('46666666', ANDINA, 'hash-andina'));
        await tx.$executeRawUnsafe(token('46666667', null, 'hash-sin-empresa'));
        // Otra empresa, empresa nula para un usuario con empresa y empresa para uno sin empresa.
        await esperaRechazo(tx, token('46666666', AREQUIPA, 'hash-x1'), '23503');
        await esperaRechazo(tx, token('46666666', null, 'hash-x2'), '23503');
        await esperaRechazo(tx, token('46666667', ANDINA, 'hash-x3'), '23503');
        await esperaRechazo(
          tx,
          `UPDATE token_acceso SET empresa_id = NULL WHERE token_hash = 'hash-andina'`,
          '23503',
        );
      });
    });

    it('el correo se guarda en minúscula (convenciones, sección 2)', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        await esperaRechazo(
          tx,
          usuario(ANDINA, '43333333', { email: 'Rosa.Quispe@Andina.pe' }),
          '23514',
        );
      });
    });

    it('RN-ORG-04: sede, área y puesto no se repiten en la empresa sin distinguir mayúsculas ni tildes', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        await tx.$executeRawUnsafe(
          `INSERT INTO sede (empresa_id, nombre) VALUES ('${ANDINA}', 'Planta Ñaña')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO sede (empresa_id, nombre) VALUES ('${ANDINA}', 'PLANTA ÑAÑA')`,
          '23505',
        );
        await tx.$executeRawUnsafe(
          `INSERT INTO sede (empresa_id, nombre) VALUES ('${AREQUIPA}', 'Planta Ñaña')`,
        );

        await tx.$executeRawUnsafe(
          `INSERT INTO area (empresa_id, nombre) VALUES ('${ANDINA}', 'Operaciones')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO area (empresa_id, nombre) VALUES ('${ANDINA}', 'OPERACIÓNES')`,
          '23505',
        );

        await tx.$executeRawUnsafe(
          `INSERT INTO puesto (empresa_id, nombre, nivel, alto_riesgo)
           VALUES ('${ANDINA}', 'Técnico electricista', 'operativo', true)`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO puesto (empresa_id, nombre, nivel, alto_riesgo)
           VALUES ('${ANDINA}', 'tecnico ELECTRICISTA', 'operativo', true)`,
          '23505',
        );
      });
    });

    it('los valores predeterminados de la especificación se aplican (RN-EVA-04, RN-CER-02)', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        const [empresa] = await tx.$queryRawUnsafe<
          { nota_minima: string; vigencia: number; alerta: number }[]
        >(
          `SELECT nota_minima::text, vigencia_certificado_meses AS vigencia, alerta_vencimiento_dias AS alerta
           FROM empresa WHERE id = '${ANDINA}'`,
        );
        expect(empresa).toEqual({ nota_minima: '14.0', vigencia: 12, alerta: 30 });
      });
    });
  });
});
