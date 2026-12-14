import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient, type TransaccionPrisma as Tx } from './index.js';
import {
  ANDINA,
  AREQUIPA,
  CARLOS,
  CURSO_ALT,
  CURSO_SST,
  datosEtapa3,
  DE_ANDINA,
  DE_AREQUIPA,
  EMIFAST_FESEGUROS,
  JOSE,
  JUAN,
  LIMA,
  PLANTILLA,
  PUESTO,
  SEDE_AREQUIPA,
  TOKEN_JUAN,
} from './pruebas/datos-etapa-3.js';

// Migración de la etapa 3 (T-25, #223) en PostgreSQL: únicos (un enlace por empresa y código sin
// repetir, RN-ACT-02; una solicitud pendiente por documento, RN-ACT-09; un curso una vez por ruta,
// RN-RUT-01; un envío por trabajador y curso y una sola respuesta, RN-ENC-05 y RN-ENC-06; una sola
// encuesta activa, P-115; idempotency_key del lote, RN-INT-18; una automatización por referencia,
// P-112), los CHECK y los triggers de coherencia entre empresas. Todo se deshace al terminar.

class Deshacer extends Error {}

type Codigo = '23503' | '23505' | '23514';

describe('Esquema de la etapa 3 en PostgreSQL (T-25, #223)', { timeout: 60_000 }, () => {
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

  async function esperaRechazo(tx: Tx, sql: string, codigo: Codigo, regla?: RegExp): Promise<void> {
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
      '23503': /23503|foreign key/i,
      '23505': /23505|unique constraint/i,
      '23514': /23514|check constraint|violates check/i,
    }[codigo];
    expect(detalle, sql).toMatch(regla ?? patron);
  }

  /** Quita el enlace con lo que lo nombra (activación y solicitud). */
  async function quitarEnlace(tx: Tx, enlace: string): Promise<void> {
    await tx.$executeRawUnsafe(`DELETE FROM activacion WHERE enlace_id = '${enlace}'`);
    await tx.$executeRawUnsafe(`DELETE FROM solicitud_acceso WHERE enlace_id = '${enlace}'`);
    await tx.$executeRawUnsafe(`DELETE FROM enlace_activacion WHERE id = '${enlace}'`);
  }

  const acepta = async (tx: Tx, sql: string): Promise<void> => {
    expect(await tx.$executeRawUnsafe(sql), sql).toBe(1);
  };

  it('crea los índices únicos de la etapa 3 con sus nombres', async () => {
    const filas = await cliente.$queryRaw<{ nombre: string; definicion: string }[]>`
      SELECT indexname::text AS nombre, indexdef AS definicion FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = ANY(${[
        'enlace_activacion_empresa_id_key',
        'enlace_activacion_codigo_key',
        'solicitud_acceso_pendiente_key',
        'ruta_curso_ruta_id_curso_id_key',
        'ruta_curso_ruta_id_orden_key',
        'envio_encuesta_encuesta_id_usuario_id_curso_id_key',
        'envio_encuesta_token_hash_key',
        'respuesta_encuesta_envio_id_key',
        'respuesta_item_respuesta_id_pregunta_id_key',
        'encuesta_empresa_id_activa_key',
        'categoria_evaluacion_empresa_id_nombre_key',
        'lote_emifast_idempotency_key_key',
        'poliza_sctr_numero_key',
        'planilla_trabajador_poliza_id_usuario_id_key',
        'activacion_usuario_id_key',
        'charla_asistente_charla_id_usuario_id_key',
        'sello_cumplimiento_empresa_id_poliza_id_key',
        'envio_mensaje_automatizacion_id_referencia_id_key',
        'plantilla_mensaje_clave_canal_key',
      ]}::text[])`;
    const por = Object.fromEntries(filas.map((f) => [f.nombre, f.definicion]));
    expect(Object.keys(por)).toHaveLength(19);
    expect(por.solicitud_acceso_pendiente_key).toMatch(
      /UNIQUE INDEX .*\(empresa_id, tipo_documento, nro_documento\) WHERE \(estado = 'pendiente'::solicitud_estado\)/,
    );
    expect(por.encuesta_empresa_id_activa_key).toMatch(/\(empresa_id\) WHERE activa$/);
    expect(por.envio_mensaje_automatizacion_id_referencia_id_key).toMatch(
      /\(automatizacion_id, referencia_id\) WHERE \(automatizacion_id IS NOT NULL\)/,
    );
    expect(por.categoria_evaluacion_empresa_id_nombre_key).toMatch(/lower\(sin_tildes/);
  });

  it('RN-ACT-02 (decisión #35): un enlace por empresa, código sin repetir y con formato A-Z0-9- de 3 a 20', async () => {
    await enTransaccion(async (tx) => {
      const enlace = (empresa: string, codigo: string) =>
        `INSERT INTO enlace_activacion (empresa_id, poliza_id, codigo, url, qr_png_key, activo)
         VALUES ('${empresa}', '${empresa === ANDINA ? DE_ANDINA.poliza : DE_AREQUIPA.poliza}', '${codigo}', 'https://x', 'qr/x.png', true)`;
      await esperaRechazo(tx, enlace(ANDINA, 'OTRO-ANDINA'), '23505');
      await quitarEnlace(tx, DE_AREQUIPA.enlace);
      await esperaRechazo(tx, enlace(AREQUIPA, 'RLS223-ANDINA'), '23505');
      for (const codigo of ['AB', 'andina', 'AND INA', 'A'.repeat(21), 'ÑANDÚ']) {
        // Más de 20 caracteres lo rechaza antes el VARCHAR(20) (22001).
        await esperaRechazo(
          tx,
          enlace(AREQUIPA, codigo),
          '23514',
          /23514|check constraint|22001|too long/i,
        );
      }
      await acepta(tx, enlace(AREQUIPA, 'AREQUIPA-2026'));
      // La póliza del enlace es de su empresa (FK compuesta).
      await tx.$executeRawUnsafe(`DELETE FROM enlace_activacion WHERE empresa_id = '${AREQUIPA}'`);
      await esperaRechazo(
        tx,
        `INSERT INTO enlace_activacion (empresa_id, poliza_id, codigo, url, qr_png_key, activo)
         VALUES ('${AREQUIPA}', '${DE_ANDINA.poliza}', 'CRUZADO', 'https://x', 'qr/x.png', true)`,
        '23503',
      );
      // Vigencia válida de la póliza.
      await esperaRechazo(
        tx,
        `INSERT INTO poliza_sctr (empresa_id, numero, vigencia_desde, vigencia_hasta, estado, trabajadores_planilla)
         VALUES ('${ANDINA}', 'SCTR-T25-MAL', '2026-12-31', '2026-01-01', 'vigente', 0)`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO poliza_sctr (empresa_id, numero, vigencia_desde, vigencia_hasta, estado, trabajadores_planilla)
         VALUES ('${ANDINA}', 'SCTR-T25-0001', '2027-01-01', '2027-12-31', 'vigente', 0)`,
        '23505',
      );
    });
  });

  it('RN-ACT-09: una sola solicitud pendiente por documento en la empresa; otra vez después de resolverla', async () => {
    await enTransaccion(async (tx) => {
      const solicitud = `INSERT INTO solicitud_acceso (empresa_id, enlace_id, tipo_documento, nro_documento, nombres,
                           apellido_paterno, cargo, sede_id, correo, estado, inclusion_sctr)
         VALUES ('${ANDINA}', '${DE_ANDINA.enlace}', 'dni', '70223001', 'Ana', 'Ríos', 'Ayudante', '${LIMA}',
                 'ana.rios@example.com', 'pendiente', 'no_aplica')`;
      await esperaRechazo(tx, solicitud, '23505');
      await tx.$executeRawUnsafe(
        `UPDATE solicitud_acceso SET estado = 'rechazada', resuelto_por = '${CARLOS}', resuelto_en = now(),
                motivo_rechazo = 'No trabaja en la empresa' WHERE id = '${DE_ANDINA.solicitud}'`,
      );
      await acepta(tx, solicitud);
      // Correo en minúscula y sede de la empresa (FK compuesta).
      await esperaRechazo(
        tx,
        solicitud.replace("'70223001'", "'70223100'").replace('ana.rios@', 'Ana.Rios@'),
        '23514',
      );
      await esperaRechazo(
        tx,
        solicitud.replace("'70223001'", "'70223101'").replace(`'${LIMA}'`, `'${SEDE_AREQUIPA}'`),
        '23503',
      );
      // RN-ACT-10: el usuario creado al aprobar es de la empresa de la solicitud.
      await esperaRechazo(
        tx,
        `UPDATE solicitud_acceso SET estado = 'aprobada', usuario_id = '${JOSE}' WHERE id = '${DE_ANDINA.solicitud}'`,
        '23514',
        /RN-ACT-10/,
      );
    });
  });

  it('RN-RUT-01 y RN-RUT-04: un curso una vez por ruta, orden desde 1 y sin ser su propio prerrequisito', async () => {
    await enTransaccion(async (tx) => {
      const curso = (cursoId: string, orden: number, prerrequisito = 'NULL') =>
        `INSERT INTO ruta_curso (ruta_id, curso_id, orden, prerrequisito_curso_id)
         VALUES ('${DE_ANDINA.ruta}', '${cursoId}', ${orden}, ${prerrequisito})`;
      await esperaRechazo(tx, curso(CURSO_SST, 2), '23505');
      await esperaRechazo(tx, curso(CURSO_ALT, 1), '23505');
      await esperaRechazo(tx, curso(CURSO_ALT, 0), '23514');
      await esperaRechazo(tx, curso(CURSO_ALT, 2, `'${CURSO_ALT}'`), '23514');
      await acepta(tx, curso(CURSO_ALT, 2, `'${CURSO_SST}'`));
      // RN-RUT-02: el objetivo de la asignación es de la empresa de la ruta; el plazo es positivo.
      await esperaRechazo(
        tx,
        `INSERT INTO ruta_asignacion (ruta_id, tipo, objetivo_id) VALUES ('${DE_ANDINA.ruta}', 'usuario', '${JOSE}')`,
        '23514',
        /RN-RUT-02/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO ruta_asignacion (ruta_id, tipo, objetivo_id) VALUES ('${DE_ANDINA.ruta}', 'sede', '${SEDE_AREQUIPA}')`,
        '23514',
        /RN-RUT-02/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO ruta_asignacion (ruta_id, tipo, objetivo_id, plazo_dias) VALUES ('${DE_ANDINA.ruta}', 'puesto', '${PUESTO}', 0)`,
        '23514',
      );
      await acepta(
        tx,
        `INSERT INTO ruta_asignacion (ruta_id, tipo, objetivo_id, plazo_dias) VALUES ('${DE_ANDINA.ruta}', 'puesto', '${PUESTO}', 30)`,
      );
    });
  });

  it('RN-ENC-05 y RN-ENC-06: un envío por trabajador y curso, una sola respuesta y valores de 0 a 10', async () => {
    await enTransaccion(async (tx) => {
      const envio = (token: string, usuario = JUAN) =>
        `INSERT INTO envio_encuesta (encuesta_id, usuario_id, curso_id, token_hash, disparador, estado, expira_en)
         VALUES ('${DE_ANDINA.encuesta}', '${usuario}', '${CURSO_SST}', '${token}', 'al_aprobar_examen', 'programado', now())`;
      await esperaRechazo(tx, envio('e'.repeat(64)), '23505');
      await esperaRechazo(tx, envio(TOKEN_JUAN).replace(CURSO_SST, CURSO_ALT), '23505');
      await esperaRechazo(tx, envio('E'.repeat(64)).replace(CURSO_SST, CURSO_ALT), '23514');
      await esperaRechazo(
        tx,
        envio('e'.repeat(64), JOSE).replace(CURSO_SST, CURSO_ALT),
        '23514',
        /RN-ENC-05/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO respuesta_encuesta (envio_id, respondido_en, canal_respuesta) VALUES ('${DE_ANDINA.envio}', now(), 'plataforma')`,
        '23505',
      );
      await esperaRechazo(
        tx,
        `UPDATE respuesta_item SET valor = 11 WHERE id = '${DE_ANDINA.item}'`,
        '23514',
      );
      // RN-ENC-03: la pregunta es de la encuesta del envío.
      await esperaRechazo(
        tx,
        `INSERT INTO respuesta_item (respuesta_id, pregunta_id, valor) VALUES ('${DE_ANDINA.respuesta}', '${DE_AREQUIPA.pregunta}', 5)`,
        '23514',
        /RN-ENC-03/,
      );
      // RN-ENC-01: la categoría de la pregunta es de la empresa de la encuesta.
      await esperaRechazo(
        tx,
        `INSERT INTO pregunta_encuesta (encuesta_id, categoria_id, texto, tipo_respuesta, orden)
         VALUES ('${DE_ANDINA.encuesta}', '${DE_AREQUIPA.categoria}', 'x', 'estrellas', 2)`,
        '23514',
        /RN-ENC-01/,
      );
    });
  });

  it('P-115 (#214) y RN-ENC-02: una sola encuesta activa por empresa y categorías sin repetir (sin tildes ni mayúsculas)', async () => {
    await enTransaccion(async (tx) => {
      const encuesta = (activa: boolean) =>
        `INSERT INTO encuesta (empresa_id, nombre, activa, disparadores, canales, recordatorio_dias)
         VALUES ('${ANDINA}', 'Versión 2', ${activa}, ARRAY['al_emitir_certificado']::disparador_encuesta[], ARRAY['whatsapp']::canal_envio[], NULL)`;
      await esperaRechazo(tx, encuesta(true), '23505');
      await acepta(tx, encuesta(false));
      await esperaRechazo(
        tx,
        `INSERT INTO encuesta (empresa_id, nombre, activa, disparadores, canales) VALUES ('${ANDINA}', 'X', false, '{}', ARRAY['correo']::canal_envio[])`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO encuesta (empresa_id, nombre, activa, disparadores, canales, recordatorio_dias)
         VALUES ('${ANDINA}', 'X', false, ARRAY['al_terminar_curso']::disparador_encuesta[], ARRAY['correo']::canal_envio[], 4)`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO categoria_evaluacion (empresa_id, nombre, orden) VALUES ('${ANDINA}', 'CONTÉNIDO', 2)`,
        '23505',
      );
      await acepta(
        tx,
        `INSERT INTO categoria_evaluacion (empresa_id, nombre, orden) VALUES ('${AREQUIPA}', 'Plataforma', 2)`,
      );
    });
  });

  it('RN-INT-18 y P-112 (#211): idempotency_key única, lotes de hasta 1,000 y un envío por automatización y referencia', async () => {
    await enTransaccion(async (tx) => {
      const lote = (clave: string, recibidos: number) =>
        `INSERT INTO lote_emifast (integracion_id, empresa_id, idempotency_key, tipo, estado, recibidos, payload_key)
         VALUES ('${EMIFAST_FESEGUROS}', '${ANDINA}', '${clave}', 'trabajadores', 'recibido', ${recibidos}, 'x.json')`;
      await esperaRechazo(tx, lote(DE_ANDINA.lote, 1), '23505');
      await esperaRechazo(tx, lote('11111111-1111-4111-8111-111111111111', 1001), '23514');
      await acepta(tx, lote('11111111-1111-4111-8111-111111111111', 1000));
      // La póliza del lote es de su empresa (FK compuesta).
      await esperaRechazo(
        tx,
        `INSERT INTO lote_emifast (integracion_id, empresa_id, poliza_id, idempotency_key, tipo, estado, recibidos, payload_key)
         VALUES ('${EMIFAST_FESEGUROS}', '${ANDINA}', '${DE_AREQUIPA.poliza}', gen_random_uuid(), 'trabajadores', 'recibido', 1, 'x.json')`,
        '23503',
      );
      const envio = `INSERT INTO envio_mensaje (empresa_id, usuario_id, plantilla_id, canal, destino, estado, automatizacion_id, referencia_id)
         VALUES ('${ANDINA}', '${JUAN}', '${PLANTILLA}', 'correo', 'juan@example.com', 'en_cola', '${DE_ANDINA.automatizacion}', '${DE_ANDINA.envio}')`;
      await acepta(tx, envio);
      await esperaRechazo(tx, envio, '23505');
      // P-112: el desfase es obligatorio en los eventos con anticipación.
      await esperaRechazo(
        tx,
        `INSERT INTO automatizacion (empresa_id, nombre, evento, dias, plantilla_id, activa)
         VALUES ('${ANDINA}', 'X', 'inactividad', NULL, '${PLANTILLA}', true)`,
        '23514',
      );
      await acepta(
        tx,
        `INSERT INTO automatizacion (empresa_id, nombre, evento, dias, plantilla_id, activa)
         VALUES ('${ANDINA}', 'Bienvenida', 'matricula_creada', NULL, '${PLANTILLA}', true)`,
      );
    });
  });

  it('RN-ACT-04, RN-ACT-12 y RN-ACT-13: rangos y coherencia de activación, planilla, charlas y sello', async () => {
    await enTransaccion(async (tx) => {
      await esperaRechazo(
        tx,
        `UPDATE activacion SET intentos_identidad = 4 WHERE id = '${DE_ANDINA.activacion}'`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `UPDATE activacion SET correo = 'Juan@Example.com' WHERE id = '${DE_ANDINA.activacion}'`,
        '23514',
      );
      // Un trabajador solo tiene una activación, y es de la empresa del enlace.
      await esperaRechazo(
        tx,
        `INSERT INTO activacion (usuario_id, enlace_id, canal_origen, paso) VALUES ('${JUAN}', '${DE_ANDINA.enlace}', 'directo', 'dni')`,
        '23505',
      );
      await tx.$executeRawUnsafe(`DELETE FROM activacion WHERE id = '${DE_AREQUIPA.activacion}'`);
      await esperaRechazo(
        tx,
        `INSERT INTO activacion (usuario_id, enlace_id, canal_origen, paso) VALUES ('${JOSE}', '${DE_ANDINA.enlace}', 'directo', 'dni')`,
        '23514',
        /RN-ACT-03/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO planilla_trabajador (poliza_id, usuario_id, alta_en) VALUES ('${DE_ANDINA.poliza}', '${JOSE}', '2026-01-01')`,
        '23514',
        /RN-INT-18/,
      );
      await esperaRechazo(
        tx,
        `UPDATE planilla_trabajador SET baja_en = '2025-12-31' WHERE id = '${DE_ANDINA.planilla}'`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `UPDATE charla SET duracion_min = 241 WHERE id = '${DE_ANDINA.charla}'`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO charla_asistente (charla_id, usuario_id, registrado_por, registrado_en)
         VALUES ('${DE_ANDINA.charla}', '${JOSE}', '${CARLOS}', now())`,
        '23514',
        /RN-ACT-12/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO charla_asistente (charla_id, usuario_id, registrado_por, registrado_en)
         VALUES ('${DE_ANDINA.charla}', '${JUAN}', '${CARLOS}', now())`,
        '23505',
      );
      await esperaRechazo(
        tx,
        `UPDATE sello_cumplimiento SET pct_activacion = 100.5 WHERE id = '${DE_ANDINA.sello}'`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO sello_cumplimiento (empresa_id, poliza_id, estado, pct_activacion, ultimo_calculo)
         VALUES ('${ANDINA}', '${DE_ANDINA.poliza}', 'otorgado', 80, now())`,
        '23505',
      );
    });
  });

  it('decisión #111: token_acceso_tipo admite solicitud_aprobada', async () => {
    const [fila] = await cliente.$queryRaw<{ valores: string[] }[]>`
      SELECT enum_range(NULL::token_acceso_tipo)::text[] AS valores`;
    expect(fila?.valores).toEqual(['invitacion', 'recuperacion', 'solicitud_aprobada']);
  });
});
