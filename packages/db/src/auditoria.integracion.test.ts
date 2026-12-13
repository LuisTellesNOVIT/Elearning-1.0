import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  depurarRegistroAuditoria,
  esClaveSensible,
  registrarAuditoria,
  VALOR_OMITIDO,
} from './auditoria.js';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  crearClientePrisma,
  ejecutarConAlcance,
  type PrismaClient,
} from './index.js';

// Auditoría de acciones sensibles en PostgreSQL 18 (#53, RN-SEG-12, decisión #102). La CI aplica
// las migraciones antes de este archivo. Cada prueba corre en una transacción que se deshace al
// final: registro_auditoria solo admite borrar registros con más de 2 años, así que una prueba que
// confirmara filas las dejaría en la base.

type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

class Deshacer extends Error {}

const FESEGUROS = '00000000-0000-4000-8000-000000000001';
const ANDINA = '00000000-0000-4000-8000-0000000000a1';
const AREQUIPA = '00000000-0000-4000-8000-0000000000a2';
const ROSA = '00000000-0000-4000-8000-0000000000b1';

describe('Registro de auditoría en PostgreSQL 18 (#53, RN-SEG-12)', () => {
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

  /** Comprueba que la sentencia falla con el código de PostgreSQL esperado, sin abortar la transacción. */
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

  async function datosBase(tx: Tx): Promise<void> {
    await tx.$executeRawUnsafe(`
      INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
      VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20999999991', 'Escuela de Prevención',
              'escuela.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa')`);
    await tx.$executeRawUnsafe(`
      INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
        ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20999999992', 'mineria', 'lead', 'activa'),
        ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20999999993', 'construccion', 'emifast', 'activa')`);
    await tx.$executeRawUnsafe(`
      INSERT INTO usuario (id, empresa_id, tipo_documento, nro_documento, nombres, apellido_paterno,
                           email, debe_cambiar_password, estado, origen)
      VALUES ('${ROSA}', '${ANDINA}', 'dni', '45678912', 'Rosa', 'Quispe', 'rosa.quispe@andina.pe',
              false, 'activo', 'manual')`);
  }

  it('registra actor, empresa, acción, entidad, antes, después e IP', async () => {
    await enTransaccion(async (tx) => {
      await datosBase(tx);
      await registrarAuditoria(tx, {
        accion: 'usuario.cambiar_rol',
        entidad: 'usuario',
        entidad_id: ROSA,
        usuario_id: ROSA,
        empresa_id: ANDINA,
        antes: { roles: ['trabajador'] },
        despues: { roles: ['trabajador', 'supervisor'] },
        ip: '::ffff:190.12.34.56',
      });
      const filas = await tx.$queryRaw<
        {
          accion: string;
          entidad: string;
          entidad_id: string;
          usuario_id: string;
          empresa_id: string;
          antes: unknown;
          despues: unknown;
          ip: string;
          con_fecha: boolean;
        }[]
      >`SELECT accion, entidad, entidad_id::text, usuario_id::text, empresa_id::text, antes, despues,
               host(ip) AS ip, creado_en IS NOT NULL AS con_fecha
        FROM registro_auditoria`;
      expect(filas).toEqual([
        {
          accion: 'usuario.cambiar_rol',
          entidad: 'usuario',
          entidad_id: ROSA,
          usuario_id: ROSA,
          empresa_id: ANDINA,
          antes: { roles: ['trabajador'] },
          despues: { roles: ['trabajador', 'supervisor'] },
          ip: '190.12.34.56',
          con_fecha: true,
        },
      ]);
    });
  });

  it('acepta acciones sin actor ni empresa y guarda IPv6 (p. ej. un login fallido)', async () => {
    await enTransaccion(async (tx) => {
      await registrarAuditoria(tx, {
        accion: 'login',
        entidad: 'usuario',
        despues: { resultado: 'fallido' },
        ip: '2001:db8::7',
      });
      const [fila] = await tx.$queryRaw<
        { usuario_id: string | null; ip: string; antes: unknown }[]
      >`
        SELECT usuario_id::text, host(ip) AS ip, antes FROM registro_auditoria`;
      expect(fila).toEqual({ usuario_id: null, ip: '2001:db8::7', antes: null });
    });
  });

  it('solo permite insertar: rechaza UPDATE, TRUNCATE y DELETE de registros con menos de 2 años', async () => {
    await enTransaccion(async (tx) => {
      await datosBase(tx);
      await registrarAuditoria(tx, {
        accion: 'calificacion.exportar',
        entidad: 'curso',
        usuario_id: ROSA,
        empresa_id: ANDINA,
      });
      const soloInsercion = /42501|solo inserción/;
      await esperaRechazo(
        tx,
        `UPDATE registro_auditoria SET accion = 'otra.accion'`,
        soloInsercion,
      );
      await esperaRechazo(tx, `UPDATE registro_auditoria SET antes = NULL`, soloInsercion);
      await esperaRechazo(tx, `DELETE FROM registro_auditoria`, soloInsercion);
      await esperaRechazo(tx, `TRUNCATE registro_auditoria`, soloInsercion);
      await esperaRechazo(tx, `DELETE FROM usuario WHERE id = '${ROSA}'`, /23503|foreign key/i);
      await esperaRechazo(tx, `DELETE FROM empresa WHERE id = '${ANDINA}'`, /23503|foreign key/i);
      const [cuenta] = await tx.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM registro_auditoria WHERE accion = 'calificacion.exportar'`;
      expect(cuenta?.total).toBe(1);
    });
  });

  it('el cliente de Prisma tampoco puede modificar ni borrar registros', async () => {
    await enTransaccion(async (tx) => {
      await registrarAuditoria(tx, { accion: 'banco.importar', entidad: 'banco_preguntas' });
      await tx.$executeRawUnsafe('SAVEPOINT intento');
      await expect(
        tx.registroAuditoria.updateMany({ data: { accion: 'banco.exportar' } }),
      ).rejects.toThrow(/solo inserción/);
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT intento');
      await expect(tx.registroAuditoria.deleteMany({})).rejects.toThrow(/solo inserción/);
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT intento');
    });
  });

  it('no guarda contraseñas, códigos ni secretos: los omite antes de insertar', async () => {
    await enTransaccion(async (tx) => {
      await datosBase(tx);
      await registrarAuditoria(tx, {
        accion: 'integracion.rotar_secreto',
        entidad: 'integracion',
        empresa_id: ANDINA,
        antes: { config: { remitente: 'escuela@feseguros.pe' }, secretos_cifrados: 'abc' },
        despues: {
          config: { remitente: 'escuela@feseguros.pe', api_key: 're_123' },
          usuario: {
            password_hash: '$argon2id$v=19$x',
            pin_hash: null,
            debe_cambiar_password: true,
          },
          codigos_recuperacion: ['11111111', '22222222'],
        },
      });
      const [fila] = await tx.$queryRaw<{ antes: unknown; despues: unknown }[]>`
        SELECT antes, despues FROM registro_auditoria`;
      expect(fila).toEqual({
        antes: { config: { remitente: 'escuela@feseguros.pe' }, secretos_cifrados: VALOR_OMITIDO },
        despues: {
          config: { remitente: 'escuela@feseguros.pe', api_key: VALOR_OMITIDO },
          usuario: { password_hash: VALOR_OMITIDO, pin_hash: null, debe_cambiar_password: true },
          codigos_recuperacion: VALOR_OMITIDO,
        },
      });
    });
  });

  it('la base rechaza un secreto que llegue sin omitir, en cualquier nivel (segunda barrera)', async () => {
    await enTransaccion(async (tx) => {
      const insertar = (columna: 'antes' | 'despues', documento: string) =>
        `INSERT INTO registro_auditoria (accion, entidad, ${columna})
         VALUES ('login', 'usuario', '${documento}'::jsonb)`;
      const sinSecretos = /23514|no guarda contraseñas/;
      await esperaRechazo(tx, insertar('antes', '{"password": "Lima2026"}'), sinSecretos);
      await esperaRechazo(tx, insertar('despues', '{"usuario": {"pin": 1234}}'), sinSecretos);
      await esperaRechazo(
        tx,
        insertar('despues', '[{"datos": {"totpSecreto": "JBSW"}}]'),
        sinSecretos,
      );
      await esperaRechazo(tx, insertar('antes', '{"codigo_hash": {"v": "x"}}'), sinSecretos);
      // Omitidos, nulos, booleanos y campos públicos como curso.codigo o rol.clave sí se guardan.
      await tx.$executeRawUnsafe(
        insertar(
          'despues',
          '{"password_hash": "[omitido]", "pin_hash": null, "debe_cambiar_password": true, "codigo": "SST", "clave": "supervisor"}',
        ),
      );
    });
  });

  it('la regla de campos sensibles de la base es la misma que la de TypeScript', async () => {
    const claves = [
      'password',
      'password_hash',
      'passwordHash',
      'debe_cambiar_password',
      'contrasena_nueva',
      'pin',
      'pin_hash',
      'totp_secreto',
      'secretos_cifrados',
      'client_secret',
      'codigos_recuperacion',
      'codigo_verificacion',
      'codigo_hash',
      'refresh_hash',
      'token',
      'token_hash',
      'refreshToken',
      'otp_hash',
      'x-api-key',
      'apiKey',
      'Authorization',
      'cookie',
      'codigo',
      'clave',
      'hash_contenido',
      'hash_verificacion',
      'huella',
      'nro_documento',
      'email',
      'opinion',
      'spinner',
      'tokens_usados',
    ];
    const filas = await cliente.$queryRaw<{ clave: string; sensible: boolean }[]>`
      SELECT clave, auditoria_clave_sensible(clave) AS sensible FROM unnest(${claves}::text[]) AS clave`;
    expect(Object.fromEntries(filas.map((f) => [f.clave, f.sensible]))).toEqual(
      Object.fromEntries(claves.map((c) => [c, esClaveSensible(c)])),
    );
  });

  describe('RN-SEG-12 · conservación de 2 años (#102)', () => {
    /**
     * Inserta registros con la fecha indicada. creado_en lo fija la base al insertar; para simular
     * registros antiguos se apaga ese trigger solo dentro de la transacción que se deshace.
     */
    async function insertarConFecha(tx: Tx, accion: string, haceSql: string): Promise<void> {
      await tx.$executeRawUnsafe(
        'ALTER TABLE registro_auditoria DISABLE TRIGGER registro_auditoria_fecha_servidor',
      );
      await tx.$executeRawUnsafe(`
        INSERT INTO registro_auditoria (accion, entidad, creado_en)
        VALUES ('${accion}', 'usuario', now() - interval '${haceSql}')`);
      await tx.$executeRawUnsafe(
        'ALTER TABLE registro_auditoria ENABLE TRIGGER registro_auditoria_fecha_servidor',
      );
    }

    const acciones = async (tx: Tx) =>
      (
        await tx.$queryRaw<{ accion: string }[]>`
          SELECT accion FROM registro_auditoria ORDER BY accion`
      ).map((f) => f.accion);

    it('la base fija creado_en al insertar: un registro no puede nacer antiguo', async () => {
      await enTransaccion(async (tx) => {
        await tx.$executeRawUnsafe(`
          INSERT INTO registro_auditoria (accion, entidad, creado_en)
          VALUES ('login', 'usuario', now() - interval '3 years')`);
        const [fila] = await tx.$queryRaw<{ reciente: boolean }[]>`
          SELECT creado_en = now() AS reciente FROM registro_auditoria`;
        expect(fila?.reciente).toBe(true);
        await esperaRechazo(tx, `DELETE FROM registro_auditoria`, /42501|solo inserción/);
      });
    });

    it('solo se puede borrar un registro con más de 2 años', async () => {
      await enTransaccion(async (tx) => {
        await insertarConFecha(tx, 'login.antiguo', '2 years 1 day');
        await insertarConFecha(tx, 'login.reciente', '2 years - 1 day');
        await esperaRechazo(
          tx,
          `DELETE FROM registro_auditoria WHERE accion = 'login.reciente'`,
          /42501|solo inserción/,
        );
        await tx.$executeRawUnsafe(`DELETE FROM registro_auditoria WHERE accion = 'login.antiguo'`);
        expect(await acciones(tx)).toEqual(['login.reciente']);
      });
    });

    it('el job de depuración borra los registros con más de 2 años y lo deja auditado', async () => {
      await enTransaccion(async (tx) => {
        await insertarConFecha(tx, 'banco.importar', '5 years');
        await insertarConFecha(tx, 'login', '2 years 1 hour');
        await insertarConFecha(tx, 'calificacion.exportar', '2 years - 1 hour');
        await registrarAuditoria(tx, { accion: 'usuario.cambiar_rol', entidad: 'usuario' });

        // El job corre con el rol de la app y el contexto de sistema (#52).
        await aplicarAlcance(tx, CONTEXTO_SISTEMA);
        expect(await depurarRegistroAuditoria(tx)).toBe(2);

        expect(await acciones(tx)).toEqual([
          'auditoria.depurar',
          'calificacion.exportar',
          'usuario.cambiar_rol',
        ]);
        const [registro] = await tx.$queryRaw<{ entidad: string; despues: unknown }[]>`
          SELECT entidad, despues FROM registro_auditoria WHERE accion = 'auditoria.depurar'`;
        expect(registro).toEqual({
          entidad: 'registro_auditoria',
          despues: { eliminados: 2, plazo_anos: 2 },
        });
      });
    });

    it('si no hay registros con más de 2 años no borra nada ni deja registro', async () => {
      await enTransaccion(async (tx) => {
        await insertarConFecha(tx, 'login', '1 year 11 months');
        await aplicarAlcance(tx, CONTEXTO_SISTEMA);
        expect(await depurarRegistroAuditoria(tx)).toBe(0);
        expect(await acciones(tx)).toEqual(['login']);
      });
    });

    it('con el rol de la app solo se depura desde el contexto de sistema, nunca con DELETE', async () => {
      await enTransaccion(async (tx) => {
        await datosBase(tx);
        await insertarConFecha(tx, 'login', '3 years');
        await aplicarAlcance(tx, { nivel: 'empresa', empresaId: ANDINA, usuarioId: ROSA });
        await esperaRechazo(tx, 'SELECT depurar_registro_auditoria()', /42501|contexto de sistema/);
        await aplicarAlcance(tx, CONTEXTO_SISTEMA);
        // novit_app no tiene DELETE: ni siquiera lo vencido se borra fuera de la función.
        await esperaRechazo(tx, 'DELETE FROM registro_auditoria', /42501|permission denied/i);
        expect(await depurarRegistroAuditoria(tx)).toBe(1);
      });
    });
  });

  describe('RN-SEG-12 · auditoría con la RLS de #52', () => {
    it('se registra dentro de ejecutarConAlcance solo para la empresa del alcance', async () => {
      // datosBase va en el mismo bloque: la fila de prueba no se confirma porque se lanza Deshacer.
      await expect(
        cliente.$transaction(async (tx) => {
          await datosBase(tx);
          await aplicarAlcance(tx, { nivel: 'empresa', empresaId: ANDINA, usuarioId: ROSA });
          await registrarAuditoria(tx, {
            accion: 'usuario.cambiar_rol',
            entidad: 'usuario',
            usuario_id: ROSA,
            empresa_id: ANDINA,
          });
          await tx.$executeRawUnsafe('SAVEPOINT intento');
          await expect(
            registrarAuditoria(tx, {
              accion: 'usuario.cambiar_rol',
              entidad: 'usuario',
              usuario_id: ROSA,
              empresa_id: AREQUIPA,
            }),
          ).rejects.toThrow(/row-level security|42501/i);
          await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT intento');
          const [fila] = await tx.$queryRaw<{ total: number }[]>`
            SELECT count(*)::int AS total FROM registro_auditoria`;
          expect(fila?.total).toBe(1);
          throw new Deshacer();
        }),
      ).rejects.toBeInstanceOf(Deshacer);
    });

    it('ejecutarConAlcance con el contexto de sistema registra acciones de plataforma', async () => {
      await expect(
        ejecutarConAlcance(cliente, CONTEXTO_SISTEMA, async (tx) => {
          await registrarAuditoria(tx, { accion: 'login', entidad: 'usuario', ip: '190.12.34.56' });
          const [fila] = await tx.$queryRaw<{ rol: string; total: number }[]>`
            SELECT current_user::text AS rol, count(*)::int AS total FROM registro_auditoria`;
          expect(fila).toEqual({ rol: 'novit_app', total: 1 });
          throw new Deshacer();
        }),
      ).rejects.toBeInstanceOf(Deshacer);
    });
  });
});
