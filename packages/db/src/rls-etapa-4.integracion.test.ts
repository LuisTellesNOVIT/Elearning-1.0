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
import { TABLAS_ETAPA_4 } from './pruebas/especificacion.js';
import {
  ADMIN_FESEGUROS,
  ADMIN_SUR,
  ANA,
  ANDINA,
  AQP,
  AREQUIPA,
  ARCHIVADA,
  CAMBIO_JUAN,
  CAMBIO_PEDRO,
  CARLOS,
  CERRADA,
  C_ENCUESTA,
  C_MINERA,
  datosEtapa4,
  EMIFAST_FESEGUROS,
  FESEGUROS,
  INSIGNIA_JUAN,
  JOSE,
  JUAN,
  LEAD_FESEGUROS,
  LEAD_SUR,
  LIMA,
  MARTA,
  MINERA,
  NOTA_FESEGUROS,
  P_ANUNCIO,
  P_ARCHIVADA,
  P_ENCUESTA,
  P_EVENTO,
  P_LIMA,
  P_MINERA,
  PEDRO,
  PREFIJO,
  R_ENCUESTA,
  R_LIMA,
  R_MINERA,
  ROSA,
  SEDE_LIMA,
  SEDE_MINERA,
  SUPERADMIN,
  SUR,
  TEMA,
  id,
} from './pruebas/datos-etapa-4.js';

// Row Level Security de las tablas de la etapa 4 (T-33, #262, #52): RN-SEG-08 y CP-SEG-09 (otra empresa
// no lee ni escribe comunidades ni puntos), la lectura por membresía de trabajadores y supervisores
// (decisión #112), la sede del supervisor (P-158, #322), los reportes que ve quien modera (decisión
// #113), los logros solo de la propia persona (RN-LOG-08) con el ranking agregado (RN-COM-10), los
// leads por aseguradora con el camino público que solo inserta (RN-LEA-01, RN-LEA-02), el cambio de
// correo solo de su dueño (P-155, #319) y #142 (novit_api las usa por herencia). Los datos se crean
// como dueño y se consultan con novit_app; todo se deshace al terminar.

class Deshacer extends Error {}

const ctxCarlos: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: CARLOS };
const ctxJuan: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: JUAN, propio: true };
const ctxAna: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, usuarioId: ANA, propio: true };
const ctxPedro: ContextoRls = {
  nivel: 'empresa',
  empresaId: ANDINA,
  usuarioId: PEDRO,
  propio: true,
};
// P-158: Rosa trabaja en Planta Lima (usuario.sede_id) y supervisa Unidad Minera Sur (usuario_rol).
const ctxRosa: ContextoRls = {
  nivel: 'empresa',
  empresaId: ANDINA,
  usuarioId: ROSA,
  sedes: [MINERA],
};
const ctxJose: ContextoRls = {
  nivel: 'empresa',
  empresaId: AREQUIPA,
  usuarioId: JOSE,
  propio: true,
};
const ctxAdminArequipa: ContextoRls = { nivel: 'empresa', empresaId: AREQUIPA, usuarioId: JOSE };
const ctxFeSeguros: ContextoRls = {
  nivel: 'aseguradora',
  aseguradoraId: FESEGUROS,
  usuarioId: ADMIN_FESEGUROS,
};
const ctxSur: ContextoRls = { nivel: 'aseguradora', aseguradoraId: SUR, usuarioId: ADMIN_SUR };
const ctxEmifast: ContextoRls = {
  nivel: 'aseguradora',
  aseguradoraId: FESEGUROS,
  integracionId: EMIFAST_FESEGUROS,
};
const ctxPublicoAndina: ContextoRls = { nivel: 'empresa', empresaId: ANDINA, publico: true };
const ctxSuperadmin: ContextoRls = { ...CONTEXTO_SISTEMA, usuarioId: SUPERADMIN };

const RLS = /42501|row-level security/i;
const SIN_PRIVILEGIO = /42501|permission denied/i;
// Donde no ve la comunidad, el trigger de coherencia (que corre con la RLS de quien inserta) la
// rechaza antes que la política: cualquiera de los dos rechazos vale.
const RECHAZO = /42501|row-level security|23514/i;

describe('Row Level Security de la etapa 4 (T-33, #262)', { timeout: 60_000 }, () => {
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
    // Si no es Deshacer, la prueba falló: se muestra el error real.
    if (!(fin instanceof Deshacer)) throw fin;
  }

  async function como<T>(tx: Tx, contexto: ContextoRls, consulta: () => Promise<T>): Promise<T> {
    await aplicarAlcance(tx, contexto);
    try {
      return await consulta();
    } finally {
      await tx.$executeRawUnsafe('RESET ROLE');
    }
  }

  const ids = async (tx: Tx, sql: string): Promise<string[]> =>
    (await tx.$queryRawUnsafe<{ id: string }[]>(sql)).map((f) => f.id).sort();

  const propios = (tabla: string) =>
    `SELECT id::text FROM ${tabla} WHERE id::text LIKE '${PREFIJO}%'`;

  const conteo = async (tx: Tx, sql: string): Promise<number> => {
    const [fila] = await tx.$queryRawUnsafe<{ total: number }[]>(
      `SELECT count(*)::int AS total FROM (${sql}) t`,
    );
    return fila?.total ?? -1;
  };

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

  /** Filas que cambia una sentencia (0 = la RLS la filtró en silencio). */
  const cambia = (tx: Tx, sql: string): Promise<number> => tx.$executeRawUnsafe(sql);

  it('RN-SEG-08: RLS activa con políticas en las 15 tablas de la etapa 4, y novit_api las usa por herencia (#142)', async () => {
    const tablas = await cliente.$queryRaw<{ tabla: string; rls: boolean; politicas: number }[]>`
      SELECT c.relname::text AS tabla, c.relrowsecurity AS rls,
             (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND c.relname = ANY(${[...TABLAS_ETAPA_4]}::text[])`;
    expect(tablas.map((t) => t.tabla).sort()).toEqual([...TABLAS_ETAPA_4].sort());
    expect(tablas.filter((t) => !t.rls || t.politicas === 0)).toEqual([]);
    const sinLectura = await cliente.$queryRaw<{ tabla: string }[]>`
      SELECT t AS tabla FROM unnest(${[...TABLAS_ETAPA_4]}::text[]) AS t
      WHERE NOT has_table_privilege(${ROL_API}, t, 'SELECT')`;
    expect(sinLectura).toEqual([]);
  });

  it('P-133 y P-137: el libro de puntos, las insignias obtenidas y las notas del lead son solo de inserción; el catálogo, de lectura', async () => {
    const privilegios = await cliente.$queryRaw<{ tabla: string; privilegio: string }[]>`
      SELECT table_name::text AS tabla, privilege_type::text AS privilegio
      FROM information_schema.role_table_grants
      WHERE grantee = ${ROL_APP}
        AND table_name IN ('insignia', 'insignia_usuario', 'registro_puntos', 'lead_nota', 'comunidad', 'publicacion', 'comentario')
      ORDER BY 1, 2`;
    const de = (t: string) => privilegios.filter((p) => p.tabla === t).map((p) => p.privilegio);
    expect(de('insignia')).toEqual(['SELECT']);
    expect(de('insignia_usuario')).toEqual(['INSERT', 'SELECT']);
    expect(de('registro_puntos')).toEqual(['INSERT', 'SELECT']);
    expect(de('lead_nota')).toEqual(['INSERT', 'SELECT']);
    // Borrado lógico (03): las comunidades se archivan y el contenido se marca eliminado.
    for (const t of ['comunidad', 'publicacion', 'comentario'])
      expect(de(t), t).toEqual(['INSERT', 'SELECT', 'UPDATE']);
  });

  it('RN-SEG-08: sin contexto el rol de la app no ve ninguna fila de la etapa 4, ni el catálogo de insignias', async () => {
    await enTransaccion(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      for (const tabla of TABLAS_ETAPA_4) {
        expect(await conteo(tx, `SELECT 1 FROM ${tabla}`), tabla).toBe(0);
      }
      await tx.$executeRawUnsafe('RESET ROLE');
    });
  });

  it('CP-SEG-09: otra empresa no lee ni escribe comunidades, su contenido ni puntos', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxAdminArequipa, async () => {
        expect(await ids(tx, propios('comunidad'))).toEqual([AQP.comunidad]);
        for (const tabla of [
          'miembro_comunidad',
          'publicacion',
          'comentario',
          'reaccion',
          'voto_encuesta',
          'asistencia_evento',
          'lectura_anuncio',
        ]) {
          const filas = await ids(tx, propios(tabla));
          expect(
            filas.every((f) => f >= AQP.comunidad),
            tabla,
          ).toBe(true);
          expect(filas.length, tabla).toBeGreaterThan(0);
        }
        expect(await conteo(tx, `SELECT 1 FROM comunidad WHERE empresa_id = '${ANDINA}'`)).toBe(0);
        await esperaRechazo(
          tx,
          `INSERT INTO comunidad (empresa_id, nombre, tipo, abierta) VALUES ('${ANDINA}', 'Intrusa', 'tema', true)`,
        );
        expect(await cambia(tx, `UPDATE comunidad SET nombre = 'X' WHERE id = '${TEMA}'`)).toBe(0);
        await esperaRechazo(
          tx,
          `INSERT INTO publicacion (comunidad_id, autor_id, tipo, texto) VALUES ('${TEMA}', '${JOSE}', 'pregunta', 'Hola')`,
          RECHAZO,
        );
        // Puntos (RN-LOG-08): ni los de Andina ni los de otra persona de Arequipa.
        expect(
          await conteo(tx, `SELECT 1 FROM registro_puntos WHERE usuario_id = '${PEDRO}'`),
        ).toBe(0);
        await esperaRechazo(
          tx,
          `INSERT INTO registro_puntos (usuario_id, puntos, motivo, referencia_id) VALUES ('${PEDRO}', 15, 'comunidad', '${id(900)}')`,
        );
      });
      // La aseguradora y el camino público no ven comunidades.
      for (const ctx of [ctxFeSeguros, ctxPublicoAndina]) {
        await como(tx, ctx, async () => {
          expect(await conteo(tx, propios('comunidad'))).toBe(0);
          expect(await conteo(tx, propios('publicacion'))).toBe(0);
        });
      }
    });
  });

  it('decisión #112: el admin de la empresa ve todas sus comunidades, también las archivadas, y es el único que las crea', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxCarlos, async () => {
        expect(await ids(tx, propios('comunidad'))).toEqual(
          [TEMA, SEDE_LIMA, SEDE_MINERA, ARCHIVADA, CERRADA].sort(),
        );
        expect(
          await ids(tx, `${propios('publicacion')} AND comunidad_id = '${ARCHIVADA}'`),
        ).toEqual([P_ARCHIVADA]);
        expect(
          await cambia(
            tx,
            `INSERT INTO comunidad (empresa_id, nombre, tipo, sede_id, abierta) VALUES ('${ANDINA}', 'Planta Lima 2', 'sede', '${LIMA}', false)`,
          ),
        ).toBe(1);
        expect(
          await cambia(
            tx,
            `UPDATE comunidad SET estado = 'archivada', archivada_en = now() WHERE id = '${CERRADA}'`,
          ),
        ).toBe(1);
        expect(
          await cambia(
            tx,
            `INSERT INTO miembro_comunidad (comunidad_id, usuario_id) VALUES ('${CERRADA}', '${JUAN}')`,
          ),
        ).toBe(1);
        // RN-LOG-08: el admin no lee los puntos ni las insignias de otras personas.
        expect(
          await conteo(tx, `SELECT 1 FROM registro_puntos WHERE usuario_id <> '${CARLOS}'`),
        ).toBe(0);
        expect(await conteo(tx, propios('insignia_usuario'))).toBe(0);
      });
      // Ni la supervisora ni el trabajador crean, editan o pueblan comunidades (RN-COM-09).
      for (const ctx of [ctxRosa, ctxJuan]) {
        await como(tx, ctx, async () => {
          await esperaRechazo(
            tx,
            `INSERT INTO comunidad (empresa_id, nombre, tipo, abierta) VALUES ('${ANDINA}', 'Propia', 'tema', true)`,
          );
          expect(await cambia(tx, `UPDATE comunidad SET nombre = 'X' WHERE id = '${TEMA}'`)).toBe(
            0,
          );
          await esperaRechazo(
            tx,
            `INSERT INTO miembro_comunidad (comunidad_id, usuario_id) VALUES ('${TEMA}', '${MARTA}')`,
          );
          expect(
            await cambia(tx, `DELETE FROM miembro_comunidad WHERE comunidad_id = '${TEMA}'`),
          ).toBe(0);
        });
      }
    });
  });

  it('decisión #112: el trabajador lee solo las comunidades activas donde es miembro, con su contenido', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxJuan, async () => {
        // Juan es miembro de la archivada, pero no la ve; tampoco la de Unidad Minera Sur ni la cerrada.
        expect(await ids(tx, propios('comunidad'))).toEqual([TEMA, SEDE_LIMA].sort());
        expect(await ids(tx, propios('publicacion'))).toEqual(
          [P_LIMA, P_ENCUESTA, P_EVENTO, P_ANUNCIO].sort(),
        );
        expect(await ids(tx, propios('comentario'))).toEqual([C_ENCUESTA]);
        expect(
          await conteo(
            tx,
            `SELECT 1 FROM miembro_comunidad WHERE comunidad_id IN ('${SEDE_MINERA}', '${CERRADA}', '${ARCHIVADA}')`,
          ),
        ).toBe(0);
        // No publica donde no ve ni a nombre de otro.
        await esperaRechazo(
          tx,
          `INSERT INTO publicacion (comunidad_id, autor_id, tipo, texto) VALUES ('${SEDE_MINERA}', '${JUAN}', 'pregunta', 'Hola')`,
          RECHAZO,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO publicacion (comunidad_id, autor_id, tipo, texto) VALUES ('${TEMA}', '${PEDRO}', 'pregunta', 'Hola')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO comentario (publicacion_id, autor_id, texto) VALUES ('${P_MINERA}', '${JUAN}', 'Hola')`,
          RECHAZO,
        );
        expect(
          await cambia(
            tx,
            `INSERT INTO publicacion (comunidad_id, autor_id, tipo, texto) VALUES ('${TEMA}', '${JUAN}', 'pregunta', '¿Hay casco talla M?')`,
          ),
        ).toBe(1);
        expect(
          await cambia(
            tx,
            `INSERT INTO comentario (publicacion_id, autor_id, texto) VALUES ('${P_LIMA}', '${JUAN}', 'En el almacén.')`,
          ),
        ).toBe(1);
        // Reacciona, vota, confirma y marca solo a nombre propio (RN-COM-04 a RN-COM-06).
        expect(
          await cambia(
            tx,
            `INSERT INTO voto_encuesta (publicacion_id, usuario_id, opcion) VALUES ('${P_ENCUESTA}', '${JUAN}', 0)`,
          ),
        ).toBe(1);
        await esperaRechazo(
          tx,
          `INSERT INTO reaccion (publicacion_id, usuario_id) VALUES ('${P_ENCUESTA}', '${ANA}')`,
        );
        expect(
          await cambia(tx, `UPDATE voto_encuesta SET opcion = 0 WHERE usuario_id = '${PEDRO}'`),
        ).toBe(0);
        expect(
          await cambia(tx, `DELETE FROM asistencia_evento WHERE publicacion_id = '${P_EVENTO}'`),
        ).toBe(1);
        // Los votos y las lecturas se leen para los conteos (RN-COM-04, RN-COM-06).
        expect(
          await conteo(tx, `SELECT 1 FROM voto_encuesta WHERE publicacion_id = '${P_ENCUESTA}'`),
        ).toBe(2);
      });
    });
  });

  it('P-158 (#322): el supervisor ve y modera las comunidades de sede de las sedes de su rol aunque no sea miembro', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxRosa, async () => {
        // Miembro de «Seguridad en planta» y de Planta Lima (su usuario.sede_id); supervisa Unidad Minera Sur.
        expect(await ids(tx, propios('comunidad'))).toEqual([TEMA, SEDE_LIMA, SEDE_MINERA].sort());
        expect(
          await ids(tx, `${propios('publicacion')} AND comunidad_id = '${SEDE_MINERA}'`),
        ).toEqual([P_MINERA]);
        // Reportes: los de la comunidad que modera (Unidad Minera Sur); no los de Planta Lima, donde es
        // un miembro más, ni los de «Seguridad en planta», que modera Ana.
        expect(await ids(tx, propios('reporte_contenido'))).toEqual([R_MINERA]);
        expect(
          await cambia(
            tx,
            `UPDATE reporte_contenido SET estado = 'revisado' WHERE id = '${R_MINERA}'`,
          ),
        ).toBe(1);
        expect(
          await cambia(
            tx,
            `UPDATE reporte_contenido SET estado = 'descartado' WHERE id = '${R_LIMA}'`,
          ),
        ).toBe(0);
        expect(
          await cambia(tx, `UPDATE comentario SET estado = 'oculta' WHERE id = '${C_MINERA}'`),
        ).toBe(1);
      });
      // Sin la sede en su rol, Unidad Minera Sur desaparece.
      await como(tx, { ...ctxRosa, sedes: [LIMA] }, async () => {
        expect(await ids(tx, propios('comunidad'))).toEqual([TEMA, SEDE_LIMA].sort());
        expect(await ids(tx, propios('reporte_contenido'))).toEqual([R_LIMA]);
      });
    });
  });

  it('decisión #113: cada persona ve sus reportes; los ajenos, solo quien modera la comunidad', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxJuan, async () => {
        expect(await ids(tx, propios('reporte_contenido'))).toEqual([R_ENCUESTA]);
        expect(
          await cambia(
            tx,
            `UPDATE reporte_contenido SET estado = 'descartado' WHERE id = '${R_ENCUESTA}'`,
          ),
        ).toBe(0);
        await esperaRechazo(
          tx,
          `INSERT INTO reporte_contenido (publicacion_id, usuario_id, motivo) VALUES ('${P_LIMA}', '${ANA}', 'spam')`,
        );
        expect(
          await cambia(
            tx,
            `INSERT INTO reporte_contenido (comentario_id, usuario_id, motivo) VALUES ('${C_ENCUESTA}', '${JUAN}', 'otro')`,
          ),
        ).toBe(1);
      });
      await como(tx, ctxAna, async () => {
        // Ana modera «Seguridad en planta»: ve el reporte de Juan y el suyo de Planta Lima.
        expect(await ids(tx, propios('reporte_contenido'))).toEqual([R_ENCUESTA, R_LIMA].sort());
        expect(
          await cambia(
            tx,
            `UPDATE reporte_contenido SET estado = 'revisado' WHERE id = '${R_ENCUESTA}'`,
          ),
        ).toBe(1);
      });
      await como(tx, ctxPedro, async () => {
        expect(await ids(tx, propios('reporte_contenido'))).toEqual([R_MINERA]);
      });
      await como(tx, ctxCarlos, async () => {
        expect(await ids(tx, propios('reporte_contenido'))).toEqual(
          [R_ENCUESTA, R_MINERA, R_LIMA].sort(),
        );
        expect(
          await cambia(
            tx,
            `UPDATE reporte_contenido SET estado = 'descartado' WHERE id = '${R_LIMA}'`,
          ),
        ).toBe(1);
      });
    });
  });

  it('RN-LOG-08: el trabajador lee y suma solo sus puntos e insignias; el catálogo lo lee cualquier contexto', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxJuan, async () => {
        expect(await ids(tx, propios('insignia_usuario'))).toEqual([INSIGNIA_JUAN]);
        const [suyos] = await tx.$queryRawUnsafe<{ total: number; personas: number }[]>(
          `SELECT coalesce(sum(puntos), 0)::int AS total, count(DISTINCT usuario_id)::int AS personas FROM registro_puntos`,
        );
        expect(suyos).toEqual({ total: 30, personas: 1 });
        expect(await conteo(tx, 'SELECT 1 FROM insignia')).toBe(9);
        expect(
          await cambia(
            tx,
            `INSERT INTO registro_puntos (usuario_id, puntos, motivo, referencia_id) VALUES ('${JUAN}', 15, 'comunidad', '${id(901)}')`,
          ),
        ).toBe(1);
        await esperaRechazo(
          tx,
          `INSERT INTO registro_puntos (usuario_id, puntos, motivo, referencia_id) VALUES ('${PEDRO}', 15, 'comunidad', '${id(902)}')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO insignia_usuario (usuario_id, insignia_id, obtenida_en) SELECT '${PEDRO}', id, now() FROM insignia WHERE clave = 'mentor'`,
        );
        // Solo inserción: ni la propia persona cambia o borra sus puntos.
        await esperaRechazo(
          tx,
          `UPDATE registro_puntos SET puntos = 500 WHERE usuario_id = '${JUAN}'`,
          SIN_PRIVILEGIO,
        );
        await esperaRechazo(
          tx,
          `DELETE FROM insignia_usuario WHERE id = '${INSIGNIA_JUAN}'`,
          SIN_PRIVILEGIO,
        );
        await esperaRechazo(tx, `UPDATE insignia SET nombre = 'X'`, SIN_PRIVILEGIO);
      });
      // El sistema (jobs entre empresas: racha, retroactivo) ve y escribe los de todos.
      await como(tx, CONTEXTO_SISTEMA, async () => {
        expect(
          await conteo(
            tx,
            `SELECT DISTINCT usuario_id FROM registro_puntos WHERE usuario_id::text LIKE '${PREFIJO}%'`,
          ),
        ).toBe(6);
      });
    });
  });

  it('RN-COM-10: el ranking devuelve el top 10 agregado de la empresa sin exponer filas de registro_puntos', async () => {
    await enTransaccion(async (tx) => {
      const ranking = (empresa: string) =>
        tx.$queryRawUnsafe<
          {
            posicion: number;
            usuario_id: string;
            nombres: string;
            sede: string | null;
            puntos: number;
          }[]
        >(
          `SELECT posicion, usuario_id::text, nombres::text, sede::text, puntos FROM comunidad_ranking('${empresa}')`,
        );
      await como(tx, ctxJuan, async () => {
        const filas = await ranking(ANDINA);
        // Marta está inactiva y los puntos de hace más de 30 días no cuentan. Empate de Ana y Rosa
        // (15): primero quien llegó antes (Rosa, hace 4 días).
        expect(filas.map((f) => [f.posicion, f.usuario_id, f.puntos])).toEqual([
          [1, PEDRO, 45],
          [2, JUAN, 30],
          [3, ROSA, 15],
          [4, ANA, 15],
        ]);
        expect(filas[0]).toMatchObject({ nombres: 'Pedro', sede: 'Unidad Minera Sur' });
        // Otra empresa: nada.
        expect(await ranking(AREQUIPA)).toEqual([]);
        // Y la tabla sigue cerrada para los puntos de otros.
        expect(
          await conteo(tx, `SELECT 1 FROM registro_puntos WHERE usuario_id = '${PEDRO}'`),
        ).toBe(0);
      });
      for (const ctx of [ctxFeSeguros, ctxPublicoAndina]) {
        await como(tx, ctx, async () => {
          expect(await ranking(ANDINA)).toEqual([]);
        });
      }
      await como(tx, ctxSuperadmin, async () => {
        expect((await ranking(AREQUIPA)).map((f) => [f.usuario_id, f.puntos])).toEqual([
          [JOSE, 75],
        ]);
      });
    });
  });

  it('RN-ORG-02: cada aseguradora lee y escribe solo sus leads; Emifast y las empresas, ninguno', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxFeSeguros, async () => {
        expect(await ids(tx, propios('lead'))).toEqual([LEAD_FESEGUROS]);
        expect(await ids(tx, propios('lead_nota'))).toEqual([NOTA_FESEGUROS]);
        expect(
          await cambia(
            tx,
            `UPDATE lead SET estado = 'en_seguimiento', asesor_id = '${ADMIN_FESEGUROS}' WHERE id = '${LEAD_FESEGUROS}'`,
          ),
        ).toBe(1);
        expect(
          await cambia(tx, `UPDATE lead SET estado = 'en_seguimiento' WHERE id = '${LEAD_SUR}'`),
        ).toBe(0);
        expect(
          await cambia(
            tx,
            `INSERT INTO lead_nota (lead_id, usuario_id, texto) VALUES ('${LEAD_FESEGUROS}', '${ADMIN_FESEGUROS}', 'Pasó a en seguimiento')`,
          ),
        ).toBe(1);
        // Ni en un lead ajeno ni a nombre de otra persona; las notas no se editan ni se borran (P-137).
        await esperaRechazo(
          tx,
          `INSERT INTO lead_nota (lead_id, usuario_id, texto) VALUES ('${LEAD_SUR}', '${ADMIN_FESEGUROS}', 'Intrusa')`,
        );
        await esperaRechazo(
          tx,
          `INSERT INTO lead_nota (lead_id, usuario_id, texto) VALUES ('${LEAD_FESEGUROS}', '${ADMIN_SUR}', 'Suplantada')`,
        );
        await esperaRechazo(
          tx,
          `UPDATE lead_nota SET texto = 'Otra' WHERE id = '${NOTA_FESEGUROS}'`,
          SIN_PRIVILEGIO,
        );
        await esperaRechazo(tx, `DELETE FROM lead WHERE id = '${LEAD_FESEGUROS}'`, SIN_PRIVILEGIO);
        await esperaRechazo(
          tx,
          `INSERT INTO lead (aseguradora_id, empresa_nombre, contacto_nombre, email, celular, rango_trabajadores, acepta_privacidad)
           VALUES ('${SUR}', 'Ajena', 'Ana', 'ana@example.com', '987000000', '1_10', true)`,
        );
      });
      await como(tx, ctxSur, async () => {
        expect(await ids(tx, propios('lead'))).toEqual([LEAD_SUR]);
      });
      for (const ctx of [ctxEmifast, ctxCarlos, ctxJuan, ctxPublicoAndina]) {
        await como(tx, ctx, async () => {
          expect(await conteo(tx, propios('lead'))).toBe(0);
          expect(await conteo(tx, propios('lead_nota'))).toBe(0);
        });
      }
      await como(tx, ctxSuperadmin, async () => {
        expect(await ids(tx, propios('lead'))).toEqual([LEAD_FESEGUROS, LEAD_SUR].sort());
      });
    });
  });

  it('RN-LEA-01 y RN-LEA-02: el camino público solo inserta, sin sesión, y marca «Ya es cliente» sin revelarlo', async () => {
    await enTransaccion(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
      const crear = async (ruc: string | null, privacidad = true) => {
        const [fila] = await tx.$queryRawUnsafe<{ id: string | null }[]>(
          `SELECT lead_publico_crear('${FESEGUROS}', '  Minera Nueva S.A.  ', ${ruc === null ? 'NULL' : `'${ruc}'`},
             'Rosa Huamán', NULL, 'Rosa.Huaman@Example.com', '987111222', '201_500', NULL, ${privacidad},
             '{"utm_source": "web"}'::jsonb)::text AS id`,
        );
        return fila?.id ?? null;
      };
      const nuevo = await crear('20262262623'); // RUC de Andina: ya es cliente
      const otro = await crear(null);
      expect(nuevo).toMatch(/^[0-9a-f-]{36}$/);
      // Sin sesión no se lee nada, ni lo recién creado.
      expect(await conteo(tx, 'SELECT 1 FROM lead')).toBe(0);
      await esperaRechazo(
        tx,
        `INSERT INTO lead (aseguradora_id, empresa_nombre, contacto_nombre, email, celular, rango_trabajadores, acepta_privacidad)
         VALUES ('${FESEGUROS}', 'Directa', 'Ana', 'ana@example.com', '987000000', '1_10', true)`,
      );
      // RN-LEA-01: sin aceptar la privacidad, la base lo rechaza.
      await tx.$executeRawUnsafe('SAVEPOINT privacidad');
      await expect(crear(null, false)).rejects.toThrow(/23514|lead_acepta_privacidad/);
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT privacidad');
      await tx.$executeRawUnsafe('RESET ROLE');
      const filas = await tx.$queryRawUnsafe<
        {
          id: string;
          empresa_nombre: string;
          email: string;
          estado: string;
          empresa_existente_id: string | null;
        }[]
      >(`SELECT id::text, empresa_nombre, email, estado::text, empresa_existente_id::text FROM lead
         WHERE id IN ('${nuevo}', '${otro}') ORDER BY empresa_existente_id NULLS LAST`);
      expect(filas).toEqual([
        {
          id: nuevo,
          empresa_nombre: 'Minera Nueva S.A.',
          email: 'rosa.huaman@example.com',
          estado: 'nuevo',
          empresa_existente_id: ANDINA,
        },
        {
          id: otro,
          empresa_nombre: 'Minera Nueva S.A.',
          email: 'rosa.huaman@example.com',
          estado: 'nuevo',
          empresa_existente_id: null,
        },
      ]);
    });
  });

  it('P-155 (#319): el pedido de cambio de correo lo ve y escribe solo su dueño (y el sistema)', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxJuan, async () => {
        expect(await ids(tx, propios('cambio_correo'))).toEqual([CAMBIO_JUAN]);
        await esperaRechazo(
          tx,
          `INSERT INTO cambio_correo (usuario_id, correo_nuevo, otp_hash, otp_expira_en) VALUES ('${PEDRO}', 'x@example.com', 'h', now())`,
        );
        expect(
          await cambia(
            tx,
            `UPDATE cambio_correo SET otp_intentos = 1 WHERE id = '${CAMBIO_PEDRO}'`,
          ),
        ).toBe(0);
        expect(
          await cambia(tx, `UPDATE cambio_correo SET otp_intentos = 1 WHERE id = '${CAMBIO_JUAN}'`),
        ).toBe(1);
      });
      await como(tx, ctxCarlos, async () => {
        expect(await conteo(tx, propios('cambio_correo'))).toBe(0);
      });
      await como(tx, ctxFeSeguros, async () => {
        expect(await conteo(tx, propios('cambio_correo'))).toBe(0);
        expect(
          await cambia(
            tx,
            `INSERT INTO cambio_correo (usuario_id, correo_nuevo, otp_hash, otp_expira_en) VALUES ('${ADMIN_FESEGUROS}', 'valeria@example.com', 'h', now())`,
          ),
        ).toBe(1);
      });
      await como(tx, CONTEXTO_SISTEMA, async () => {
        expect(await cambia(tx, `DELETE FROM cambio_correo WHERE id = '${AQP.cambio}'`)).toBe(1);
      });
    });
  });

  it('Las funciones del contexto de comunidades no abren datos a quien no corresponde', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, ctxJuan, async () => {
        const [r] = await tx.$queryRawUnsafe<
          { cerrada: boolean; minera: boolean; tema: boolean }[]
        >(
          `SELECT rls_es_miembro('${CERRADA}') AS cerrada, rls_modera_comunidad('${SEDE_MINERA}') AS minera,
                  rls_modera_comunidad('${TEMA}') AS tema`,
        );
        expect(r).toEqual({ cerrada: false, minera: false, tema: false });
      });
      await como(tx, ctxAna, async () => {
        const [r] = await tx.$queryRawUnsafe<{ tema: boolean; lima: boolean }[]>(
          `SELECT rls_modera_comunidad('${TEMA}') AS tema, rls_modera_comunidad('${SEDE_LIMA}') AS lima`,
        );
        expect(r).toEqual({ tema: true, lima: false });
      });
      await como(tx, ctxJose, async () => {
        const [r] = await tx.$queryRawUnsafe<{ tema: boolean }[]>(
          `SELECT rls_modera_comunidad('${TEMA}') AS tema`,
        );
        expect(r).toEqual({ tema: false });
      });
    });
  });
});
