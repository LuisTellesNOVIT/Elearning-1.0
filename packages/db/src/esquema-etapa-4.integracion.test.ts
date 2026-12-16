import { INSIGNIAS } from '@novit/reglas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient, type TransaccionPrisma as Tx } from './index.js';
import {
  ANA,
  ANDINA,
  AREQUIPA,
  AQP,
  C_ENCUESTA,
  C_MINERA,
  CURSO,
  datosEtapa4,
  FESEGUROS,
  JOSE,
  JUAN,
  LEAD_FESEGUROS,
  LIMA,
  P_ANUNCIO,
  P_ENCUESTA,
  P_EVENTO,
  P_LIMA,
  P_MINERA,
  PEDRO,
  SEDE_AREQUIPA,
  TEMA,
} from './pruebas/datos-etapa-4.js';
import { PLANTILLAS_ETAPA_4 } from './semilla/datos-etapa-4.js';

// Migración de la etapa 4 (T-33, #262) en PostgreSQL: únicos (un voto, una asistencia, una lectura y
// una reacción por persona, RN-COM-04 a RN-COM-06; un miembro por comunidad, RN-COM-09; un reporte
// por persona y contenido, P-132; puntos sin duplicar, P-133), los CHECK de las reglas y los triggers
// de coherencia entre empresas. Todo se deshace al terminar.

class Deshacer extends Error {}

type Codigo = '23503' | '23505' | '23514';

describe('Esquema de la etapa 4 en PostgreSQL (T-33, #262)', { timeout: 60_000 }, () => {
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
    let fin: unknown;
    try {
      await cliente.$transaction(
        async (tx) => {
          await datosEtapa4(tx);
          await prueba(tx);
          throw new Deshacer();
        },
        { timeout: 30_000 },
      );
    } catch (e) {
      fin = e;
    }
    if (!(fin instanceof Deshacer)) throw fin;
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

  const acepta = async (tx: Tx, sql: string): Promise<void> => {
    expect(await tx.$executeRawUnsafe(sql), sql).toBe(1);
  };

  it('RN-LOG-06: el catálogo de 9 insignias está en la base igual que en @novit/reglas', async () => {
    const filas = await cliente.$queryRaw<
      { clave: string; nombre: string; descripcion: string; regla: unknown }[]
    >`SELECT clave, nombre, descripcion, regla FROM insignia ORDER BY creado_en, clave`;
    expect(new Map(filas.map((f) => [f.clave, f]))).toEqual(
      new Map(INSIGNIAS.map((i) => [i.clave, { ...i, regla: { ...i.regla } }])),
    );
  });

  it('P-155 (#319) y RN-LEA-03: las plantillas de la etapa 4 están en la base', async () => {
    const filas = await cliente.plantillaMensaje.findMany({
      where: { clave: { in: PLANTILLAS_ETAPA_4.map((p) => p.clave) } },
      select: { clave: true, canal: true },
    });
    expect(filas.map((f) => `${f.clave}|${f.canal}`).sort()).toEqual(
      PLANTILLAS_ETAPA_4.map((p) => `${p.clave}|${p.canal}`).sort(),
    );
  });

  it('RN-COM-04 a RN-COM-06 y RN-COM-09: un voto, una asistencia, una lectura, una reacción y una membresía por persona', async () => {
    await enTransaccion(async (tx) => {
      await esperaRechazo(
        tx,
        `INSERT INTO voto_encuesta (publicacion_id, usuario_id, opcion) VALUES ('${P_ENCUESTA}', '${PEDRO}', 0)`,
        '23505',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO asistencia_evento (publicacion_id, usuario_id) VALUES ('${P_EVENTO}', '${JUAN}')`,
        '23505',
      );
      // CP-COM-07: «Leído» repetido no duplica.
      await esperaRechazo(
        tx,
        `INSERT INTO lectura_anuncio (publicacion_id, usuario_id, leido_en) VALUES ('${P_ANUNCIO}', '${JUAN}', now())`,
        '23505',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO reaccion (publicacion_id, usuario_id) VALUES ('${P_ENCUESTA}', '${PEDRO}')`,
        '23505',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO miembro_comunidad (comunidad_id, usuario_id) VALUES ('${TEMA}', '${JUAN}')`,
        '23505',
      );
      // P-132 (#253): un reporte por persona y contenido, y exactamente uno de los dos.
      await esperaRechazo(
        tx,
        `INSERT INTO reporte_contenido (publicacion_id, usuario_id, motivo) VALUES ('${P_ENCUESTA}', '${JUAN}', 'otro')`,
        '23505',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO reporte_contenido (publicacion_id, comentario_id, usuario_id, motivo) VALUES ('${P_LIMA}', '${C_ENCUESTA}', '${JUAN}', 'otro')`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO reporte_contenido (usuario_id, motivo) VALUES ('${JUAN}', 'otro')`,
        '23514',
      );
      await acepta(
        tx,
        `INSERT INTO reporte_contenido (comentario_id, usuario_id, motivo) VALUES ('${C_ENCUESTA}', '${PEDRO}', 'spam')`,
      );
      // RN-COM-04: opción 0 a 3.
      await esperaRechazo(
        tx,
        `INSERT INTO voto_encuesta (publicacion_id, usuario_id, opcion) VALUES ('${P_ENCUESTA}', '${ANA}', 4)`,
        '23514',
      );
    });
  });

  it('RN-COM-01, RN-COM-03 a RN-COM-06 y RN-COM-08: los CHECK de publicaciones y comentarios', async () => {
    await enTransaccion(async (tx) => {
      const pub = (campos: string, valores: string) =>
        `INSERT INTO publicacion (comunidad_id, autor_id, ${campos}) VALUES ('${TEMA}', '${JUAN}', ${valores})`;
      await esperaRechazo(tx, pub('tipo, texto', `'pregunta', '   '`), '23514');
      await esperaRechazo(
        tx,
        pub('tipo, texto', `'pregunta', repeat('a', 2001)`),
        '23514',
        /22001|too long|23514/i,
      );
      // Encuesta: cierre y opciones (2 a 4) solo en encuestas.
      await esperaRechazo(tx, pub('tipo, texto, cierra_en', `'pregunta', 'Hola', now()`), '23514');
      await esperaRechazo(tx, pub('tipo, texto', `'encuesta', 'Hola'`), '23514');
      await esperaRechazo(
        tx,
        pub('tipo, texto, opciones_encuesta, cierra_en', `'encuesta', 'Hola', '["Sí"]', now()`),
        '23514',
      );
      await esperaRechazo(
        tx,
        pub(
          'tipo, texto, opciones_encuesta, cierra_en',
          `'encuesta', 'Hola', '["A","B","C","D","E"]', now()`,
        ),
        '23514',
      );
      await acepta(
        tx,
        pub('tipo, texto, opciones_encuesta, cierra_en', `'encuesta', 'Hola', '["A","B"]', now()`),
      );
      // Evento con fecha y cupos de 1 o más; confirmación solo en anuncios.
      await esperaRechazo(tx, pub('tipo, texto', `'evento', 'Simulacro'`), '23514');
      await esperaRechazo(
        tx,
        pub('tipo, texto, evento_fecha, evento_cupos', `'evento', 'Simulacro', now(), 0`),
        '23514',
      );
      await esperaRechazo(
        tx,
        pub('tipo, texto, requiere_confirmacion', `'pregunta', 'Hola', true`),
        '23514',
      );
      // RN-COM-03: resuelta ⇔ mejor respuesta, y de la misma publicación.
      await esperaRechazo(
        tx,
        `UPDATE publicacion SET resuelta = true WHERE id = '${P_MINERA}'`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `UPDATE publicacion SET resuelta = true, mejor_respuesta_id = '${C_ENCUESTA}' WHERE id = '${P_MINERA}'`,
        '23514',
        /mejor respuesta debe ser un comentario de la publicación/,
      );
      await acepta(
        tx,
        `UPDATE publicacion SET resuelta = true, mejor_respuesta_id = '${C_MINERA}' WHERE id = '${P_MINERA}'`,
      );
      // Eliminada ⇔ con fecha.
      await esperaRechazo(
        tx,
        `UPDATE publicacion SET estado = 'eliminada' WHERE id = '${P_LIMA}'`,
        '23514',
      );
      // RN-COM-08: comentario de 1 a 1,000 y respuesta a un comentario de la misma publicación.
      await esperaRechazo(
        tx,
        `INSERT INTO comentario (publicacion_id, autor_id, texto) VALUES ('${P_ENCUESTA}', '${JUAN}', '  ')`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `INSERT INTO comentario (publicacion_id, autor_id, texto, padre_id) VALUES ('${P_ENCUESTA}', '${JUAN}', 'Sí', '${C_MINERA}')`,
        '23514',
        /misma publicación/,
      );
      await acepta(
        tx,
        `INSERT INTO comentario (publicacion_id, autor_id, texto, padre_id) VALUES ('${P_ENCUESTA}', '${PEDRO}', 'De acuerdo', '${C_ENCUESTA}')`,
      );
    });
  });

  it('RN-COM-09: la comunidad de sede exige su sede y la de curso su curso; nadie de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      const com = (valores: string) =>
        `INSERT INTO comunidad (empresa_id, nombre, tipo, sede_id, curso_id, abierta) VALUES (${valores})`;
      await esperaRechazo(tx, com(`'${ANDINA}', 'X', 'sede', NULL, NULL, false`), '23514');
      await esperaRechazo(tx, com(`'${ANDINA}', 'X', 'curso', NULL, NULL, false`), '23514');
      await esperaRechazo(tx, com(`'${ANDINA}', 'X', 'tema', '${LIMA}', NULL, true`), '23514');
      // La sede debe ser de la empresa (FK compuesta).
      await esperaRechazo(
        tx,
        com(`'${ANDINA}', 'X', 'sede', '${SEDE_AREQUIPA}', NULL, false`),
        '23503',
      );
      await acepta(tx, com(`'${ANDINA}', 'Altura', 'curso', NULL, '${CURSO}', false`));
      await esperaRechazo(
        tx,
        `UPDATE comunidad SET estado = 'archivada' WHERE id = '${TEMA}'`,
        '23514',
      );
      // Triggers: miembros, autores, personas y reportantes de la empresa de la comunidad.
      await esperaRechazo(
        tx,
        `INSERT INTO miembro_comunidad (comunidad_id, usuario_id) VALUES ('${TEMA}', '${JOSE}')`,
        '23514',
        /El miembro debe ser de la empresa/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO publicacion (comunidad_id, autor_id, tipo, texto) VALUES ('${AQP.comunidad}', '${JUAN}', 'pregunta', 'Hola')`,
        '23514',
        /El autor debe ser de la empresa/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO comentario (publicacion_id, autor_id, texto) VALUES ('${P_ENCUESTA}', '${JOSE}', 'Hola')`,
        '23514',
        /El autor debe ser de la empresa/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO reaccion (publicacion_id, usuario_id) VALUES ('${P_LIMA}', '${JOSE}')`,
        '23514',
        /La persona debe ser de la empresa/,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO reporte_contenido (publicacion_id, usuario_id, motivo) VALUES ('${P_LIMA}', '${JOSE}', 'spam')`,
        '23514',
        /Quien reporta debe ser de la empresa/,
      );
      expect(AREQUIPA).toBeDefined();
    });
  });

  it('P-133 (#254): puntos positivos, sin duplicar por referencia ni por semana de racha', async () => {
    await enTransaccion(async (tx) => {
      const ref = '00000000-0000-4000-8000-000000262999';
      const ins = (valores: string) =>
        `INSERT INTO registro_puntos (usuario_id, puntos, motivo, referencia_id, semana) VALUES (${valores})`;
      await acepta(tx, ins(`'${JUAN}', 50, 'leccion', '${ref}', NULL`));
      await esperaRechazo(tx, ins(`'${JUAN}', 50, 'leccion', '${ref}', NULL`), '23505');
      await esperaRechazo(tx, ins(`'${JUAN}', 0, 'leccion', '${CURSO}', NULL`), '23514');
      // Racha: sin referencia, con la semana (un lunes) y una vez por semana.
      await acepta(tx, ins(`'${JUAN}', 100, 'racha', NULL, '2026-12-07'`));
      await esperaRechazo(tx, ins(`'${JUAN}', 100, 'racha', NULL, '2026-12-07'`), '23505');
      await esperaRechazo(tx, ins(`'${JUAN}', 100, 'racha', NULL, '2026-12-08'`), '23514');
      await esperaRechazo(tx, ins(`'${JUAN}', 100, 'racha', '${ref}', '2026-12-14'`), '23514');
      await esperaRechazo(tx, ins(`'${JUAN}', 50, 'leccion', NULL, NULL`), '23514');
      await esperaRechazo(tx, ins(`'${JUAN}', 50, 'leccion', '${CURSO}', '2026-12-14'`), '23514');
      // Una insignia una vez por persona.
      await esperaRechazo(
        tx,
        `INSERT INTO insignia_usuario (usuario_id, insignia_id, obtenida_en) SELECT '${JUAN}', id, now() FROM insignia WHERE clave = 'primer_certificado'`,
        '23505',
      );
    });
  });

  it('RN-LEA-01 y P-137 (#258): privacidad aceptada, RUC de 11 dígitos, correo en minúscula, descarte con motivo y conversión con empresa', async () => {
    await enTransaccion(async (tx) => {
      const lead = (campos: string, valores: string) =>
        `INSERT INTO lead (aseguradora_id, empresa_nombre, contacto_nombre, celular, rango_trabajadores, ${campos})
         VALUES ('${FESEGUROS}', 'Minera Nueva S.A.', 'Rosa Huamán', '987111222', '11_50', ${valores})`;
      await esperaRechazo(
        tx,
        lead('email, acepta_privacidad', `'rosa@example.com', false`),
        '23514',
      );
      await esperaRechazo(
        tx,
        lead('email, acepta_privacidad, ruc', `'rosa@example.com', true, '2051234567X'`),
        '23514',
      );
      await esperaRechazo(
        tx,
        lead('email, acepta_privacidad', `'Rosa@Example.com', true`),
        '23514',
      );
      await acepta(tx, lead('email, acepta_privacidad', `'rosa@example.com', true`));
      await esperaRechazo(
        tx,
        `UPDATE lead SET estado = 'descartado' WHERE id = '${LEAD_FESEGUROS}'`,
        '23514',
      );
      await acepta(
        tx,
        `UPDATE lead SET estado = 'descartado', motivo_descarte = 'No califica' WHERE id = '${LEAD_FESEGUROS}'`,
      );
      await esperaRechazo(
        tx,
        `UPDATE lead SET estado = 'convertido' WHERE id = '${LEAD_FESEGUROS}'`,
        '23514',
      );
      await acepta(
        tx,
        `UPDATE lead SET estado = 'convertido', empresa_id = '${AREQUIPA}', motivo_descarte = NULL WHERE id = '${LEAD_FESEGUROS}'`,
      );
    });
  });

  it('P-155 (#319): el correo nuevo en minúscula y de 0 a 3 intentos del código', async () => {
    await enTransaccion(async (tx) => {
      const cambio = (correo: string, intentos: number) =>
        `INSERT INTO cambio_correo (usuario_id, correo_nuevo, otp_hash, otp_expira_en, otp_intentos)
         VALUES ('${JUAN}', '${correo}', 'h', now(), ${intentos})`;
      await esperaRechazo(tx, cambio('Juan@Example.com', 0), '23514');
      await esperaRechazo(tx, cambio('juan@example.com', -1), '23514');
      await esperaRechazo(tx, cambio('juan@example.com', 4), '23514');
      await acepta(tx, cambio('juan@example.com', 0));
    });
  });
});
