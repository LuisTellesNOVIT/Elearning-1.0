import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  type ContextoRls,
  crearClientePrisma,
  type PrismaClient,
  ROL_API,
  ROL_APP,
  type TransaccionPrisma as Tx,
} from './index.js';
import { TABLAS_ETAPA_2 } from './pruebas/especificacion.js';

// Row Level Security de las tablas de la etapa 2 (#192, #52): RN-SEG-08 y CP-SEG-09 (otra empresa no
// lee ni escribe), notificaciones solo de su dueño, plantillas de NOVIT, avisos internos solo para el
// superadmin, la verificación pública de certificados sin sesión (RN-CER-01) y #142 (novit_api las
// usa por herencia de novit_app). Los datos se crean como dueño y se consultan con novit_app; todo se
// deshace al terminar.

class Deshacer extends Error {}

const PREFIJO = '00000000-0000-4000-8000-000000193';
const id = (n: number): string => `${PREFIJO}${n.toString().padStart(3, '0')}`;

const FESEGUROS = id(1);
const SUR = id(2);
const SUPERADMIN = id(5);
const ADMIN_FESEGUROS = id(3);
const ANDINA = id(10);
const ROSA = id(11); // trabajadora de Andina
const CARLOS = id(12); // admin de Andina
const AREQUIPA = id(20);
const JOSE = id(21); // trabajador de Arequipa
const MINERA_SUR = id(30);
const LUCIA = id(31); // trabajadora de Minera del Sur
const CATEGORIA = id(40);
const CURSO = id(41);
const PLANTILLA = id(42);

const CODIGO_ROSA = 'FS-RQC-2026-7KQ2M9XA';

/** Bloque de datos de un trabajador y su empresa: ids base, base+1, … */
const bloque = (base: number) => ({
  matricula: id(base),
  certificado: id(base + 1),
  matricula_recert: id(base + 2),
  recertificacion: id(base + 3),
  exportacion: id(base + 4),
  notificacion: id(base + 5),
  envio: id(base + 6),
  reporte: id(base + 7),
  ejecucion: id(base + 8),
});
const DE_ROSA = bloque(100);
const DE_JOSE = bloque(200);
const DE_LUCIA = bloque(300);

const ctxCarlos: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: CARLOS };
const ctxRosa: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: ROSA };
const ctxJose: ContextoRls = { nivel: 'empresa', empresaId: AREQUIPA, usuarioId: JOSE };
const ctxFeSeguros: ContextoRls = {
  nivel: 'aseguradora',
  aseguradoraId: FESEGUROS,
  usuarioId: ADMIN_FESEGUROS,
};
const ctxSuperadmin: ContextoRls = { ...CONTEXTO_SISTEMA, usuarioId: SUPERADMIN };

const RLS = /42501|row-level security/i;

async function cursada(
  tx: Tx,
  b: ReturnType<typeof bloque>,
  empresa: string,
  usuario: string,
  codigo: string,
  autorExportacion: string,
): Promise<void> {
  await tx.$executeRawUnsafe(`
    INSERT INTO matricula (id, empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso, creado_en)
    VALUES ('${b.matricula}', '${empresa}', '${usuario}', '${CURSO}', 'admin', 'aprobado', 14.0, 1, now() - interval '1 year'),
           ('${b.matricula_recert}', '${empresa}', '${usuario}', '${CURSO}', 'recertificacion', 'no_iniciado', 14.0, 1, now())`);
  await tx.$executeRawUnsafe(`
    INSERT INTO certificado (id, empresa_id, matricula_id, usuario_id, curso_id, codigo, nota, emitido_en,
                             vence_en, estado, pdf_key, hash_verificacion)
    VALUES ('${b.certificado}', '${empresa}', '${b.matricula}', '${usuario}', '${CURSO}', '${codigo}', 17.0,
            '2025-12-20', '2026-12-20', 'por_vencer', 'certificados/${codigo}.pdf', repeat('c', 64))`);
  await tx.$executeRawUnsafe(`
    INSERT INTO recertificacion (id, certificado_anterior_id, matricula_nueva_id, generada_en)
    VALUES ('${b.recertificacion}', '${b.certificado}', '${b.matricula_recert}', now())`);
  await tx.$executeRawUnsafe(`
    INSERT INTO exportacion (id, empresa_id, usuario_id, tipo, estado, expira_en)
    VALUES ('${b.exportacion}', '${empresa}', '${autorExportacion}', 'calificaciones_xlsx', 'lista', now() + interval '24 hours')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO notificacion (id, usuario_id, tipo, titulo, enlace)
    VALUES ('${b.notificacion}', '${usuario}', 'certificado_por_vencer', 'Tu certificado vence pronto', '/certificados')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO envio_mensaje (id, empresa_id, usuario_id, plantilla_id, canal, destino, estado)
    VALUES ('${b.envio}', '${empresa}', '${usuario}', '${PLANTILLA}', 'correo', 'persona@prueba.pe', 'enviado')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO reporte_programado (id, empresa_id, tipo, frecuencia, formato, destinatarios, canal, proxima_ejecucion)
    VALUES ('${b.reporte}', '${empresa}', 'avance', 'semanal', 'pdf', ARRAY['gerencia@prueba.pe'], 'correo', now())`);
  await tx.$executeRawUnsafe(`
    INSERT INTO ejecucion_reporte (id, reporte_id, estado) VALUES ('${b.ejecucion}', '${b.reporte}', 'lista')`);
}

async function datos(tx: Tx): Promise<void> {
  await tx.$executeRawUnsafe(`
    INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
    VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20193193191', 'Escuela de Prevención',
            'escuela.rls193.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa'),
           ('${SUR}', 'Seguros del Sur S.A.', '20193193192', 'Prevención Sur',
            'sur.rls193.prueba.pe', 'https://prueba.pe/sur.png', '#1F6F8B', 'activa')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
      ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20193193193', 'mineria', 'lead', 'activa'),
      ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20193193194', 'construccion', 'emifast', 'activa'),
      ('${MINERA_SUR}', '${SUR}', 'Minera del Sur S.A.', '20193193195', 'mineria', 'manual', 'activa')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO usuario (id, empresa_id, aseguradora_id, tipo_documento, nro_documento, nombres,
                         apellido_paterno, apellido_materno, debe_cambiar_password, estado, origen)
    VALUES
      ('${ROSA}', '${ANDINA}', NULL, 'dni', '48193001', 'Rosa', 'Quispe', 'Huamán', false, 'activo', 'emifast'),
      ('${CARLOS}', '${ANDINA}', NULL, 'dni', '48193002', 'Carlos', 'Huamán', NULL, false, 'activo', 'manual'),
      ('${JOSE}', '${AREQUIPA}', NULL, 'dni', '48193003', 'José', 'Mamani', NULL, false, 'activo', 'emifast'),
      ('${LUCIA}', '${MINERA_SUR}', NULL, 'dni', '48193004', 'Lucía', 'Condori', NULL, false, 'activo', 'manual'),
      ('${ADMIN_FESEGUROS}', NULL, '${FESEGUROS}', 'dni', '48193005', 'Ana', 'Torres', NULL, false, 'activo', 'manual'),
      ('${SUPERADMIN}', NULL, NULL, 'dni', '48193006', 'Jorge', 'Salas', NULL, false, 'activo', 'manual')`);
  await tx.$executeRawUnsafe(
    `INSERT INTO categoria (id, nombre, orden) VALUES ('${CATEGORIA}', 'Prueba T-23 RLS', 93)`,
  );
  await tx.$executeRawUnsafe(`
    INSERT INTO curso (id, empresa_id, categoria_id, codigo, titulo, descripcion, portada_url,
                       duracion_min, nivel, obligatorio, alto_riesgo, estado)
    VALUES ('${CURSO}', NULL, '${CATEGORIA}', 'RQC', 'Curso de prueba RLS etapa 2', 'D', '/p.jpg', 30,
            'basico', true, false, 'publicado')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO plantilla_mensaje (id, clave, canal, asunto, cuerpo, activa)
    VALUES ('${PLANTILLA}', 'prueba_rls_t23', 'correo', 'Asunto', 'Hola, {{nombre}}', true)`);
  await cursada(tx, DE_ROSA, ANDINA, ROSA, CODIGO_ROSA, CARLOS);
  await cursada(tx, DE_JOSE, AREQUIPA, JOSE, 'FS-RQC-2026-8M3N4P5Q', JOSE);
  await cursada(tx, DE_LUCIA, MINERA_SUR, LUCIA, 'FS-RQC-2026-9ABCDEFG', LUCIA);
  // Notificación de Carlos y aviso interno (sin empresa) a un administrador.
  await tx.$executeRawUnsafe(`
    INSERT INTO notificacion (id, usuario_id, tipo, titulo)
    VALUES ('${id(400)}', '${CARLOS}', 'certificados_por_vencer_resumen', '1 certificado por vencer')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO envio_mensaje (id, empresa_id, usuario_id, plantilla_id, canal, destino, estado)
    VALUES ('${id(401)}', NULL, NULL, '${PLANTILLA}', 'correo', 'soporte@novitlearning.pe', 'enviado')`);
}

describe('Row Level Security de la etapa 2 (#192)', () => {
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
          await datos(tx);
          await prueba(tx);
          throw new Deshacer();
        },
        { timeout: 30_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }

  async function como<T>(tx: Tx, contexto: ContextoRls, consulta: () => Promise<T>): Promise<T> {
    await aplicarAlcance(tx, contexto);
    try {
      return await consulta();
    } finally {
      await tx.$executeRawUnsafe('RESET ROLE');
    }
  }

  async function conteos(tx: Tx): Promise<Record<string, number>> {
    const resultado: Record<string, number> = {};
    for (const tabla of TABLAS_ETAPA_2) {
      const [fila] = await tx.$queryRawUnsafe<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM ${tabla} WHERE id::text LIKE '${PREFIJO}%'`,
      );
      resultado[tabla] = fila?.total ?? -1;
    }
    return resultado;
  }

  const ids = async (tx: Tx, sql: string): Promise<string[]> =>
    (await tx.$queryRawUnsafe<{ id: string }[]>(sql)).map((f) => f.id).sort();

  const propios = (tabla: string) =>
    `SELECT id::text FROM ${tabla} WHERE id::text LIKE '${PREFIJO}%'`;

  async function esperaRechazo(tx: Tx, sql: string, patron: RegExp = RLS): Promise<void> {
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

  async function noAfecta(tx: Tx, sql: string): Promise<void> {
    expect(await tx.$executeRawUnsafe(sql), sql).toBe(0);
  }

  it('RN-SEG-08: RLS activa en cada tabla de la etapa 2, con permisos para novit_app y novit_api (#142)', async () => {
    const tablas = await cliente.$queryRaw<{ tabla: string; rls: boolean; politicas: number }[]>`
      SELECT c.relname::text AS tabla, c.relrowsecurity AS rls,
             (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND c.relname = ANY(${[...TABLAS_ETAPA_2]}::text[])`;
    expect(tablas.map((t) => t.tabla).sort()).toEqual([...TABLAS_ETAPA_2].sort());
    expect(tablas.filter((t) => !t.rls || t.politicas === 0)).toEqual([]);

    for (const rol of [ROL_APP, ROL_API]) {
      const sinPermiso = await cliente.$queryRaw<{ tabla: string }[]>`
        SELECT t AS tabla FROM unnest(${[...TABLAS_ETAPA_2]}::text[]) AS t
        WHERE NOT (has_table_privilege(${rol}, t, 'SELECT') AND has_table_privilege(${rol}, t, 'INSERT')
                   AND has_table_privilege(${rol}, t, 'UPDATE') AND has_table_privilege(${rol}, t, 'DELETE'))`;
      expect(sinPermiso, rol).toEqual([]);
      const [funcion] = await cliente.$queryRaw<{ ejecuta: boolean }[]>`
        SELECT has_function_privilege(${rol}, 'public.verificar_certificado(text)', 'EXECUTE') AS ejecuta`;
      expect(funcion?.ejecuta, rol).toBe(true);
    }
    // Solo el rol de la app (y quien lo hereda) ejecuta la verificación, no cualquier rol.
    const [definicion] = await cliente.$queryRaw<{ definer: boolean; publico: boolean }[]>`
      SELECT p.prosecdef AS definer,
             has_function_privilege('public', p.oid, 'EXECUTE') AS publico
      FROM pg_proc p WHERE p.proname = 'verificar_certificado'`;
    expect(definicion).toEqual({ definer: true, publico: false });
  });

  it('RN-SEG-08: sin contexto el rol de la app no ve ni escribe nada de la etapa 2 (falla cerrado)', async () => {
    await enTransaccion(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      expect(await conteos(tx)).toEqual(Object.fromEntries(TABLAS_ETAPA_2.map((t) => [t, 0])));
      // Tampoco las plantillas de este archivo ni las de la semilla.
      const [plantillas] = await tx.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM plantilla_mensaje`,
      );
      expect(plantillas?.n).toBe(0);
      await esperaRechazo(
        tx,
        `INSERT INTO notificacion (usuario_id, tipo, titulo) VALUES ('${ROSA}', 'x', 'Sin contexto')`,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO plantilla_mensaje (clave, canal, cuerpo, activa) VALUES ('prueba_t23_sin', 'whatsapp', 'x', false)`,
      );
      await tx.$executeRawUnsafe('RESET ROLE');
    });
  });

  it('CP-SEG-09: Empresa Andina ve lo suyo y nunca lo de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxCarlos, async () => {
        expect(await conteos(tx)).toEqual({
          certificado: 1,
          recertificacion: 1,
          exportacion: 1,
          plantilla_mensaje: 1,
          // Carlos solo ve su propia notificación, no la de Rosa.
          notificacion: 1,
          // El aviso interno (sin empresa) no.
          envio_mensaje: 1,
          reporte_programado: 1,
          ejecucion_reporte: 1,
        });
        expect(await ids(tx, propios('certificado'))).toEqual([DE_ROSA.certificado]);
        expect(await ids(tx, propios('notificacion'))).toEqual([id(400)]);
        // Ni buscándolo por su código aparece el certificado de Arequipa.
        expect(
          await ids(tx, `SELECT id::text FROM certificado WHERE codigo = 'FS-RQC-2026-8M3N4P5Q'`),
        ).toEqual([]);
      });
    });
  });

  it('El trabajador ve solo sus notificaciones; sus certificados, solo de su empresa (lo propio lo filtra la API)', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxRosa, async () => {
        expect(await ids(tx, propios('notificacion'))).toEqual([DE_ROSA.notificacion]);
        // Marcar como leída la notificación de Carlos no afecta nada; la suya sí.
        await noAfecta(tx, `UPDATE notificacion SET leida_en = now() WHERE id = '${id(400)}'`);
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE notificacion SET leida_en = now() WHERE id = '${DE_ROSA.notificacion}'`,
          ),
        ).toBe(1);
        // Crear una notificación para otra persona se rechaza.
        await esperaRechazo(
          tx,
          `INSERT INTO notificacion (usuario_id, tipo, titulo) VALUES ('${CARLOS}', 'x', 'Ajena')`,
        );
        // La base aísla los certificados por empresa (decisión #58: «lo propio» del trabajador lo
        // filtra el guard de alcance de la API, HU-T08): nunca ve los de otra empresa.
        expect(await ids(tx, propios('certificado'))).toEqual([DE_ROSA.certificado]);
      });
      await como(tx, ctxJose, async () => {
        expect(await ids(tx, propios('notificacion'))).toEqual([DE_JOSE.notificacion]);
        expect(await ids(tx, propios('certificado'))).toEqual([DE_JOSE.certificado]);
      });
    });
  });

  it('CP-SEG-09: Empresa Andina no crea, modifica ni borra datos de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxCarlos, async () => {
        // Certificado para la matrícula de José (Arequipa), aun declarando la empresa de Andina.
        await esperaRechazo(
          tx,
          `INSERT INTO certificado (empresa_id, matricula_id, usuario_id, curso_id, codigo, nota, emitido_en, vence_en, estado, pdf_key, hash_verificacion)
           VALUES ('${AREQUIPA}', '${DE_JOSE.matricula_recert}', '${JOSE}', '${CURSO}', 'FS-RQC-2026-ZZZZZZZZ', 15, '2026-12-01', '2027-12-01', 'vigente', 'x.pdf', repeat('d', 64))`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO recertificacion (certificado_anterior_id, matricula_nueva_id, generada_en)
           VALUES ('${DE_JOSE.certificado}', '${DE_ROSA.matricula_recert}', now())`,
          /42501|row-level security|23514|RN-CER-05/i,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO exportacion (empresa_id, usuario_id, tipo, estado, expira_en)
           VALUES ('${AREQUIPA}', '${CARLOS}', 'calificaciones_csv', 'pendiente', now())`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO reporte_programado (empresa_id, tipo, frecuencia, formato, destinatarios, canal, proxima_ejecucion)
           VALUES ('${AREQUIPA}', 'avance', 'mensual', 'excel', ARRAY['x@prueba.pe'], 'correo', now())`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO ejecucion_reporte (reporte_id, estado) VALUES ('${DE_JOSE.reporte}', 'pendiente')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO envio_mensaje (empresa_id, usuario_id, plantilla_id, canal, destino, estado)
           VALUES ('${AREQUIPA}', '${JOSE}', '${PLANTILLA}', 'correo', 'jose@prueba.pe', 'en_cola')`,
        );
        // Un aviso interno (sin empresa) solo lo escribe el sistema.
        await esperaRechazo(
          tx,
          `INSERT INTO envio_mensaje (empresa_id, plantilla_id, canal, destino, estado)
           VALUES (NULL, '${PLANTILLA}', 'correo', 'soporte@novitlearning.pe', 'en_cola')`,
        );
        // Las plantillas son de NOVIT.
        await noAfecta(tx, `UPDATE plantilla_mensaje SET cuerpo = 'x' WHERE id = '${PLANTILLA}'`);
        for (const sql of [
          `UPDATE certificado SET estado = 'revocado' WHERE id = '${DE_JOSE.certificado}'`,
          `UPDATE recertificacion SET generada_en = now() WHERE id = '${DE_JOSE.recertificacion}'`,
          `DELETE FROM exportacion WHERE id = '${DE_JOSE.exportacion}'`,
          `UPDATE envio_mensaje SET estado = 'cancelado' WHERE id = '${DE_JOSE.envio}'`,
          `UPDATE envio_mensaje SET estado = 'cancelado' WHERE id = '${id(401)}'`,
          `DELETE FROM reporte_programado WHERE id = '${DE_JOSE.reporte}'`,
          `UPDATE ejecucion_reporte SET estado = 'fallida' WHERE id = '${DE_JOSE.ejecucion}'`,
          `DELETE FROM notificacion WHERE id = '${DE_JOSE.notificacion}'`,
        ]) {
          await noAfecta(tx, sql);
        }
        // Lo propio sí.
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE reporte_programado SET frecuencia = 'mensual' WHERE id = '${DE_ROSA.reporte}'`,
          ),
        ).toBe(1);
      });
      const [ajeno] = await tx.$queryRawUnsafe<{ estado: string }[]>(
        `SELECT estado::text FROM certificado WHERE id = '${DE_JOSE.certificado}'`,
      );
      expect(ajeno?.estado).toBe('por_vencer');
    });
  });

  it('RN-ORG-02: la aseguradora ve los de sus empresas; el superadmin y los jobs, todo', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxFeSeguros, async () => {
        expect(await ids(tx, propios('certificado'))).toEqual(
          [DE_ROSA.certificado, DE_JOSE.certificado].sort(),
        );
        expect(await ids(tx, propios('ejecucion_reporte'))).toEqual(
          [DE_ROSA.ejecucion, DE_JOSE.ejecucion].sort(),
        );
        // No ve avisos internos ni notificaciones de otras personas.
        expect(await ids(tx, propios('notificacion'))).toEqual([]);
        expect(await ids(tx, propios('envio_mensaje'))).toEqual(
          [DE_ROSA.envio, DE_JOSE.envio].sort(),
        );
      });
      await como(tx, ctxSuperadmin, async () => {
        expect(await conteos(tx)).toEqual({
          certificado: 3,
          recertificacion: 3,
          exportacion: 3,
          plantilla_mensaje: 1,
          notificacion: 4,
          envio_mensaje: 4,
          reporte_programado: 3,
          ejecucion_reporte: 3,
        });
        // Job diario (contexto del sistema): cambia estados en cualquier empresa y escribe plantillas.
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE certificado SET estado = 'vencido' WHERE id IN ('${DE_JOSE.certificado}', '${DE_LUCIA.certificado}')`,
          ),
        ).toBe(2);
        await tx.$executeRawUnsafe(`
          INSERT INTO plantilla_mensaje (clave, canal, cuerpo, activa)
          VALUES ('prueba_t23_superadmin', 'whatsapp', 'Hola', false)`);
      });
    });
  });

  it('RN-CER-01: la verificación pública devuelve solo los campos públicos de un código, sin sesión', async () => {
    await enTransaccion(async (tx) => {
      for (const rol of [ROL_APP, ROL_API]) {
        // Sin contexto: la tabla no devuelve nada…
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${rol}`);
        const [directo] = await tx.$queryRawUnsafe<{ n: number }[]>(
          `SELECT count(*)::int AS n FROM certificado WHERE codigo = '${CODIGO_ROSA}'`,
        );
        expect(directo?.n, rol).toBe(0);
        // …pero la función devuelve el certificado de ese código y solo sus campos públicos.
        const filas = await tx.$queryRawUnsafe<Record<string, unknown>[]>(
          `SELECT * FROM verificar_certificado($1)`,
          ` ${CODIGO_ROSA.toLowerCase()} `,
        );
        expect(filas, rol).toHaveLength(1);
        // T-172 (#625): la marca es pública (elige el logo de la página) y al azar en esta prueba.
        const { marca, ...fila } = filas[0] ?? {};
        expect(marca, rol).toMatch(/^[a-z][a-z0-9-]+$/);
        expect(Object.keys(fila).sort()).toEqual(
          ['codigo', 'curso', 'emitido_en', 'estado', 'trabajador', 'vence_en'].sort(),
        );
        expect(fila).toMatchObject({
          codigo: CODIGO_ROSA,
          estado: 'por_vencer',
          trabajador: 'Rosa Quispe Huamán',
          curso: 'Curso de prueba RLS etapa 2',
        });
        // Sin documento, empresa, nota ni ids.
        expect(JSON.stringify(fila)).not.toMatch(/48193001|Andina|17|00000000-/);
        // Nada para un código inexistente, parcial o con comodines.
        for (const codigo of ['FS-RQC-2026-AAAAAAAA', 'FS-RQC-2026', '%', 'FS-RQC-2026-7KQ2M9X%']) {
          expect(
            await tx.$queryRawUnsafe(`SELECT * FROM verificar_certificado($1)`, codigo),
            codigo,
          ).toEqual([]);
        }
        await tx.$executeRawUnsafe('RESET ROLE');
      }
    });
  });
});
