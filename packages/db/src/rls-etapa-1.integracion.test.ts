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
import { TABLAS_ETAPA_1 } from './pruebas/especificacion.js';

// Row Level Security de las tablas de la etapa 1 (#164, #52): RN-SEG-08 y CP-SEG-09 (otra empresa no
// lee ni escribe), decisión #21 (el catálogo general se lee desde cualquier empresa y solo lo escribe
// el superadmin) y #142 (novit_api las usa por herencia de novit_app). Los datos se crean como dueño
// de las tablas y se consultan con novit_app; todo se deshace al terminar.

class Deshacer extends Error {}

/** Todos los id de este archivo empiezan igual, para contar solo lo propio (otras pruebas corren en paralelo). */
const PREFIJO = '00000000-0000-4000-8000-000000165';
const id = (n: number): string => `${PREFIJO}${n.toString().padStart(3, '0')}`;

const FESEGUROS = id(1);
const SUR = id(2);
const ANDINA = id(10);
const AREQUIPA = id(20);
const MINERA_SUR = id(30);
const ROSA = id(11); // trabajadora de Andina
const CARLOS = id(12); // admin de Andina
const JOSE = id(21); // trabajador de Arequipa
const ADMIN_FESEGUROS = id(3);
const CATEGORIA = id(4);

/** Ids de cada bloque de contenido: el catálogo general (base 100) y cada empresa (200, 300, 400). */
const bloque = (base: number) => ({
  curso: id(base + 1),
  modulo: id(base + 2),
  leccion: id(base + 3),
  recurso: id(base + 4),
  material: id(base + 5),
  subtitulo: id(base + 6),
  paquete: id(base + 7),
  banco: id(base + 8),
  pregunta: id(base + 9),
  alternativa: id(base + 10),
  evaluacion: id(base + 11),
  importacion: id(base + 12),
  fila: id(base + 13),
});
const GENERAL = bloque(100);
const DE_ANDINA = bloque(200);
const DE_AREQUIPA = bloque(300);
const DE_MINERA_SUR = bloque(400);

const ctxAndina: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: CARLOS };
const ctxRosa: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: ROSA };
const ctxArequipa: ContextoRls = { nivel: 'empresa', empresaId: AREQUIPA, usuarioId: JOSE };
const ctxFeSeguros: ContextoRls = {
  nivel: 'aseguradora',
  aseguradoraId: FESEGUROS,
  usuarioId: ADMIN_FESEGUROS,
};

const RLS = /42501|row-level security/i;
/** Un trigger que no encuentra el curso (oculto por la RLS) también rechaza la fila. */
const RLS_O_EMPRESA = /42501|row-level security|23503|catálogo general|misma empresa/i;

async function contenido(
  tx: Tx,
  empresa: string | null,
  b: ReturnType<typeof bloque>,
  codigo: string,
  autor: string,
): Promise<void> {
  const e = empresa === null ? 'NULL' : `'${empresa}'`;
  await tx.$executeRawUnsafe(`
    INSERT INTO curso (id, empresa_id, categoria_id, codigo, titulo, descripcion, portada_url,
                       duracion_min, nivel, obligatorio, alto_riesgo, estado)
    VALUES ('${b.curso}', ${e}, '${CATEGORIA}', '${codigo}', 'Curso ${codigo} de prueba RLS',
            'Descripción', '/p.jpg', 30, 'basico', false, false, 'publicado')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO recurso (id, empresa_id, tipo, s3_key, nombre, mime, bytes, duracion_seg)
    VALUES ('${b.recurso}', ${e}, 'video', 'pruebas/rls165/${b.curso}.mp4', 'Video', 'video/mp4', 10, 60)`);
  await tx.$executeRawUnsafe(
    `INSERT INTO modulo (id, curso_id, titulo, orden) VALUES ('${b.modulo}', '${b.curso}', 'Módulo', 1)`,
  );
  await tx.$executeRawUnsafe(`
    INSERT INTO leccion (id, modulo_id, titulo, tipo, duracion_min, orden, recurso_id, permite_offline, hash_contenido)
    VALUES ('${b.leccion}', '${b.modulo}', 'Lección', 'video', 5, 1, '${b.recurso}', true, repeat('b', 64))`);
  await tx.$executeRawUnsafe(`
    INSERT INTO leccion_material (id, leccion_id, recurso_id, orden, nombre)
    VALUES ('${b.material}', '${b.leccion}', '${b.recurso}', 1, 'Material')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO subtitulo (id, recurso_id, idioma, vtt_key)
    VALUES ('${b.subtitulo}', '${b.recurso}', 'es', 'pruebas/rls165/${b.curso}.vtt')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO paquete_scorm (id, recurso_id, version_scorm, punto_entrada, estado)
    VALUES ('${b.paquete}', '${b.recurso}', '1.2', 'index.html', 'listo')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO banco_preguntas (id, empresa_id, curso_id, nombre)
    VALUES ('${b.banco}', ${e}, '${b.curso}', 'Banco ${codigo}')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO importacion_banco (id, banco_id, usuario_id, archivo_key, estado, politica_repetidas)
    VALUES ('${b.importacion}', '${b.banco}', '${autor}', 'pruebas/rls165/${b.curso}.xlsx', 'importada', 'omitir')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO importacion_fila (id, importacion_id, nro_fila, datos, estado)
    VALUES ('${b.fila}', '${b.importacion}', 2, '{}', 'valida')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO pregunta (id, banco_id, tipo, dificultad, enunciado, origen, importacion_id)
    VALUES ('${b.pregunta}', '${b.banco}', 'verdadero_falso', 'facil', 'Pregunta ${codigo}', 'importacion', '${b.importacion}')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO alternativa (id, pregunta_id, letra, texto, es_correcta)
    VALUES ('${b.alternativa}', '${b.pregunta}', 'A', 'Verdadero', true)`);
  await tx.$executeRawUnsafe(`
    INSERT INTO evaluacion (id, curso_id, banco_id, cantidad_sorteo, mostrar_respuestas)
    VALUES ('${b.evaluacion}', '${b.curso}', '${b.banco}', 5, true)`);
}

/** Matrícula del trabajador en un curso, con progreso, ejecución SCORM, intento, respuesta y nota. */
async function cursada(
  tx: Tx,
  base: number,
  empresa: string,
  usuario: string,
  b: ReturnType<typeof bloque>,
): Promise<void> {
  const [matricula, progreso, ejecucion, intento, respuesta, nota, resena] = [
    0, 1, 2, 3, 4, 5, 6,
  ].map((n) => id(base + n));
  await tx.$executeRawUnsafe(`
    INSERT INTO matricula (id, empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso)
    VALUES ('${matricula}', '${empresa}', '${usuario}', '${b.curso}', 'admin', 'completado', 14.0, 1)`);
  await tx.$executeRawUnsafe(`
    INSERT INTO progreso_leccion (id, matricula_id, leccion_id, estado, pct_visto)
    VALUES ('${progreso}', '${matricula}', '${b.leccion}', 'completada', 100)`);
  await tx.$executeRawUnsafe(`
    INSERT INTO scorm_ejecucion (id, matricula_id, leccion_id, completion_status)
    VALUES ('${ejecucion}', '${matricula}', '${b.leccion}', 'completed')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO intento (id, evaluacion_id, matricula_id, nro, preguntas_sorteadas, estado, iniciado_en, enviado_en, nota, aprobado)
    VALUES ('${intento}', '${b.evaluacion}', '${matricula}', 1, '[]', 'enviado', now(), now(), 12, false)`);
  await tx.$executeRawUnsafe(`
    INSERT INTO respuesta_intento (id, intento_id, pregunta_id, alternativas_marcadas, correcta)
    VALUES ('${respuesta}', '${intento}', '${b.pregunta}', ARRAY['${b.alternativa}']::uuid[], true)`);
  await tx.$executeRawUnsafe(`
    INSERT INTO nota_personal (id, usuario_id, leccion_id, segundo, texto)
    VALUES ('${nota}', '${usuario}', '${b.leccion}', 30, 'Revisar el arnés antes de subir')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO resena_curso (id, usuario_id, curso_id, estrellas, comentario, estado)
    VALUES ('${resena}', '${usuario}', '${b.curso}', 5, 'Muy útil', 'publicada')`);
}

async function datos(tx: Tx): Promise<void> {
  await tx.$executeRawUnsafe(`
    INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
    VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20165165161', 'Escuela de Prevención',
            'escuela.rls165.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa'),
           ('${SUR}', 'Seguros del Sur S.A.', '20165165162', 'Prevención Sur',
            'sur.rls165.prueba.pe', 'https://prueba.pe/sur.png', '#1F6F8B', 'activa')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
      ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20165165163', 'mineria', 'lead', 'activa'),
      ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20165165164', 'construccion', 'emifast', 'activa'),
      ('${MINERA_SUR}', '${SUR}', 'Minera del Sur S.A.', '20165165165', 'mineria', 'manual', 'activa')`);
  await tx.$executeRawUnsafe(`
    INSERT INTO usuario (id, empresa_id, aseguradora_id, tipo_documento, nro_documento, nombres,
                         apellido_paterno, debe_cambiar_password, estado, origen)
    VALUES
      ('${ROSA}', '${ANDINA}', NULL, 'dni', '48165001', 'Rosa', 'Quispe', false, 'activo', 'emifast'),
      ('${CARLOS}', '${ANDINA}', NULL, 'dni', '48165002', 'Carlos', 'Huamán', false, 'activo', 'manual'),
      ('${JOSE}', '${AREQUIPA}', NULL, 'dni', '48165003', 'José', 'Mamani', false, 'activo', 'emifast'),
      ('${id(31)}', '${MINERA_SUR}', NULL, 'dni', '48165004', 'Lucía', 'Condori', false, 'activo', 'manual'),
      ('${ADMIN_FESEGUROS}', NULL, '${FESEGUROS}', 'dni', '48165005', 'Ana', 'Torres', false, 'activo', 'manual'),
      ('${id(5)}', NULL, NULL, 'dni', '48165006', 'Jorge', 'Salas', false, 'activo', 'manual')`);
  await tx.$executeRawUnsafe(
    `INSERT INTO categoria (id, nombre, orden) VALUES ('${CATEGORIA}', 'Prueba T-18 RLS', 91)`,
  );
  await contenido(tx, null, GENERAL, 'RQG', id(5));
  await contenido(tx, ANDINA, DE_ANDINA, 'RQA', CARLOS);
  await contenido(tx, AREQUIPA, DE_AREQUIPA, 'RQA', JOSE);
  await contenido(tx, MINERA_SUR, DE_MINERA_SUR, 'RQA', id(31));
  // Cada trabajador cursa el curso general y el propio de su empresa.
  await cursada(tx, 500, ANDINA, ROSA, GENERAL);
  await cursada(tx, 510, ANDINA, ROSA, DE_ANDINA);
  await cursada(tx, 520, AREQUIPA, JOSE, GENERAL);
  await cursada(tx, 530, AREQUIPA, JOSE, DE_AREQUIPA);
  await cursada(tx, 540, MINERA_SUR, id(31), GENERAL);
}

describe('Row Level Security de la etapa 1 (#164)', () => {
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

  /** Filas propias de este archivo que ve el rol actual en cada tabla de la etapa 1. */
  async function conteos(tx: Tx): Promise<Record<string, number>> {
    const resultado: Record<string, number> = {};
    for (const tabla of TABLAS_ETAPA_1) {
      const [fila] = await tx.$queryRawUnsafe<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM ${tabla} WHERE id::text LIKE '${PREFIJO}%'`,
      );
      resultado[tabla] = fila?.total ?? -1;
    }
    return resultado;
  }

  const ids = async (tx: Tx, sql: string): Promise<string[]> =>
    (await tx.$queryRawUnsafe<{ id: string }[]>(sql)).map((f) => f.id).sort();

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
    const detalle = JSON.stringify(error, Object.getOwnPropertyNames(error)) + String(error);
    // Con el detalle en el mensaje: el reporte de CI recorta el valor recibido.
    expect(detalle, `${sql}\n${detalle}`).toMatch(patron);
  }

  /** Una sentencia que la RLS filtra no falla: no afecta ninguna fila. */
  async function noAfecta(tx: Tx, sql: string): Promise<void> {
    expect(await tx.$executeRawUnsafe(sql), sql).toBe(0);
  }

  it('RN-SEG-08: RLS activa en cada tabla de la etapa 1, con permisos para novit_app y novit_api (#142)', async () => {
    const tablas = await cliente.$queryRaw<{ tabla: string; rls: boolean; politicas: number }[]>`
      SELECT c.relname::text AS tabla, c.relrowsecurity AS rls,
             (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND c.relname = ANY(${[...TABLAS_ETAPA_1]}::text[])`;
    expect(tablas.map((t) => t.tabla).sort()).toEqual([...TABLAS_ETAPA_1].sort());
    expect(tablas.filter((t) => !t.rls || t.politicas === 0)).toEqual([]);

    for (const rol of [ROL_APP, ROL_API]) {
      const sinPermiso = await cliente.$queryRaw<{ tabla: string }[]>`
        SELECT t AS tabla FROM unnest(${[...TABLAS_ETAPA_1]}::text[]) AS t
        WHERE NOT (has_table_privilege(${rol}, t, 'SELECT') AND has_table_privilege(${rol}, t, 'INSERT')
                   AND has_table_privilege(${rol}, t, 'UPDATE') AND has_table_privilege(${rol}, t, 'DELETE'))`;
      expect(sinPermiso, rol).toEqual([]);
    }
  });

  it('RN-SEG-08: sin contexto el rol de la app no ve ni escribe nada de la etapa 1 (falla cerrado)', async () => {
    await enTransaccion(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      const vacio = Object.fromEntries(TABLAS_ETAPA_1.map((t) => [t, 0]));
      expect(await conteos(tx)).toEqual(vacio);
      await esperaRechazo(
        tx,
        `INSERT INTO categoria (nombre, orden) VALUES ('Prueba T-18 sin contexto', 99)`,
      );
      await tx.$executeRawUnsafe('RESET ROLE');
    });
  });

  it('CP-SEG-09: Empresa Andina ve el catálogo general y lo suyo, nunca lo de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxAndina, async () => {
        expect(
          await ids(tx, `SELECT id::text FROM curso WHERE id::text LIKE '${PREFIJO}%'`),
        ).toEqual([GENERAL.curso, DE_ANDINA.curso].sort());
        // Ni buscándolo por su id aparece el curso de Arequipa ni su contenido.
        expect(
          await ids(tx, `SELECT id::text FROM curso WHERE id = '${DE_AREQUIPA.curso}'`),
        ).toEqual([]);
        expect(
          await ids(tx, `SELECT id::text FROM pregunta WHERE id = '${DE_AREQUIPA.pregunta}'`),
        ).toEqual([]);
        expect(await conteos(tx)).toEqual({
          categoria: 1,
          // Catálogo general + lo propio de Andina.
          curso: 2,
          modulo: 2,
          leccion: 2,
          leccion_material: 2,
          recurso: 2,
          subtitulo: 2,
          paquete_scorm: 2,
          banco_preguntas: 2,
          pregunta: 2,
          alternativa: 2,
          evaluacion: 2,
          // Las importaciones son de quien puede escribir en el banco: el general es de NOVIT.
          importacion_banco: 1,
          importacion_fila: 1,
          // Solo las matrículas de Rosa (curso general y propio), con lo que cuelga de ellas.
          matricula: 2,
          progreso_leccion: 2,
          scorm_ejecucion: 2,
          intento: 2,
          respuesta_intento: 2,
          resena_curso: 2,
          // Las notas personales son privadas: Carlos (admin) no ve las de Rosa.
          nota_personal: 0,
        });
      });
      // Rosa sí ve sus propias notas.
      await como(tx, ctxRosa, async () => {
        expect(
          await ids(tx, `SELECT id::text FROM nota_personal WHERE id::text LIKE '${PREFIJO}%'`),
        ).toEqual([id(505), id(515)].sort());
      });
    });
  });

  it('decisión #21: el catálogo general se lee desde cualquier empresa y desde la aseguradora', async () => {
    await enTransaccion(async (tx) => {
      for (const contexto of [ctxAndina, ctxArequipa, ctxFeSeguros]) {
        await como(tx, contexto, async () => {
          for (const [tabla, fila] of [
            ['curso', GENERAL.curso],
            ['modulo', GENERAL.modulo],
            ['leccion', GENERAL.leccion],
            ['recurso', GENERAL.recurso],
            ['banco_preguntas', GENERAL.banco],
            ['pregunta', GENERAL.pregunta],
            ['alternativa', GENERAL.alternativa],
            ['evaluacion', GENERAL.evaluacion],
          ] as const) {
            expect(
              await ids(tx, `SELECT id::text FROM ${tabla} WHERE id = '${fila}'`),
              tabla,
            ).toEqual([fila]);
          }
        });
      }
      // La aseguradora ve los cursos y matrículas de sus empresas, no los de otra aseguradora.
      await como(tx, ctxFeSeguros, async () => {
        expect(
          await ids(tx, `SELECT id::text FROM curso WHERE id::text LIKE '${PREFIJO}%'`),
        ).toEqual([GENERAL.curso, DE_ANDINA.curso, DE_AREQUIPA.curso].sort());
        expect(
          await ids(tx, `SELECT id::text FROM matricula WHERE id::text LIKE '${PREFIJO}%'`),
        ).toEqual([id(500), id(510), id(520), id(530)].sort());
      });
    });
  });

  it('CP-SEG-09: Empresa Andina no crea, modifica ni borra datos de otra empresa', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxAndina, async () => {
        await esperaRechazo(
          tx,
          `INSERT INTO curso (empresa_id, categoria_id, codigo, titulo, descripcion, portada_url, duracion_min, nivel, obligatorio, alto_riesgo, estado)
           VALUES ('${AREQUIPA}', '${CATEGORIA}', 'RQX', 'Curso ajeno', 'D', '/p.jpg', 10, 'basico', false, false, 'borrador')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO modulo (curso_id, titulo, orden) VALUES ('${DE_AREQUIPA.curso}', 'Módulo ajeno', 2)`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO pregunta (banco_id, tipo, dificultad, enunciado, origen)
           VALUES ('${DE_AREQUIPA.banco}', 'unica', 'facil', 'Pregunta ajena', 'manual')`,
        );
        // Matricular a un trabajador de otra empresa, o a uno propio en un curso ajeno.
        await esperaRechazo(
          tx,
          `INSERT INTO matricula (empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso)
           VALUES ('${AREQUIPA}', '${JOSE}', '${GENERAL.curso}', 'admin', 'no_iniciado', 14.0, 1)`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO matricula (empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso)
           VALUES ('${ANDINA}', '${CARLOS}', '${DE_AREQUIPA.curso}', 'admin', 'no_iniciado', 14.0, 1)`,
          RLS_O_EMPRESA,
        );
        // Progreso o intentos en una matrícula ajena, o en una lección ajena.
        await esperaRechazo(
          tx,
          `INSERT INTO progreso_leccion (matricula_id, leccion_id, estado) VALUES ('${id(520)}', '${GENERAL.leccion}', 'en_curso')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO scorm_ejecucion (matricula_id, leccion_id) VALUES ('${id(500)}', '${DE_AREQUIPA.leccion}')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO intento (evaluacion_id, matricula_id, nro, preguntas_sorteadas, estado, iniciado_en)
           VALUES ('${DE_AREQUIPA.evaluacion}', '${id(510)}', 2, '[]', 'en_curso', now())`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO nota_personal (usuario_id, leccion_id, texto) VALUES ('${CARLOS}', '${DE_AREQUIPA.leccion}', 'x')`,
        );
        // Lo ajeno no se modifica ni se borra: la RLS no lo encuentra.
        await noAfecta(
          tx,
          `UPDATE curso SET titulo = 'Cambiado' WHERE id = '${DE_AREQUIPA.curso}'`,
        );
        await noAfecta(tx, `UPDATE matricula SET avance_pct = 100 WHERE id = '${id(520)}'`);
        await noAfecta(tx, `UPDATE intento SET nota = 20 WHERE id = '${id(523)}'`);
        await noAfecta(tx, `DELETE FROM respuesta_intento WHERE id = '${id(524)}'`);
        await noAfecta(tx, `DELETE FROM resena_curso WHERE id = '${id(526)}'`);
        await noAfecta(tx, `UPDATE nota_personal SET texto = 'x' WHERE id = '${id(505)}'`);
        // Lo propio sí.
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE curso SET titulo = 'Curso RQA actualizado' WHERE id = '${DE_ANDINA.curso}'`,
          ),
        ).toBe(1);
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE matricula SET avance_pct = 100 WHERE id = '${id(510)}'`,
          ),
        ).toBe(1);
      });
      // Arequipa sigue intacta.
      const [ajeno] = await tx.$queryRawUnsafe<{ titulo: string }[]>(
        `SELECT titulo FROM curso WHERE id = '${DE_AREQUIPA.curso}'`,
      );
      expect(ajeno?.titulo).toBe('Curso RQA de prueba RLS');
    });
  });

  it('decisión #21: una empresa no modifica el catálogo general, su banco ni su evaluación; el superadmin sí', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxAndina, async () => {
        await esperaRechazo(
          tx,
          `INSERT INTO curso (empresa_id, categoria_id, codigo, titulo, descripcion, portada_url, duracion_min, nivel, obligatorio, alto_riesgo, estado)
           VALUES (NULL, '${CATEGORIA}', 'RQY', 'Curso general falso', 'D', '/p.jpg', 10, 'basico', false, false, 'borrador')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO pregunta (banco_id, tipo, dificultad, enunciado, origen)
           VALUES ('${GENERAL.banco}', 'unica', 'facil', 'Pregunta agregada por una empresa', 'manual')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO modulo (curso_id, titulo, orden) VALUES ('${GENERAL.curso}', 'Módulo agregado', 2)`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO banco_preguntas (empresa_id, curso_id, nombre) VALUES ('${ANDINA}', '${GENERAL.curso}', 'Banco propio del general')`,
          RLS_O_EMPRESA,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO categoria (nombre, orden) VALUES ('Prueba T-18 categoría de empresa', 98)`,
        );
        for (const sql of [
          `UPDATE curso SET titulo = 'Cambiado' WHERE id = '${GENERAL.curso}'`,
          `UPDATE evaluacion SET cantidad_sorteo = 6 WHERE id = '${GENERAL.evaluacion}'`,
          `UPDATE pregunta SET enunciado = 'Cambiada' WHERE id = '${GENERAL.pregunta}'`,
          `UPDATE alternativa SET es_correcta = false WHERE id = '${GENERAL.alternativa}'`,
          `UPDATE leccion SET titulo = 'Cambiada' WHERE id = '${GENERAL.leccion}'`,
          `UPDATE recurso SET nombre = 'Cambiado' WHERE id = '${GENERAL.recurso}'`,
          `UPDATE categoria SET orden = 1 WHERE id = '${CATEGORIA}'`,
          `DELETE FROM leccion_material WHERE id = '${GENERAL.material}'`,
          `DELETE FROM subtitulo WHERE id = '${GENERAL.subtitulo}'`,
        ]) {
          await noAfecta(tx, sql);
        }
        // Sí matricula a su trabajador en un curso general.
        await tx.$executeRawUnsafe(
          `INSERT INTO matricula (empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso)
           VALUES ('${ANDINA}', '${CARLOS}', '${GENERAL.curso}', 'admin', 'no_iniciado', 14.0, 1)`,
        );
      });
      await como(tx, { ...CONTEXTO_SISTEMA, usuarioId: id(5) }, async () => {
        expect(
          await tx.$executeRawUnsafe(
            `UPDATE evaluacion SET cantidad_sorteo = 6 WHERE id = '${GENERAL.evaluacion}'`,
          ),
        ).toBe(1);
        await tx.$executeRawUnsafe(`
          INSERT INTO pregunta (banco_id, tipo, dificultad, enunciado, origen)
          VALUES ('${GENERAL.banco}', 'unica', 'facil', 'Pregunta agregada por NOVIT', 'manual')`);
        await tx.$executeRawUnsafe(
          `INSERT INTO categoria (nombre, orden) VALUES ('Prueba T-18 categoría de NOVIT', 97)`,
        );
      });
    });
  });
});
