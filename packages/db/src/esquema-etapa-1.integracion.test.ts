import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient, type TransaccionPrisma as Tx } from './index.js';

// Migración de la etapa 1 (#164) en PostgreSQL: índices y restricciones de las reglas (RN-PRO-01,
// RN-CUR-01, RN-CUR-08, RN-BAN-01, RN-BAN-05, RN-PRO-09), la FK aseguradora.curso_base_id
// (decisión #16) y los triggers de coherencia entre empresas. Todo corre en transacciones que se
// deshacen. Los identificadores, RUC y códigos son propios de este archivo: las demás pruebas de
// integración corren en paralelo sobre la misma base.

class Deshacer extends Error {}

const FESEGUROS = '00000000-0000-4000-8000-000000164001';
const ANDINA = '00000000-0000-4000-8000-0000001640a1';
const AREQUIPA = '00000000-0000-4000-8000-0000001640a2';
const ROSA = '00000000-0000-4000-8000-000000164101'; // trabajadora de Andina
const JOSE = '00000000-0000-4000-8000-000000164102'; // trabajador de Arequipa
const CATEGORIA = '00000000-0000-4000-8000-000000164c01';
const GENERAL = '00000000-0000-4000-8000-000000164d01'; // curso del catálogo general
const PROPIO_ANDINA = '00000000-0000-4000-8000-000000164d02';
const PROPIO_AREQUIPA = '00000000-0000-4000-8000-000000164d03';
const BANCO_GENERAL = '00000000-0000-4000-8000-000000164e01';
const BANCO_ANDINA = '00000000-0000-4000-8000-000000164e02';

type Codigo = '23503' | '23505' | '23514';

describe('Esquema de la etapa 1 en PostgreSQL (#164)', () => {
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

  async function esperaRechazo(tx: Tx, sql: string, codigo: Codigo): Promise<void> {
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
      '23503': /23503|foreign key|catálogo general|misma empresa/i,
      '23505': /23505|unique constraint/i,
      '23514': /23514|check constraint|violates check|no cambia de empresa/i,
    }[codigo];
    expect(detalle).toMatch(patron);
  }

  async function datos(tx: Tx): Promise<void> {
    await tx.$executeRawUnsafe(`
      INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
      VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20164164161', 'Escuela de Prevención',
              'escuela.etapa1.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa')`);
    await tx.$executeRawUnsafe(`
      INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
        ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20164164162', 'mineria', 'lead', 'activa'),
        ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20164164163', 'construccion', 'emifast', 'activa')`);
    await tx.$executeRawUnsafe(`
      INSERT INTO usuario (id, empresa_id, tipo_documento, nro_documento, nombres, apellido_paterno,
                           debe_cambiar_password, estado, origen)
      VALUES ('${ROSA}', '${ANDINA}', 'dni', '48164001', 'Rosa', 'Quispe', false, 'activo', 'emifast'),
             ('${JOSE}', '${AREQUIPA}', 'dni', '48164002', 'José', 'Mamani', false, 'activo', 'emifast')`);
    await tx.$executeRawUnsafe(
      `INSERT INTO categoria (id, nombre, orden) VALUES ('${CATEGORIA}', 'Prueba T-18 esquema', 90)`,
    );
    await tx.$executeRawUnsafe(`
      INSERT INTO curso (id, empresa_id, categoria_id, codigo, titulo, descripcion, portada_url,
                         duracion_min, nivel, obligatorio, alto_riesgo, estado)
      VALUES
        ('${GENERAL}', NULL, '${CATEGORIA}', 'TQA', 'Curso general de prueba T-18', 'Descripción', '/p.jpg', 60, 'basico', true, false, 'publicado'),
        ('${PROPIO_ANDINA}', '${ANDINA}', '${CATEGORIA}', 'TQB', 'Curso propio de Andina', 'Descripción', '/p.jpg', 60, 'basico', false, false, 'publicado'),
        ('${PROPIO_AREQUIPA}', '${AREQUIPA}', '${CATEGORIA}', 'TQB', 'Curso propio de Arequipa', 'Descripción', '/p.jpg', 60, 'basico', false, false, 'publicado')`);
    await tx.$executeRawUnsafe(`
      INSERT INTO banco_preguntas (id, empresa_id, curso_id, nombre) VALUES
        ('${BANCO_GENERAL}', NULL, '${GENERAL}', 'Banco general'),
        ('${BANCO_ANDINA}', '${ANDINA}', '${PROPIO_ANDINA}', 'Banco de Andina')`);
  }

  const curso = (empresa: string | null, codigo: string, titulo: string) => `
    INSERT INTO curso (empresa_id, categoria_id, codigo, titulo, descripcion, portada_url, duracion_min,
                       nivel, obligatorio, alto_riesgo, estado)
    VALUES (${empresa === null ? 'NULL' : `'${empresa}'`}, '${CATEGORIA}', '${codigo}', '${titulo}',
            'Descripción', '/p.jpg', 30, 'basico', false, false, 'borrador')`;

  const matricula = (estado: string, usuario = ROSA, empresa = ANDINA, cursoId = GENERAL) => `
    INSERT INTO matricula (empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso)
    VALUES ('${empresa}', '${usuario}', '${cursoId}', 'admin', '${estado}', 14.0, 1)`;

  it('existen los índices de las reglas de la etapa 1', async () => {
    const filas = await cliente.$queryRaw<{ nombre: string; definicion: string }[]>`
      SELECT indexname::text AS nombre, indexdef::text AS definicion FROM pg_indexes
      WHERE schemaname = 'public'`;
    const indices = new Map(filas.map((f) => [f.nombre, f.definicion]));
    const esperados: Record<string, RegExp> = {
      matricula_usuario_id_curso_id_abierta_key:
        /UNIQUE INDEX .* \(usuario_id, curso_id\) WHERE \(estado = ANY \(ARRAY\['no_iniciado'::matricula_estado, 'en_curso'::matricula_estado, 'completado'::matricula_estado, 'desaprobado'::matricula_estado\]\)\)$/,
      curso_codigo_key: /UNIQUE INDEX .* \(codigo\) WHERE \(empresa_id IS NULL\)$/,
      curso_empresa_id_codigo_key: /UNIQUE INDEX .* \(empresa_id, codigo\)$/,
      curso_empresa_id_titulo_key: /UNIQUE INDEX .* \(empresa_id, titulo\) NULLS NOT DISTINCT$/,
      banco_preguntas_curso_id_key: /UNIQUE INDEX .* \(curso_id\)$/,
      evaluacion_curso_id_key: /UNIQUE INDEX .* \(curso_id\)$/,
      pregunta_banco_id_enunciado_key:
        /UNIQUE INDEX .* \(banco_id, normalizar_enunciado\(\(enunciado\)::text\)\) WHERE \(eliminado_en IS NULL\)$/,
      progreso_leccion_matricula_id_leccion_id_key: /UNIQUE INDEX .* \(matricula_id, leccion_id\)$/,
      scorm_ejecucion_matricula_id_leccion_id_key: /UNIQUE INDEX .* \(matricula_id, leccion_id\)$/,
      resena_curso_usuario_id_curso_id_key: /UNIQUE INDEX .* \(usuario_id, curso_id\)$/,
      modulo_curso_id_orden_key: /UNIQUE INDEX .* \(curso_id, orden\)$/,
      leccion_material_leccion_id_orden_key: /UNIQUE INDEX .* \(leccion_id, orden\)$/,
      categoria_nombre_key: /UNIQUE INDEX .* \(nombre\)$/,
      recurso_s3_key_key: /UNIQUE INDEX .* \(s3_key\)$/,
      curso_estado_idx: /INDEX .* \(estado\)$/,
      matricula_estado_idx: /INDEX .* \(estado\)$/,
      aseguradora_curso_base_id_idx: /INDEX .* \(curso_base_id\)$/,
    };
    for (const [nombre, patron] of Object.entries(esperados)) {
      expect(indices.get(nombre), nombre).toMatch(patron);
    }
  });

  it('decisión #16: aseguradora.curso_base_id es una FK a curso', async () => {
    const [fk] = await cliente.$queryRaw<{ definicion: string }[]>`
      SELECT pg_get_constraintdef(oid) AS definicion FROM pg_constraint
      WHERE conname = 'aseguradora_curso_base_id_fkey'`;
    expect(fk?.definicion).toMatch(/FOREIGN KEY \(curso_base_id\) REFERENCES curso\(id\)/);
  });

  it('RN-PRO-01: rechaza una segunda matrícula abierta y acepta una nueva junto a una aprobado, vencido o cerrado', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      // Cada estado abierto choca con otro abierto del mismo trabajador y curso.
      for (const abierto of ['no_iniciado', 'en_curso', 'completado', 'desaprobado']) {
        await tx.$executeRawUnsafe('SAVEPOINT estado');
        await tx.$executeRawUnsafe(matricula(abierto));
        for (const otro of ['no_iniciado', 'en_curso', 'completado', 'desaprobado']) {
          await esperaRechazo(tx, matricula(otro), '23505');
        }
        await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT estado');
      }
      // Las cerradas no cuentan: conviven con una abierta (recertificación, decisión #25; baja, #10).
      await tx.$executeRawUnsafe(matricula('aprobado'));
      await tx.$executeRawUnsafe(matricula('vencido'));
      await tx.$executeRawUnsafe(matricula('cerrado'));
      await tx.$executeRawUnsafe(matricula('aprobado'));
      await tx.$executeRawUnsafe(matricula('no_iniciado'));
      await esperaRechazo(tx, matricula('en_curso'), '23505');
      // Otro curso u otro trabajador no chocan.
      await tx.$executeRawUnsafe(matricula('en_curso', ROSA, ANDINA, PROPIO_ANDINA));
      await tx.$executeRawUnsafe(matricula('en_curso', JOSE, AREQUIPA));
      // Pasar a aprobado libera el cupo de la abierta.
      await tx.$executeRawUnsafe(
        `UPDATE matricula SET estado = 'aprobado' WHERE usuario_id = '${ROSA}' AND curso_id = '${GENERAL}' AND estado = 'no_iniciado'`,
      );
      await tx.$executeRawUnsafe(matricula('no_iniciado'));
    });
  });

  it('la matrícula es de la empresa del trabajador y de un curso general o de esa empresa', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      // Empresa distinta de la del usuario: la FK compuesta la rechaza.
      await esperaRechazo(tx, matricula('no_iniciado', ROSA, AREQUIPA), '23503');
      // Curso propio de otra empresa: el trigger lo rechaza.
      await esperaRechazo(
        tx,
        matricula('no_iniciado', ROSA, ANDINA, PROPIO_AREQUIPA),
        '23503',
      );
      await tx.$executeRawUnsafe(matricula('no_iniciado', ROSA, ANDINA, PROPIO_ANDINA));
      await esperaRechazo(
        tx,
        `UPDATE matricula SET curso_id = '${PROPIO_AREQUIPA}' WHERE usuario_id = '${ROSA}'`,
        '23503',
      );
    });
  });

  it('RN-CUR-08: código de 2 a 6 caracteres A-Z0-9, único en el catálogo general y en cada empresa', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      // Más de 6 caracteres ya no cabe en VARCHAR(6).
      for (const malo of ['T', 'tqc', 'TQ-C', 'TQÑ', 'TQ C']) {
        await esperaRechazo(tx, curso(ANDINA, malo, `Curso con código ${malo}`), '23514');
      }
      await esperaRechazo(tx, curso(null, 'TQA', 'Otro curso general'), '23505');
      await esperaRechazo(tx, curso(ANDINA, 'TQB', 'Otro curso de Andina'), '23505');
      // Otra empresa sí puede usar su propio TQC; el mismo código en dos empresas no choca.
      await tx.$executeRawUnsafe(curso(ANDINA, 'TQC', 'Curso C de Andina'));
      await tx.$executeRawUnsafe(curso(AREQUIPA, 'TQC', 'Curso C de Arequipa'));
    });
  });

  it('RN-CUR-01: título único por empresa, también en el catálogo general', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await esperaRechazo(tx, curso(ANDINA, 'TQD', 'Curso propio de Andina'), '23505');
      await esperaRechazo(tx, curso(null, 'TQD', 'Curso general de prueba T-18'), '23505');
      await tx.$executeRawUnsafe(curso(AREQUIPA, 'TQD', 'Curso propio de Andina'));
    });
  });

  it('un curso no cambia de empresa', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await esperaRechazo(
        tx,
        `UPDATE curso SET empresa_id = '${AREQUIPA}' WHERE id = '${PROPIO_ANDINA}'`,
        '23514',
      );
      await esperaRechazo(
        tx,
        `UPDATE curso SET empresa_id = '${ANDINA}' WHERE id = '${GENERAL}'`,
        '23514',
      );
    });
  });

  it('RN-BAN-01: un banco por curso, de la empresa de su curso, y la evaluación usa el banco de su curso', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await esperaRechazo(
        tx,
        `INSERT INTO banco_preguntas (empresa_id, curso_id, nombre) VALUES ('${ANDINA}', '${PROPIO_ANDINA}', 'Segundo banco')`,
        '23505',
      );
      // Una empresa no crea un banco propio para un curso general (decisión #21).
      await tx.$executeRawUnsafe(`DELETE FROM banco_preguntas WHERE id = '${BANCO_GENERAL}'`);
      await esperaRechazo(
        tx,
        `INSERT INTO banco_preguntas (empresa_id, curso_id, nombre) VALUES ('${ANDINA}', '${GENERAL}', 'Banco de Andina para el general')`,
        '23503',
      );
      // El banco de un curso propio no puede quedar sin empresa ni en otra.
      await esperaRechazo(
        tx,
        `INSERT INTO banco_preguntas (empresa_id, curso_id, nombre) VALUES (NULL, '${PROPIO_AREQUIPA}', 'Banco sin empresa')`,
        '23503',
      );
      await esperaRechazo(
        tx,
        `UPDATE banco_preguntas SET empresa_id = '${AREQUIPA}' WHERE id = '${BANCO_ANDINA}'`,
        '23503',
      );

      const evaluacion = (cursoId: string, banco: string) => `
        INSERT INTO evaluacion (curso_id, banco_id, cantidad_sorteo, mostrar_respuestas)
        VALUES ('${cursoId}', '${banco}', 10, true)`;
      await esperaRechazo(tx, evaluacion(PROPIO_AREQUIPA, BANCO_ANDINA), '23503');
      await tx.$executeRawUnsafe(evaluacion(PROPIO_ANDINA, BANCO_ANDINA));
      await esperaRechazo(tx, evaluacion(PROPIO_ANDINA, BANCO_ANDINA), '23505');
      const [valores] = await tx.$queryRawUnsafe<
        { nota_minima: string; intentos_max: number; espera_horas: number }[]
      >(
        `SELECT nota_minima::text, intentos_max, espera_horas FROM evaluacion WHERE curso_id = '${PROPIO_ANDINA}'`,
      );
      // RN-EVA-04 y RN-EVA-05: 14.0, 3 intentos y 24 horas de espera por defecto.
      expect(valores).toEqual({ nota_minima: '14.0', intentos_max: 3, espera_horas: 24 });
    });
  });

  it('RN-BAN-05: enunciado único en el banco sin mayúsculas, tildes ni espacios dobles', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      const pregunta = (banco: string, enunciado: string) => `
        INSERT INTO pregunta (banco_id, tipo, dificultad, enunciado, origen)
        VALUES ('${banco}', 'unica', 'facil', '${enunciado}', 'manual')`;
      await tx.$executeRawUnsafe(pregunta(BANCO_ANDINA, '¿Qué EPP protege la cabeza?'));
      for (const repetido of [
        '¿qué epp protege la cabeza?',
        '¿Que EPP protege   la cabeza?',
        '  ¿QUÉ EPP PROTEGE LA CABEZA?  ',
      ]) {
        await esperaRechazo(tx, pregunta(BANCO_ANDINA, repetido), '23505');
      }
      // En otro banco no choca, y una pregunta eliminada se puede volver a crear.
      await tx.$executeRawUnsafe(pregunta(BANCO_GENERAL, '¿Qué EPP protege la cabeza?'));
      await tx.$executeRawUnsafe(
        `UPDATE pregunta SET eliminado_en = now() WHERE banco_id = '${BANCO_ANDINA}'`,
      );
      await tx.$executeRawUnsafe(pregunta(BANCO_ANDINA, '¿Qué EPP protege la cabeza?'));
      const [normalizado] = await tx.$queryRawUnsafe<{ texto: string }[]>(
        `SELECT normalizar_enunciado('  ¿Qué   EPP  protege la CABEZA? ') AS texto`,
      );
      // unaccent también convierte «¿» en «?»: da igual, se compara siempre normalizado.
      expect(normalizado?.texto).toBe('?que epp protege la cabeza?');
    });
  });

  it('únicos por matrícula y lección, por trabajador y curso, y orden de módulos y materiales', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await tx.$executeRawUnsafe(matricula('en_curso'));
      await tx.$executeRawUnsafe(
        `INSERT INTO modulo (id, curso_id, titulo, orden) VALUES ('00000000-0000-4000-8000-000000164f01', '${GENERAL}', 'Módulo 1', 1)`,
      );
      await esperaRechazo(
        tx,
        `INSERT INTO modulo (curso_id, titulo, orden) VALUES ('${GENERAL}', 'Módulo repetido', 1)`,
        '23505',
      );
      await tx.$executeRawUnsafe(`
        INSERT INTO leccion (id, modulo_id, titulo, tipo, duracion_min, orden, permite_offline, hash_contenido)
        VALUES ('00000000-0000-4000-8000-000000164f02', '00000000-0000-4000-8000-000000164f01',
                'Lección 1', 'texto', 5, 1, false, repeat('a', 64))`);
      await tx.$executeRawUnsafe(`
        INSERT INTO recurso (id, empresa_id, tipo, s3_key, nombre, mime, bytes)
        VALUES ('00000000-0000-4000-8000-000000164f03', NULL, 'pdf', 'pruebas/t18/guia.pdf', 'Guía', 'application/pdf', 100)`);
      const material = `
        INSERT INTO leccion_material (leccion_id, recurso_id, orden, nombre)
        VALUES ('00000000-0000-4000-8000-000000164f02', '00000000-0000-4000-8000-000000164f03', 1, 'Guía')`;
      await tx.$executeRawUnsafe(material);
      await esperaRechazo(tx, material, '23505');

      const porMatricula = (tabla: string, columnas: string, valores: string) => `
        INSERT INTO ${tabla} (matricula_id, leccion_id${columnas})
        SELECT id, '00000000-0000-4000-8000-000000164f02'${valores} FROM matricula WHERE usuario_id = '${ROSA}'`;
      await tx.$executeRawUnsafe(porMatricula('progreso_leccion', ', estado', ", 'en_curso'"));
      await esperaRechazo(tx, porMatricula('progreso_leccion', ', estado', ", 'en_curso'"), '23505');
      await tx.$executeRawUnsafe(porMatricula('scorm_ejecucion', '', ''));
      await esperaRechazo(tx, porMatricula('scorm_ejecucion', '', ''), '23505');

      const resena = (estrellas: number) => `
        INSERT INTO resena_curso (usuario_id, curso_id, estrellas, estado)
        VALUES ('${ROSA}', '${GENERAL}', ${estrellas}, 'publicada')`;
      // RN-PRO-09: de 1 a 5 estrellas y una reseña por trabajador y curso.
      await esperaRechazo(tx, resena(0), '23514');
      await esperaRechazo(tx, resena(6), '23514');
      await tx.$executeRawUnsafe(resena(5));
      await esperaRechazo(tx, resena(4), '23505');
    });
  });

  it('notas de 0 a 20, porcentajes de 0 a 100 y letras A–D (convenciones, sección 2)', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await esperaRechazo(
        tx,
        matricula('en_curso').replace('14.0, 1)', '20.5, 1)'),
        '23514',
      );
      await tx.$executeRawUnsafe(matricula('en_curso'));
      await esperaRechazo(tx, `UPDATE matricula SET avance_pct = 100.01`, '23514');
      await esperaRechazo(tx, `UPDATE matricula SET nota_final = -1`, '23514');
      await tx.$executeRawUnsafe(`UPDATE matricula SET avance_pct = 100, nota_final = 20`);
      await tx.$executeRawUnsafe(`
        INSERT INTO pregunta (id, banco_id, tipo, dificultad, enunciado, origen)
        VALUES ('00000000-0000-4000-8000-000000164f04', '${BANCO_GENERAL}', 'unica', 'facil', 'Pregunta con letras', 'manual')`);
      const alternativa = (letra: string) => `
        INSERT INTO alternativa (pregunta_id, letra, texto, es_correcta)
        VALUES ('00000000-0000-4000-8000-000000164f04', '${letra}', 'Opción ${letra}', false)`;
      await tx.$executeRawUnsafe(alternativa('A'));
      await esperaRechazo(tx, alternativa('A'), '23505');
      await esperaRechazo(tx, alternativa('E'), '23514');
      await esperaRechazo(tx, alternativa('a'), '23514');
    });
  });

  it('decisión #16: el curso base de la aseguradora es del catálogo general', async () => {
    await enTransaccion(async (tx) => {
      await datos(tx);
      await tx.$executeRawUnsafe(
        `UPDATE aseguradora SET curso_base_id = '${GENERAL}' WHERE id = '${FESEGUROS}'`,
      );
      await esperaRechazo(
        tx,
        `UPDATE aseguradora SET curso_base_id = '${PROPIO_ANDINA}' WHERE id = '${FESEGUROS}'`,
        '23503',
      );
      await esperaRechazo(
        tx,
        `UPDATE aseguradora SET curso_base_id = gen_random_uuid() WHERE id = '${FESEGUROS}'`,
        '23503',
      );
      // Mientras sea el curso base, el curso no se borra (ON DELETE RESTRICT).
      await tx.$executeRawUnsafe(`DELETE FROM banco_preguntas WHERE curso_id = '${GENERAL}'`);
      await esperaRechazo(tx, `DELETE FROM curso WHERE id = '${GENERAL}'`, '23503');
    });
  });
});
