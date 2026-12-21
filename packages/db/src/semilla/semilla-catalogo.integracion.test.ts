import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Prisma } from '../generado/client.js';
import { aplicarAlcance, crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { EMPRESA } from './datos-etapa-0.js';
import { CURSOS, EVALUACION_SEMILLA } from './datos-etapa-1.js';
import { CURSOS_CATALOGO, RUTAS_CATALOGO } from './datos-catalogo.js';
import { cargarSemilla } from './index.js';
import { cargarSemillaCatalogo } from './semilla-catalogo.js';
import type { ClienteTransaccion } from './semilla.js';

// Carga real del catálogo del prototipo (T-87, #458) sobre la semilla base, en transacciones que se
// deshacen al final.

class Deshacer extends Error {}

/** Tablas en las que la carga agrega filas. En las demás no puede cambiar nada. */
const CON_FILAS_NUEVAS = [
  'alternativa',
  'banco_preguntas',
  'curso',
  'evaluacion',
  'leccion',
  'leccion_material',
  'modulo',
  'pregunta',
  'ruta',
  'ruta_curso',
];

type Foto = Map<string, string[]>;

/** Todas las filas de todas las tablas, como texto. */
async function foto(tx: ClienteTransaccion): Promise<Foto> {
  const tablas = await tx.$queryRawUnsafe<{ t: string }[]>(
    `SELECT tablename::text AS t FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`,
  );
  const filas: Foto = new Map();
  for (const { t } of tablas) {
    const r = await tx.$queryRawUnsafe<{ f: string }[]>(
      `SELECT x::text AS f FROM "${t}" AS x ORDER BY 1`,
    );
    filas.set(
      t,
      r.map((x) => x.f),
    );
  }
  return filas;
}

const CURSO = CURSOS_CATALOGO[0] ?? expect.fail('sin cursos');

describe('Carga del catálogo del prototipo en PostgreSQL (#458)', () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  /** Corre la prueba en una transacción que siempre se deshace. */
  async function deshaciendo(prueba: (tx: ClienteTransaccion) => Promise<void>): Promise<void> {
    try {
      await cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          await cargarSemilla(tx);
          await prueba(tx);
          throw new Deshacer();
        },
        { timeout: 240_000, maxWait: 60_000 },
      );
    } catch (error) {
      // Cualquier otro error es el de la prueba: se muestra tal cual.
      if (!(error instanceof Deshacer)) throw error;
    }
  }

  it('agrega 12 cursos y 6 rutas sin cambiar nada más, y la segunda carga deja todo igual', async () => {
    await deshaciendo(async (tx) => {
      const antes = await foto(tx);
      const resumen = await cargarSemillaCatalogo(tx);
      expect(resumen.cursos.map((c) => c.accion)).toEqual(Array(12).fill('creado'));
      expect(resumen.rutas.map((r) => r.accion)).toEqual(Array(6).fill('creada'));

      // Solo hay filas nuevas en las tablas de cursos y rutas; las que había siguen idénticas.
      const primera = await foto(tx);
      const conNuevas: string[] = [];
      for (const [tabla, filas] of antes) {
        const ahora = primera.get(tabla) ?? [];
        const conjunto = new Set(ahora);
        expect(
          filas.filter((f) => !conjunto.has(f)),
          tabla,
        ).toEqual([]);
        if (ahora.length !== filas.length) conNuevas.push(tabla);
      }
      expect(conNuevas).toEqual(CON_FILAS_NUEVAS);

      const segunda = await cargarSemillaCatalogo(tx);
      expect(segunda.cursos.map((c) => c.accion)).toEqual(Array(12).fill('al_dia'));
      expect(segunda.rutas.map((r) => r.accion)).toEqual(Array(6).fill('existente'));
      expect(await foto(tx)).toEqual(primera);
    });
  }, 300_000);

  it('cada curso queda publicado con su contenido, banco y evaluación, y Empresa Andina ve los 18', async () => {
    await deshaciendo(async (tx) => {
      await cargarSemillaCatalogo(tx);
      for (const c of CURSOS_CATALOGO) {
        const curso = await tx.curso.findUniqueOrThrow({
          where: { id: c.id },
          include: {
            categoria: true,
            modulos: { include: { lecciones: true } },
            banco: { include: { preguntas: true } },
            evaluacion: true,
          },
        });
        expect(curso).toMatchObject({
          empresa_id: null,
          codigo: c.codigo,
          titulo: c.titulo,
          estado: 'publicado',
          obligatorio: c.obligatorio,
          alto_riesgo: c.alto_riesgo,
          aprendizajes: c.aprendizajes,
          habilidades: c.habilidades,
        });
        expect(curso.categoria.nombre).toBe(c.categoria);
        const lecciones = curso.modulos.flatMap((m) => m.lecciones);
        expect(lecciones).toHaveLength(c.contenido.flatMap((m) => m.lecciones).length);
        // duracion_min es la suma de sus lecciones (03-modelo-de-datos.md).
        expect(lecciones.reduce((s, l) => s + l.duracion_min, 0)).toBe(curso.duracion_min);
        for (const l of lecciones) expect(l.recurso_id !== null).toBe(l.tipo !== 'texto');
        expect(curso.banco?.empresa_id).toBeNull();
        // T-104 (#498): 60 preguntas por banco, para 3 rondas de 20 sin repetir (P-188).
        expect(curso.banco?.preguntas).toHaveLength(60);
        expect({
          ...curso.evaluacion,
          nota_minima: Number(curso.evaluacion?.nota_minima),
        }).toMatchObject({ ...EVALUACION_SEMILLA, banco_id: curso.banco?.id });
      }
      const empresa = await tx.empresa.findUniqueOrThrow({ where: { ruc: EMPRESA.ruc } });
      await aplicarAlcance(tx, { nivel: 'empresa', empresaId: empresa.id });
      const visibles = await tx.curso.count({
        where: {
          codigo: { in: [...CURSOS, ...CURSOS_CATALOGO].map((c) => c.codigo) },
          empresa_id: null,
          estado: 'publicado',
        },
      });
      await tx.$executeRawUnsafe('RESET ROLE');
      expect(visibles).toBe(18);
    });
  }, 300_000);

  it('RN-RUT-01 y RN-RUT-04: rutas activas, en orden, con el curso anterior de prerrequisito y sin asignar', async () => {
    await deshaciendo(async (tx) => {
      await cargarSemillaCatalogo(tx);
      for (const r of RUTAS_CATALOGO) {
        const ruta = await tx.ruta.findUniqueOrThrow({
          where: { id: r.id },
          include: {
            empresa: true,
            asignaciones: true,
            cursos: { include: { curso: true, prerrequisito: true }, orderBy: { orden: 'asc' } },
          },
        });
        expect(ruta).toMatchObject({ nombre: r.nombre, estado: 'activa', asignaciones: [] });
        expect(ruta.empresa.ruc).toBe(EMPRESA.ruc);
        expect(
          ruta.cursos.map((c) => [c.orden, c.curso.codigo, c.prerrequisito?.codigo ?? null]),
        ).toEqual(r.cursos.map((codigo, i) => [i + 1, codigo, r.cursos[i - 1] ?? null]));
      }
    });
  }, 300_000);

  it('respeta lo que NOVIT editó y las rutas existentes con sus asignaciones', async () => {
    await deshaciendo(async (tx) => {
      await cargarSemillaCatalogo(tx);
      const [ruta] = RUTAS_CATALOGO;
      if (ruta === undefined) return expect.fail('sin rutas');
      const empresa = await tx.empresa.findUniqueOrThrow({ where: { ruc: EMPRESA.ruc } });
      const puesto = await tx.puesto.findFirstOrThrow({ where: { empresa_id: empresa.id } });

      // Un texto del curso, una pregunta menos en otro y una ruta renombrada y asignada.
      await tx.curso.update({ where: { id: CURSO.id }, data: { descripcion: 'Texto de NOVIT' } });
      const otro = CURSOS_CATALOGO[1] ?? expect.fail('sin cursos');
      const pregunta = await tx.pregunta.findFirstOrThrow({
        where: { banco: { curso_id: otro.id } },
      });
      await tx.pregunta.update({
        where: { id: pregunta.id },
        data: { eliminado_en: new Date() },
      });
      await tx.ruta.update({ where: { id: ruta.id }, data: { nombre: 'Obra segura' } });
      await tx.rutaAsignacion.create({
        data: { ruta_id: ruta.id, tipo: 'puesto', objetivo_id: puesto.id, plazo_dias: 30 },
      });
      const editado = await foto(tx);

      const resumen = await cargarSemillaCatalogo(tx);
      expect(resumen.cursos.map((c) => c.accion)).toEqual([
        'editado',
        'editado',
        ...Array<string>(10).fill('al_dia'),
      ]);
      expect(resumen.rutas.map((r) => r.accion)).toEqual(Array(6).fill('existente'));
      expect(await foto(tx)).toEqual(editado);
    });
  }, 300_000);

  /**
   * Deja el banco del curso como lo cargó T-87: sin las 40 preguntas que T-104 agregó (las 40 últimas
   * de la semilla). Borra directo en la base, así las 20 que quedan siguen sin editar.
   */
  async function comoAntesDeT104(tx: ClienteTransaccion, cursoId: string): Promise<void> {
    const curso = CURSOS_CATALOGO.find((c) => c.id === cursoId) ?? expect.fail('sin curso');
    const ampliacion = curso.preguntas.slice(20).map((p) => p.enunciado);
    const borrar = Prisma.sql`
      SELECT p.id FROM pregunta p JOIN banco_preguntas b ON b.id = p.banco_id
      WHERE b.curso_id = ${cursoId}::uuid AND p.enunciado = ANY(${ampliacion}::text[])`;
    await tx.$executeRaw`DELETE FROM alternativa WHERE pregunta_id IN (${borrar})`;
    expect(await tx.$executeRaw`DELETE FROM pregunta WHERE id IN (${borrar})`).toBe(40);
  }

  /** Preguntas del banco del curso con sus alternativas, como texto, y si alguna quedó «editada». */
  async function banco(tx: ClienteTransaccion, cursoId: string) {
    const filas = await tx.$queryRaw<{ f: string; editada: boolean }[]>`
      SELECT row(p.*, a.*)::text AS f,
             (p.actualizado_en <> p.creado_en OR a.actualizado_en <> a.creado_en) AS editada
      FROM pregunta p JOIN banco_preguntas b ON b.id = p.banco_id
      JOIN alternativa a ON a.pregunta_id = p.id
      WHERE b.curso_id = ${cursoId}::uuid ORDER BY 1`;
    const preguntas = await tx.pregunta.count({ where: { banco: { curso_id: cursoId } } });
    return { preguntas, filas: filas.map((x) => x.f), editadas: filas.filter((x) => x.editada) };
  }

  it('T-105: completa con 40 preguntas un banco de 20 sin ediciones, sin tocar las 20, y la segunda carga no agrega nada', async () => {
    await deshaciendo(async (tx) => {
      await cargarSemillaCatalogo(tx);
      await comoAntesDeT104(tx, CURSO.id);
      const antes = await banco(tx, CURSO.id);
      expect(antes.preguntas).toBe(20);

      const resumen = await cargarSemillaCatalogo(tx);
      expect(resumen.cursos.map((c) => [c.accion, c.agregadas])).toEqual([
        ['completado', 40],
        ...Array<[string, number]>(11).fill(['al_dia', 0]),
      ]);
      const despues = await banco(tx, CURSO.id);
      expect(despues.preguntas).toBe(60);
      // Las 20 que ya existían quedan idénticas y todo el curso sigue marcado «sin ediciones».
      const conjunto = new Set(despues.filas);
      expect(antes.filas.filter((f) => !conjunto.has(f))).toEqual([]);
      expect(despues.editadas).toEqual([]);
      const enunciados = await tx.pregunta.findMany({
        where: { banco: { curso_id: CURSO.id } },
        select: { enunciado: true, alternativas: { select: { letra: true, es_correcta: true } } },
      });
      expect(enunciados.map((p) => p.enunciado).sort()).toEqual(
        CURSO.preguntas.map((p) => p.enunciado).sort(),
      );
      for (const p of enunciados) {
        const semilla = CURSO.preguntas.find((x) => x.enunciado === p.enunciado);
        expect(p.alternativas.map((a) => a.letra).sort()).toEqual(
          semilla?.alternativas.map((_, k) => 'ABCD'[k]),
        );
        expect(p.alternativas.filter((a) => a.es_correcta)).toHaveLength(
          semilla?.correctas.length ?? -1,
        );
      }

      // Idempotencia: la segunda carga lo encuentra al día y no cambia nada.
      const completo = await foto(tx);
      const segunda = await cargarSemillaCatalogo(tx);
      expect(segunda.cursos.map((c) => [c.accion, c.agregadas])).toEqual(
        Array<[string, number]>(12).fill(['al_dia', 0]),
      );
      expect(await foto(tx)).toEqual(completo);
    });
  }, 300_000);

  it('T-105: un banco de 20 con una pregunta editada por NOVIT queda «editado» y no se le agrega nada', async () => {
    await deshaciendo(async (tx) => {
      await cargarSemillaCatalogo(tx);
      await comoAntesDeT104(tx, CURSO.id);
      const pregunta = await tx.pregunta.findFirstOrThrow({
        where: { banco: { curso_id: CURSO.id } },
      });
      await tx.pregunta.update({
        where: { id: pregunta.id },
        data: { retroalimentacion: 'Retroalimentación de NOVIT' },
      });
      const editado = await foto(tx);

      const resumen = await cargarSemillaCatalogo(tx);
      expect(resumen.cursos[0]).toMatchObject({ accion: 'editado', agregadas: 0 });
      expect((await banco(tx, CURSO.id)).preguntas).toBe(20);
      expect(await foto(tx)).toEqual(editado);
    });
  }, 300_000);

  it('T-105: un banco con una pregunta ajena y sin las de T-104 queda «editado»', async () => {
    await deshaciendo(async (tx) => {
      await cargarSemillaCatalogo(tx);
      await comoAntesDeT104(tx, CURSO.id);
      // Una pregunta que no es de la semilla, sellada como si la hubiera dejado la carga.
      await tx.$executeRaw`
        INSERT INTO pregunta (banco_id, tipo, dificultad, enunciado, origen, creado_en, actualizado_en)
        SELECT id, 'verdadero_falso', 'facil', 'Pregunta propia de NOVIT', 'manual', now(), now()
        FROM banco_preguntas WHERE curso_id = ${CURSO.id}::uuid`;
      const editado = await foto(tx);

      const resumen = await cargarSemillaCatalogo(tx);
      expect(resumen.cursos[0]).toMatchObject({ accion: 'editado', agregadas: 0 });
      expect(await foto(tx)).toEqual(editado);
    });
  }, 300_000);

  it('no duplica una ruta de la empresa con el mismo nombre', async () => {
    await deshaciendo(async (tx) => {
      const empresa = await tx.empresa.findUniqueOrThrow({ where: { ruc: EMPRESA.ruc } });
      await tx.ruta.create({
        data: { empresa_id: empresa.id, nombre: 'SALUD  ocupacional', estado: 'borrador' },
      });
      const { rutas } = await cargarSemillaCatalogo(tx);
      expect(rutas.map((r) => r.accion)).toEqual([
        'creada',
        'creada',
        'existente',
        'creada',
        'creada',
        'creada',
      ]);
    });
  }, 300_000);

  it.each([
    ['el código (RN-CUR-08)', 'PREV', 'Otro curso de NOVIT', /PREV «Otro curso de NOVIT»/],
    ['el título (RN-CUR-01)', 'ZZ9', 'PREVENCIÓN de riesgos  laborales', /ZZ9 .*choca con PREV/],
  ])(
    'aborta si un curso general ajeno ya usa %s',
    async (_caso, codigo, titulo, mensaje) => {
      await deshaciendo(async (tx) => {
        const base = await tx.curso.findFirstOrThrow({
          where: { empresa_id: null, codigo: 'SST' },
          omit: { id: true },
        });
        await tx.curso.create({ data: { ...base, codigo, titulo } });
        const antes = await tx.curso.count();
        await expect(cargarSemillaCatalogo(tx)).rejects.toThrow(mensaje);
        expect(await tx.curso.count()).toBe(antes);
      });
    },
    300_000,
  );

  it('aborta con un mensaje claro sin Empresa Andina o sin uno de los 6 cursos de la semilla', async () => {
    await deshaciendo(async (tx) => {
      await tx.curso.updateMany({
        where: { empresa_id: null, codigo: 'RCP' },
        data: { eliminado_en: new Date() },
      });
      await expect(cargarSemillaCatalogo(tx)).rejects.toThrow(
        'Faltan cursos de la semilla base: RCP. Carga primero la semilla base',
      );
      await tx.empresa.update({ where: { ruc: EMPRESA.ruc }, data: { ruc: '20100000009' } });
      await expect(cargarSemillaCatalogo(tx)).rejects.toThrow('No existe Empresa Andina');
    });
  }, 300_000);
});
