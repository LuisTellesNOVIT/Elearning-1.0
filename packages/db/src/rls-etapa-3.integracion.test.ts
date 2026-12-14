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
import { TABLAS_ETAPA_3 } from './pruebas/especificacion.js';
import {
  ACTIVACION_PEDRO,
  ADMIN_FESEGUROS,
  ANDINA,
  AREQUIPA,
  CARLOS,
  CURSO_ALT,
  CURSO_SST,
  DE_ANDINA,
  DE_AREQUIPA,
  DE_MINERA,
  EMIFAST_FESEGUROS,
  EMIFAST_SUR,
  ENVIO_PEDRO,
  FESEGUROS,
  JOSE,
  JUAN,
  LIMA,
  MINERA_SUR,
  PLANTILLA,
  PREFIJO,
  ROSA,
  SEDE_AREQUIPA,
  SOLICITUD_SUR,
  SUPERADMIN,
  SUR_ANDINA,
  TOKEN_JUAN,
  datosEtapa3,
} from './pruebas/datos-etapa-3.js';

// Row Level Security de las tablas de la etapa 3 (T-25, #223, #52): RN-SEG-08 y CP-SEG-09 (otra empresa
// no lee ni escribe), las sedes del supervisor en Activación (decisión #58, CP-SEG-10), «lo propio» del
// trabajador en sus envíos de encuesta, el contexto de la API de Emifast acotado a su aseguradora
// (decisión #133), verificacion_correo solo en el camino público (P-124, #224), los caminos públicos
// sin sesión (RN-ACT-02, RN-ACT-03, RN-ACT-04, RN-ENC-06) y #142 (novit_api las usa por herencia). Los
// datos se crean como dueño y se consultan con novit_app; todo se deshace al terminar.

class Deshacer extends Error {}

const ctxCarlos: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: CARLOS };
const ctxRosa: ContextoRls = {
  nivel: 'empresa',
  empresaId: ANDINA,
  usuarioId: ROSA,
  sedes: [LIMA],
};
const ctxJuan: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: JUAN, propio: true };
const ctxFeSeguros: ContextoRls = {
  nivel: 'aseguradora',
  aseguradoraId: FESEGUROS,
  usuarioId: ADMIN_FESEGUROS,
};
const ctxEmifast: ContextoRls = {
  nivel: 'aseguradora',
  aseguradoraId: FESEGUROS,
  integracionId: EMIFAST_FESEGUROS,
};
const ctxPublicoAndina: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, publico: true };
const ctxSuperadmin: ContextoRls = { ...CONTEXTO_SISTEMA, usuarioId: SUPERADMIN };

const RLS = /42501|row-level security/i;

describe('Row Level Security de la etapa 3 (T-25, #223)', { timeout: 60_000 }, () => {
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
          await datosEtapa3(tx);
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
    for (const tabla of TABLAS_ETAPA_3) {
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

  const todas = (n: number) => Object.fromEntries(TABLAS_ETAPA_3.map((t) => [t, n]));

  const FUNCIONES_PUBLICAS = [
    'activacion_enlace(text)',
    'activacion_buscar_documento(uuid, tipo_documento, text)',
    'activacion_apellido_coincide(uuid, text)',
    'activacion_cuentas_con_correo(text)',
    'encuesta_por_token(text)',
    'rls_integracion_en_alcance(uuid)',
  ];

  it('RN-SEG-08: RLS activa en cada tabla de la etapa 3, con permisos para novit_app y novit_api (#142)', async () => {
    const tablas = await cliente.$queryRaw<{ tabla: string; rls: boolean; politicas: number }[]>`
      SELECT c.relname::text AS tabla, c.relrowsecurity AS rls,
             (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND c.relname = ANY(${[...TABLAS_ETAPA_3]}::text[])`;
    expect(tablas.map((t) => t.tabla).sort()).toEqual([...TABLAS_ETAPA_3].sort());
    expect(tablas.filter((t) => !t.rls || t.politicas === 0)).toEqual([]);

    for (const rol of [ROL_APP, ROL_API]) {
      const sinPermiso = await cliente.$queryRaw<{ tabla: string }[]>`
        SELECT t AS tabla FROM unnest(${[...TABLAS_ETAPA_3]}::text[]) AS t
        WHERE NOT (has_table_privilege(${rol}, t, 'SELECT') AND has_table_privilege(${rol}, t, 'INSERT')
                   AND has_table_privilege(${rol}, t, 'UPDATE') AND has_table_privilege(${rol}, t, 'DELETE'))`;
      expect(sinPermiso, rol).toEqual([]);
      for (const f of FUNCIONES_PUBLICAS) {
        const [fila] = await cliente.$queryRawUnsafe<{ ejecuta: boolean }[]>(
          `SELECT has_function_privilege('${rol}', 'public.${f}', 'EXECUTE') AS ejecuta`,
        );
        expect(fila?.ejecuta, `${rol} ${f}`).toBe(true);
      }
    }
    // Las funciones con permisos del dueño no las ejecuta cualquier rol, y fijan su search_path.
    const definidas = await cliente.$queryRaw<
      { nombre: string; publico: boolean; ruta: boolean }[]
    >`
      SELECT p.proname::text AS nombre, has_function_privilege('public', p.oid, 'EXECUTE') AS publico,
             coalesce(array_to_string(p.proconfig, ',') LIKE '%search_path=pg_catalog, pg_temp%', false) AS ruta
      FROM pg_proc p
      WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
        AND p.proname IN ('activacion_enlace', 'activacion_buscar_documento', 'activacion_apellido_coincide',
                          'activacion_cuentas_con_correo', 'encuesta_por_token', 'rls_integracion_en_alcance')
      ORDER BY 1`;
    expect(definidas).toHaveLength(6);
    expect(definidas.filter((f) => f.publico || !f.ruta)).toEqual([]);
  });

  it('RN-SEG-08: sin contexto el rol de la app no ve ni escribe nada de la etapa 3 (falla cerrado)', async () => {
    await enTransaccion(async (tx) => {
      for (const rol of [ROL_APP, ROL_API]) {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${rol}`);
        expect(await conteos(tx), rol).toEqual(todas(0));
        await esperaRechazo(
          tx,
          `INSERT INTO poliza_sctr (empresa_id, numero, vigencia_desde, vigencia_hasta, estado, trabajadores_planilla)
           VALUES ('${ANDINA}', 'SCTR-T25-SIN', '2026-01-01', '2026-12-31', 'vigente', 0)`,
        );
        await tx.$executeRawUnsafe('RESET ROLE');
      }
    });
  });

  it('CP-SEG-09: Empresa Andina ve lo suyo en cada tabla y nunca lo de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxCarlos, async () => {
        expect(await conteos(tx)).toEqual({
          ...todas(1),
          // Pedro (Unidad Minera Sur) también es de Andina.
          envio_encuesta: 2,
          planilla_trabajador: 2,
          activacion: 2,
          solicitud_acceso: 2,
          charla: 2,
          charla_asistente: 2,
          // Solo el camino público y el sistema ven las verificaciones de correo (P-124, #224).
          verificacion_correo: 0,
          // Emifast solo lo ven su API, el superadmin y el sistema (decisión #133).
          sincronizacion_emifast: 0,
          sincronizacion_error: 0,
          lote_emifast: 0,
        });
        // Ni buscándola por su código aparece la póliza de Arequipa.
        expect(
          await ids(tx, `SELECT id::text FROM poliza_sctr WHERE numero = 'SCTR-T25-0002'`),
        ).toEqual([]);
      });
    });
  });

  it('CP-SEG-09: Empresa Andina no crea, modifica ni borra datos de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxCarlos, async () => {
        for (const sql of [
          `INSERT INTO ruta (empresa_id, nombre, estado) VALUES ('${AREQUIPA}', 'Ajena', 'borrador')`,
          `INSERT INTO ruta_curso (ruta_id, curso_id, orden) VALUES ('${DE_AREQUIPA.ruta}', '${CURSO_ALT}', 2)`,
          `INSERT INTO categoria_evaluacion (empresa_id, nombre, orden) VALUES ('${AREQUIPA}', 'Ajena', 9)`,
          `INSERT INTO encuesta (empresa_id, nombre, activa, disparadores, canales)
           VALUES ('${AREQUIPA}', 'Ajena', false, ARRAY['al_terminar_curso']::disparador_encuesta[], ARRAY['correo']::canal_envio[])`,
          `INSERT INTO envio_encuesta (encuesta_id, usuario_id, curso_id, token_hash, disparador, estado, expira_en)
           VALUES ('${DE_AREQUIPA.encuesta}', '${JOSE}', '${CURSO_ALT}', repeat('e', 64), 'al_terminar_curso', 'programado', now())`,
          `INSERT INTO respuesta_encuesta (envio_id, respondido_en, canal_respuesta) VALUES ('${DE_AREQUIPA.envio}', now(), 'enlace')`,
          `INSERT INTO automatizacion (empresa_id, nombre, evento, plantilla_id, activa)
           VALUES ('${AREQUIPA}', 'Ajena', 'matricula_creada', '${PLANTILLA}', true)`,
          `INSERT INTO poliza_sctr (empresa_id, numero, vigencia_desde, vigencia_hasta, estado, trabajadores_planilla)
           VALUES ('${AREQUIPA}', 'SCTR-T25-AJENA', '2026-01-01', '2026-12-31', 'vigente', 0)`,
          `INSERT INTO planilla_trabajador (poliza_id, usuario_id, alta_en) VALUES ('${DE_AREQUIPA.poliza}', '${JOSE}', '2026-02-01')`,
          `INSERT INTO solicitud_acceso (empresa_id, enlace_id, tipo_documento, nro_documento, nombres, apellido_paterno, cargo,
                                         sede_id, correo, estado, inclusion_sctr)
           VALUES ('${AREQUIPA}', '${DE_AREQUIPA.enlace}', 'dni', '70223099', 'X', 'Y', 'Z', '${SEDE_AREQUIPA}',
                   'x@example.com', 'pendiente', 'no_aplica')`,
          `INSERT INTO charla (empresa_id, sede_id, curso_id, responsable_id, fecha, duracion_min, tipo, tema, capacitador, estado)
           VALUES ('${AREQUIPA}', '${SEDE_AREQUIPA}', '${CURSO_SST}', '${JOSE}', now(), 30, 'induccion', 'X', 'Y', 'abierta')`,
          `INSERT INTO sello_cumplimiento (empresa_id, poliza_id, estado, pct_activacion, ultimo_calculo)
           VALUES ('${AREQUIPA}', '${DE_AREQUIPA.poliza}', 'otorgado', 100, now())`,
          `INSERT INTO lote_emifast (integracion_id, empresa_id, idempotency_key, tipo, estado, recibidos, payload_key)
           VALUES ('${EMIFAST_FESEGUROS}', '${ANDINA}', gen_random_uuid(), 'empresa', 'recibido', 1, 'x.json')`,
        ]) {
          await esperaRechazo(tx, sql, /42501|row-level security|23514|23503/i);
        }
        for (const sql of [
          `UPDATE ruta SET estado = 'archivada' WHERE id = '${DE_AREQUIPA.ruta}'`,
          `DELETE FROM ruta_asignacion WHERE id = '${DE_AREQUIPA.ruta_asignacion}'`,
          `UPDATE encuesta SET activa = false WHERE id = '${DE_AREQUIPA.encuesta}'`,
          `UPDATE respuesta_item SET valor = 0 WHERE id = '${DE_AREQUIPA.item}'`,
          `UPDATE poliza_sctr SET estado = 'anulada' WHERE id = '${DE_AREQUIPA.poliza}'`,
          `UPDATE planilla_trabajador SET baja_en = '2026-06-01' WHERE id = '${DE_AREQUIPA.planilla}'`,
          `UPDATE enlace_activacion SET activo = false WHERE id = '${DE_AREQUIPA.enlace}'`,
          `UPDATE activacion SET paso = 'bloqueada' WHERE id = '${DE_AREQUIPA.activacion}'`,
          `UPDATE solicitud_acceso SET estado = 'rechazada' WHERE id = '${DE_AREQUIPA.solicitud}'`,
          `DELETE FROM verificacion_correo WHERE id = '${DE_ANDINA.verificacion}'`,
          `UPDATE charla SET estado = 'anulada' WHERE id = '${DE_AREQUIPA.charla}'`,
          `DELETE FROM charla_asistente WHERE id = '${DE_AREQUIPA.asistente}'`,
          `UPDATE sello_cumplimiento SET estado = 'otorgado' WHERE id = '${DE_AREQUIPA.sello}'`,
          `UPDATE lote_emifast SET estado = 'rechazado' WHERE id = '${DE_ANDINA.lote}'`,
          `UPDATE sincronizacion_error SET resuelto = true WHERE id = '${DE_ANDINA.sincronizacion_error}'`,
        ]) {
          await noAfecta(tx, sql);
        }
        // Lo propio sí.
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE ruta SET estado = 'archivada' WHERE id = '${DE_ANDINA.ruta}'`,
          ),
        ).toBe(1);
      });
      const [ajena] = await tx.$queryRawUnsafe<{ estado: string }[]>(
        `SELECT estado::text FROM poliza_sctr WHERE id = '${DE_AREQUIPA.poliza}'`,
      );
      expect(ajena?.estado).toBe('vigente');
    });
  });

  it('CP-SEG-10 (decisión #58): la supervisora de Planta Lima solo ve la activación, solicitudes y charlas de su sede', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxRosa, async () => {
        expect(await ids(tx, propios('activacion'))).toEqual([DE_ANDINA.activacion]);
        expect(await ids(tx, propios('solicitud_acceso'))).toEqual([DE_ANDINA.solicitud]);
        expect(await ids(tx, propios('charla'))).toEqual([DE_ANDINA.charla]);
        expect(await ids(tx, propios('charla_asistente'))).toEqual([DE_ANDINA.asistente]);
        // Lo que no es de Activación sigue por empresa (la API filtra el resto, decisión #58).
        expect(await ids(tx, propios('poliza_sctr'))).toEqual([DE_ANDINA.poliza]);
        // No registra una charla en otra sede ni toca la solicitud de Unidad Minera Sur.
        await esperaRechazo(
          tx,
          `INSERT INTO charla (empresa_id, sede_id, curso_id, responsable_id, fecha, duracion_min, tipo, tema, capacitador, estado)
           VALUES ('${ANDINA}', '${SUR_ANDINA}', '${CURSO_SST}', '${ROSA}', now(), 30, 'induccion', 'X', 'Y', 'abierta')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO charla (empresa_id, sede_id, curso_id, responsable_id, fecha, duracion_min, tipo, tema, capacitador, estado)
           VALUES ('${ANDINA}', NULL, '${CURSO_SST}', '${ROSA}', now(), 30, 'induccion', 'X', 'Y', 'abierta')`,
        );
        await noAfecta(
          tx,
          `UPDATE solicitud_acceso SET estado = 'rechazada' WHERE id = '${SOLICITUD_SUR}'`,
        );
        await noAfecta(
          tx,
          `UPDATE activacion SET paso = 'bloqueada' WHERE id = '${ACTIVACION_PEDRO}'`,
        );
        // En su sede sí registra.
        expect(
          await tx.$executeRawUnsafe(
            `INSERT INTO charla (empresa_id, sede_id, curso_id, responsable_id, fecha, duracion_min, tipo, tema, capacitador, estado)
             VALUES ('${ANDINA}', '${LIMA}', '${CURSO_SST}', '${ROSA}', now(), 30, 'induccion', 'X', 'Y', 'abierta')`,
          ),
        ).toBe(1);
      });
      // El admin de la empresa (sin sedes en el contexto) ve las dos sedes.
      await como(tx, ctxCarlos, async () => {
        expect(await ids(tx, propios('activacion'))).toEqual(
          [DE_ANDINA.activacion, ACTIVACION_PEDRO].sort(),
        );
      });
    });
  });

  it('RN-ENC-11: con alcance propio el trabajador solo ve su envío de encuesta y su activación', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxJuan, async () => {
        expect(await ids(tx, propios('envio_encuesta'))).toEqual([DE_ANDINA.envio]);
        expect(await ids(tx, propios('respuesta_encuesta'))).toEqual([DE_ANDINA.respuesta]);
        expect(await ids(tx, propios('activacion'))).toEqual([DE_ANDINA.activacion]);
        await noAfecta(
          tx,
          `UPDATE envio_encuesta SET estado = 'abierto' WHERE id = '${ENVIO_PEDRO}'`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO respuesta_encuesta (envio_id, respondido_en, canal_respuesta) VALUES ('${ENVIO_PEDRO}', now(), 'plataforma')`,
        );
      });
    });
  });

  it('Decisión #133: la API de Emifast ve solo los lotes y sincronizaciones de su integración; el admin de aseguradora, ninguno', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxEmifast, async () => {
        expect(await ids(tx, propios('lote_emifast'))).toEqual(
          [DE_ANDINA.lote, DE_AREQUIPA.lote].sort(),
        );
        expect(await ids(tx, propios('sincronizacion_emifast'))).toEqual(
          [DE_ANDINA.sincronizacion, DE_AREQUIPA.sincronizacion].sort(),
        );
        expect(await ids(tx, propios('sincronizacion_error'))).toHaveLength(2);
        // Escribe pólizas y planillas de las empresas de su aseguradora.
        expect(await ids(tx, propios('poliza_sctr'))).toEqual(
          [DE_ANDINA.poliza, DE_AREQUIPA.poliza].sort(),
        );
        expect(
          await tx.$executeRawUnsafe(
            `INSERT INTO lote_emifast (integracion_id, empresa_id, idempotency_key, tipo, estado, recibidos, payload_key)
             VALUES ('${EMIFAST_FESEGUROS}', '${ANDINA}', gen_random_uuid(), 'bajas', 'recibido', 3, 'lotes/x.json')`,
          ),
        ).toBe(1);
        // No con la integración de otra aseguradora ni para una empresa de otra aseguradora.
        await esperaRechazo(
          tx,
          `INSERT INTO lote_emifast (integracion_id, empresa_id, idempotency_key, tipo, estado, recibidos, payload_key)
           VALUES ('${EMIFAST_SUR}', NULL, gen_random_uuid(), 'empresa', 'recibido', 1, 'x.json')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO lote_emifast (integracion_id, empresa_id, idempotency_key, tipo, estado, recibidos, payload_key)
           VALUES ('${EMIFAST_FESEGUROS}', '${MINERA_SUR}', gen_random_uuid(), 'empresa', 'recibido', 1, 'x.json')`,
        );
        await noAfecta(
          tx,
          `UPDATE lote_emifast SET estado = 'rechazado' WHERE id = '${DE_MINERA.lote}'`,
        );
      });
      // Un contexto de Emifast que nombra la integración de otra aseguradora no ve nada.
      await como(tx, { ...ctxEmifast, integracionId: EMIFAST_SUR }, async () => {
        expect(await ids(tx, propios('lote_emifast'))).toEqual([]);
        expect(await ids(tx, propios('sincronizacion_emifast'))).toEqual([]);
      });
      await como(tx, ctxFeSeguros, async () => {
        expect(await ids(tx, propios('lote_emifast'))).toEqual([]);
        expect(await ids(tx, propios('sincronizacion_emifast'))).toEqual([]);
        expect(await ids(tx, propios('sincronizacion_error'))).toEqual([]);
        // RN-ORG-02: el resto, de sus empresas.
        expect(await ids(tx, propios('sello_cumplimiento'))).toEqual(
          [DE_ANDINA.sello, DE_AREQUIPA.sello].sort(),
        );
        expect(await ids(tx, propios('verificacion_correo'))).toEqual([]);
      });
    });
  });

  it('RN-ORG-02: el superadmin y los jobs ven todo, incluidas las verificaciones de correo', async () => {
    await enTransaccion(async (tx) => {
      for (const ctx of [ctxSuperadmin, CONTEXTO_SISTEMA]) {
        await como(tx, ctx, async () => {
          expect(await conteos(tx)).toEqual({
            ...todas(3),
            envio_encuesta: 4,
            planilla_trabajador: 4,
            activacion: 4,
            solicitud_acceso: 4,
            charla: 4,
            charla_asistente: 4,
          });
        });
      }
    });
  });

  it('P-124 (#224): verificacion_correo solo en el camino público de la empresa del enlace', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxPublicoAndina, async () => {
        expect(await ids(tx, propios('verificacion_correo'))).toEqual([DE_ANDINA.verificacion]);
        expect(
          await tx.$executeRawUnsafe(
            `INSERT INTO verificacion_correo (empresa_id, tipo_documento, nro_documento, correo, otp_hash, otp_expira_en)
             VALUES ('${ANDINA}', 'dni', '70223050', 'nuevo@example.com', repeat('a', 64), now() + interval '10 minutes')`,
          ),
        ).toBe(1);
        await esperaRechazo(
          tx,
          `INSERT INTO verificacion_correo (empresa_id, tipo_documento, nro_documento, correo, otp_hash, otp_expira_en)
           VALUES ('${AREQUIPA}', 'dni', '70223051', 'otro@example.com', repeat('a', 64), now())`,
        );
        // La solicitud de acceso del camino público, con la empresa del enlace.
        expect(
          await tx.$executeRawUnsafe(
            `INSERT INTO solicitud_acceso (empresa_id, enlace_id, tipo_documento, nro_documento, nombres, apellido_paterno, cargo,
                                           sede_id, correo, estado, inclusion_sctr)
             VALUES ('${ANDINA}', '${DE_ANDINA.enlace}', 'dni', '70223050', 'Nora', 'Vilca', 'Ayudante', '${LIMA}',
                     'nuevo@example.com', 'pendiente', 'no_aplica')`,
          ),
        ).toBe(1);
      });
      // La empresa sin el camino público no ve ni crea verificaciones.
      await como(tx, ctxCarlos, async () => {
        await esperaRechazo(
          tx,
          `INSERT INTO verificacion_correo (empresa_id, tipo_documento, nro_documento, correo, otp_hash, otp_expira_en)
           VALUES ('${ANDINA}', 'dni', '70223052', 'x@example.com', repeat('a', 64), now())`,
        );
      });
    });
  });

  it('RN-ACT-02 (decisión #35): el enlace público devuelve la empresa y la póliza vigente, sin datos de trabajadores', async () => {
    await enTransaccion(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_API}`);
      const [enlace] = await tx.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT * FROM activacion_enlace('  rls223-andina ')`,
      );
      expect(enlace).toMatchObject({
        enlace_id: DE_ANDINA.enlace,
        empresa_id: ANDINA,
        codigo: 'RLS223-ANDINA',
        empresa: 'Empresa Andina S.A.C.',
        poliza_numero: 'SCTR-T25-0001',
        activo: true,
      });
      expect(Object.keys(enlace ?? {}).sort()).toEqual(
        [
          'activo',
          'codigo',
          'empresa',
          'empresa_id',
          'enlace_id',
          'logo_url',
          'nombre_portal',
          'poliza_numero',
          'vigencia_hasta',
        ].sort(),
      );
      // Un código inválido o inexistente no devuelve nada; nunca hay búsquedas parciales.
      for (const codigo of ['RLS223%', "x'; --", 'NO-EXISTE']) {
        expect(
          await tx.$queryRawUnsafe(`SELECT * FROM activacion_enlace($1)`, codigo),
          codigo,
        ).toEqual([]);
      }
      await tx.$executeRawUnsafe('RESET ROLE');
      // CP-ACT-19: durante un hueco entre pólizas el enlace sigue existiendo, pero no activa cuentas.
      await tx.$executeRawUnsafe(
        `UPDATE poliza_sctr SET vigencia_hasta = (now() AT TIME ZONE 'America/Lima')::date - 1 WHERE id = '${DE_ANDINA.poliza}'`,
      );
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      const [hueco] = await tx.$queryRawUnsafe<{ activo: boolean; poliza_numero: string | null }[]>(
        `SELECT activo, poliza_numero FROM activacion_enlace('RLS223-ANDINA')`,
      );
      expect(hueco).toEqual({ activo: false, poliza_numero: null });
      await tx.$executeRawUnsafe('RESET ROLE');
    });
  });

  it('RN-ACT-03 y RN-ACT-04: la búsqueda pública solo encuentra la planilla del enlace y enmascara el nombre', async () => {
    await enTransaccion(async (tx) => {
      // Rosa, activa y en la planilla; una aprobada por solicitud sin planilla.
      await tx.$executeRawUnsafe(
        `INSERT INTO planilla_trabajador (poliza_id, usuario_id, alta_en) VALUES ('${DE_ANDINA.poliza}', '${ROSA}', '2026-01-01')`,
      );
      await tx.$executeRawUnsafe(
        `UPDATE solicitud_acceso SET estado = 'aprobada', usuario_id = '${CARLOS}', resuelto_por = '${CARLOS}', resuelto_en = now()
         WHERE id = '${DE_ANDINA.solicitud}'`,
      );
      await tx.$executeRawUnsafe(
        `UPDATE usuario SET estado = 'pre_matriculado' WHERE id = '${CARLOS}'`,
      );
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      const buscar = (nro: string, enlace = DE_ANDINA.enlace) =>
        tx.$queryRawUnsafe<
          { resultado: string; usuario_id: string | null; nombre_enmascarado: string | null }[]
        >(`SELECT * FROM activacion_buscar_documento($1::uuid, 'dni', $2)`, enlace, nro);
      expect(await buscar(' 48223003 ')).toEqual([
        { resultado: 'encontrado', usuario_id: JUAN, nombre_enmascarado: 'JUAN A. Q. M.' },
      ]);
      expect(await buscar('48223002')).toEqual([
        { resultado: 'ya_activo', usuario_id: null, nombre_enmascarado: null },
      ]);
      expect(await buscar('48223001')).toEqual([
        { resultado: 'aprobado_por_solicitud', usuario_id: null, nombre_enmascarado: 'CARLOS H.' },
      ]);
      // José es de Arequipa: con el enlace de Andina no aparece (decisión #36).
      expect(await buscar('48223005')).toEqual([
        { resultado: 'no_en_planilla', usuario_id: null, nombre_enmascarado: null },
      ]);
      expect(await buscar('4822300%')).toEqual([
        { resultado: 'no_en_planilla', usuario_id: null, nombre_enmascarado: null },
      ]);

      // RN-ACT-04: el apellido se compara sin tildes, mayúsculas ni espacios dobles, sin revelarlo.
      const coincide = async (activacion: string, apellido: string) =>
        (
          await tx.$queryRawUnsafe<{ ok: boolean | null }[]>(
            `SELECT activacion_apellido_coincide($1::uuid, $2) AS ok`,
            activacion,
            apellido,
          )
        )[0]?.ok;
      expect(await coincide(DE_ANDINA.activacion, '  MÁMANI ')).toBe(true);
      expect(await coincide(DE_ANDINA.activacion, 'Quispe')).toBe(false);
      expect(await coincide(ACTIVACION_PEDRO, 'nahui')).toBe(true);
      await tx.$executeRawUnsafe('RESET ROLE');
      await tx.$executeRawUnsafe(
        `UPDATE activacion SET paso = 'bloqueada' WHERE id = '${DE_ANDINA.activacion}'`,
      );
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      expect(await coincide(DE_ANDINA.activacion, 'Mamani')).toBeNull();

      // Con el enlace desactivado la búsqueda no responde (410 en la API).
      await tx.$executeRawUnsafe('RESET ROLE');
      await tx.$executeRawUnsafe(
        `UPDATE enlace_activacion SET activo = false WHERE id = '${DE_ANDINA.enlace}'`,
      );
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      expect(await buscar('48223003')).toEqual([]);
      await tx.$executeRawUnsafe('RESET ROLE');
    });
  });

  it('RN-ENC-06 (P-114, #213): el enlace de la encuesta solo se abre con el hash exacto del token', async () => {
    await enTransaccion(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      const [envio] = await tx.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT * FROM encuesta_por_token($1)`,
        TOKEN_JUAN.toUpperCase(),
      );
      expect(envio).toMatchObject({
        envio_id: DE_ANDINA.envio,
        empresa_id: ANDINA,
        estado: 'respondido',
        encuesta: 'Satisfacción',
        curso: 'SST de prueba RLS etapa 3',
        preguntas: [
          {
            id: DE_ANDINA.pregunta,
            texto: '¿Recomendarías el curso?',
            tipo_respuesta: 'nps',
            orden: 1,
            categoria: 'Contenido',
          },
        ],
      });
      // Nada del trabajador.
      expect(Object.keys(envio ?? {})).not.toContain('usuario_id');
      for (const token of ['a'.repeat(63), 'a'.repeat(63) + '%', 'z'.repeat(64)]) {
        expect(await tx.$queryRawUnsafe(`SELECT * FROM encuesta_por_token($1)`, token)).toEqual([]);
      }
      // RN-ACT-05: solo el número de cuentas con el correo.
      const [cuentas] = await tx.$queryRawUnsafe<{ n: number }[]>(
        `SELECT activacion_cuentas_con_correo('  NADIE.T25@example.com ') AS n`,
      );
      expect(cuentas?.n).toBe(0);
      await tx.$executeRawUnsafe('RESET ROLE');
    });
  });
});
