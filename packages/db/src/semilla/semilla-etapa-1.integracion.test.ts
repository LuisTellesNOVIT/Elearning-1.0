import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serializarSemilla } from '../pruebas/semilla.js';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  crearClientePrisma,
  type PrismaClient,
} from '../index.js';
import { ASEGURADORA, EMPRESA } from './datos-etapa-0.js';
import { CALIFICACIONES } from './datos-etapa-1.js';
import { cargarSemillaEtapa0, type ClienteTransaccion } from './semilla.js';
import { RECURSOS_MUESTRA } from './datos-etapa-1.js';
import { cargarSemillaEtapa1 } from './semilla-etapa-1.js';
import { VIDEOS, type VideoSemilla } from './datos-videos.js';
import { cargarVideos } from './semilla-videos.js';

// Carga real de la semilla de la etapa 1 (#164) sobre la de la etapa 0, dos veces, en una transacción
// que se deshace al final. Comprueba que es idempotente y que cumple las reglas de la especificación.

class Deshacer extends Error {}

const TABLAS = [
  'categoria',
  'curso',
  'modulo',
  'leccion',
  'leccion_material',
  'recurso',
  'subtitulo',
  'banco_preguntas',
  'pregunta',
  'alternativa',
  'evaluacion',
  'matricula',
  'progreso_leccion',
  'intento',
  'respuesta_intento',
] as const;

type Conteo = Record<(typeof TABLAS)[number], number>;

async function contar(tx: ClienteTransaccion): Promise<Conteo> {
  const conteo = {} as Conteo;
  for (const tabla of TABLAS) {
    const [fila] = await tx.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM "${tabla}"`,
    );
    conteo[tabla] = fila?.n ?? -1;
  }
  return conteo;
}

/** Huella de los datos que no deben cambiar con la segunda carga. */
async function huella(tx: ClienteTransaccion): Promise<unknown> {
  return tx.$queryRawUnsafe(`
    SELECT m.id::text, m.estado::text, m.avance_pct::text, m.nota_final::text, m.intentos_usados,
           m.iniciado_en, m.completado_en,
           (SELECT count(*)::int FROM progreso_leccion p WHERE p.matricula_id = m.id AND p.estado = 'completada') AS completadas,
           (SELECT array_agg(i.nota::text ORDER BY i.nro) FROM intento i WHERE i.matricula_id = m.id) AS notas
    FROM matricula m JOIN empresa e ON e.id = m.empresa_id
    WHERE e.ruc = '${EMPRESA.ruc}' ORDER BY m.id`);
}

describe('Carga de la semilla de la etapa 1 en PostgreSQL (#164)', () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('carga cursos, bancos, evaluaciones y las 247 matrículas del Excel, y una segunda carga no cambia nada', async () => {
    await expect(
      cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          await cargarSemillaEtapa0(tx);
          const antes = await contar(tx);
          const resumen = await cargarSemillaEtapa1(tx);
          const primera = await contar(tx);
          const huellaPrimera = await huella(tx);

          await cargarSemillaEtapa1(tx);
          expect(await contar(tx)).toEqual(primera);
          expect(await huella(tx)).toEqual(huellaPrimera);

          expect(resumen).toEqual({
            categorias: 4,
            cursos: 6,
            lecciones: 120,
            preguntas: 360,
            matriculas: 247,
            intentos: expect.any(Number) as number,
          });
          // 170 filas con 1 intento, 32 con 2 y 8 con 3 (Excel).
          expect(resumen.intentos).toBe(170 + 32 * 2 + 8 * 3);
          expect(primera.matricula - antes.matricula).toBe(247);
          expect(primera.respuesta_intento - antes.respuesta_intento).toBe(resumen.intentos * 20);

          // Categorías y cursos del catálogo general, publicados y marcados como muestra (#24).
          const categorias = await tx.categoria.findMany({
            where: { nombre: { in: ['Seguridad', 'Salud', 'Emergencias', 'Cumplimiento'] } },
            orderBy: { orden: 'asc' },
          });
          expect(categorias.map((c) => c.nombre)).toEqual([
            'Seguridad',
            'Salud',
            'Emergencias',
            'Cumplimiento',
          ]);
          const cursos = await tx.curso.findMany({
            where: {
              empresa_id: null,
              codigo: { in: ['SST', 'EPP', 'ALT', 'LOTO', 'INC', 'RCP'] },
            },
            include: {
              modulos: { include: { lecciones: true } },
              banco: { include: { preguntas: { include: { alternativas: true } } } },
              evaluacion: true,
            },
          });
          expect(cursos).toHaveLength(6);
          // T-112 (#519): el video de RCP queda en su lección; repetir no cambia nada y una lección
          // con otro recurso se respeta.
          const videoRcp = VIDEOS[0] as VideoSemilla;
          const cargarVideo = async (v: VideoSemilla) => (await cargarVideos(tx, [v]))[0]?.accion;
          const leccionRcp = await tx.leccion.findFirstOrThrow({
            where: { titulo: videoRcp.leccion, modulo: { curso: { codigo: videoRcp.curso } } },
            include: { recurso: { include: { subtitulos: true } } },
          });
          expect(leccionRcp.recurso?.s3_key).toBe(videoRcp.s3_key);
          expect(leccionRcp.recurso?.subtitulos).toHaveLength(1);
          expect(await cargarVideo(videoRcp)).toBe('al_dia');
          // T-122 (#536): también es la presentación del curso, salvo que el curso ya tenga otra.
          const cursoRcp = await tx.curso.findFirstOrThrow({
            where: { codigo: videoRcp.curso, empresa_id: null },
          });
          expect(cursoRcp.video_presentacion_recurso_id).toBe(leccionRcp.recurso_id);
          const ponerPresentacion = (video_presentacion_recurso_id: string | null) =>
            tx.curso.update({
              where: { id: cursoRcp.id },
              data: { video_presentacion_recurso_id },
            });
          const otro = await tx.recurso.findUniqueOrThrow({
            where: { s3_key: RECURSOS_MUESTRA.video.s3_key },
          });
          await ponerPresentacion(otro.id);
          expect((await cargarVideos(tx, [videoRcp]))[0]?.presentacion).toBe(false);
          await ponerPresentacion(null);
          expect((await cargarVideos(tx, [videoRcp]))[0]?.presentacion).toBe(true);
          const pdf = await tx.recurso.findUniqueOrThrow({
            where: { s3_key: RECURSOS_MUESTRA.pdf.s3_key },
          });
          const ponerRecurso = (recurso_id: string | null) =>
            tx.leccion.update({ where: { id: leccionRcp.id }, data: { recurso_id } });
          await ponerRecurso(pdf.id);
          expect(await cargarVideo(videoRcp)).toBe('editada');
          await ponerRecurso(leccionRcp.recurso_id);
          // T-121 (#532): sin lección de video, la agrega y sube la versión (RN-CUR-05) solo si nadie
          // tiene avance.
          const nueva = {
            ...videoRcp,
            leccion: '[MUESTRA] Video: Prueba',
            crearLeccion: true,
          } as const;
          expect(await cargarVideo(nueva)).toBe('con_avance');
          const vacio = await tx.curso.create({
            data: {
              ...(await tx.curso.findFirstOrThrow({
                where: { codigo: 'RCP' },
                omit: { id: true },
              })),
              habilidades: undefined,
              codigo: 'VACIO',
              titulo: 'Curso sin avance de prueba',
              version: 1,
              duracion_min: 20,
              modulos: { create: { titulo: 'Módulo', orden: 1 } },
            },
          });
          expect(await cargarVideo({ ...nueva, curso: 'VACIO' })).toBe('creada');
          expect(await cargarVideo({ ...nueva, curso: 'VACIO' })).toBe('al_dia');
          expect(await tx.curso.findUniqueOrThrow({ where: { id: vacio.id } })).toMatchObject({
            version: 2,
            duracion_min: 21,
          });
          await tx.leccion.deleteMany({ where: { modulo: { curso_id: vacio.id } } });
          await tx.modulo.deleteMany({ where: { curso_id: vacio.id } });
          await tx.curso.delete({ where: { id: vacio.id } });
          for (const curso of cursos) {
            expect(curso.estado).toBe('publicado');
            expect(curso.descripcion.startsWith('[MUESTRA]')).toBe(true);
            expect(curso.portada_url).toMatch(/^\/muestra\/cursos\/[a-z]+\.jpg$/);
            const lecciones = curso.modulos.flatMap((m) => m.lecciones);
            expect(lecciones).toHaveLength(20);
            // duracion_min es la suma de sus lecciones (03-modelo-de-datos.md).
            expect(lecciones.reduce((s, l) => s + l.duracion_min, 0)).toBe(curso.duracion_min);
            for (const l of lecciones) {
              expect(l.titulo.startsWith('[MUESTRA]')).toBe(true);
              expect(l.hash_contenido).toMatch(/^[0-9a-f]{64}$/);
              if (l.tipo === 'enlace') expect(l.url).toMatch(/^https:\/\//);
            }
            // RN-BAN-01 y RN-EVA-01: banco de NOVIT con al menos 10 preguntas y cantidad_sorteo ≤ banco.
            expect(curso.banco?.empresa_id).toBeNull();
            const preguntas = curso.banco?.preguntas ?? [];
            expect(preguntas.length).toBeGreaterThanOrEqual(10);
            expect(curso.evaluacion?.banco_id).toBe(curso.banco?.id);
            expect(curso.evaluacion?.cantidad_sorteo).toBeGreaterThanOrEqual(5);
            expect(curso.evaluacion?.cantidad_sorteo).toBeLessThanOrEqual(preguntas.length);
            for (const p of preguntas) {
              expect(p.enunciado.startsWith('[MUESTRA]')).toBe(true);
              const correctas = p.alternativas.filter((a) => a.es_correcta).length;
              // RN-BAN-03.
              if (p.tipo === 'verdadero_falso') {
                expect(p.alternativas.map((a) => a.texto).sort()).toEqual(['Falso', 'Verdadero']);
                expect(correctas).toBe(1);
              } else {
                expect(p.alternativas.length).toBeGreaterThanOrEqual(3);
                expect(p.alternativas.length).toBeLessThanOrEqual(4);
                if (p.tipo === 'unica') expect(correctas).toBe(1);
                else expect(correctas).toBeGreaterThanOrEqual(2);
              }
            }
          }

          // Decisión #16: el curso base de FeSeguros es SST.
          const aseguradora = await tx.aseguradora.findUniqueOrThrow({
            where: { ruc: ASEGURADORA.ruc },
            include: { curso_base: true },
          });
          expect(aseguradora.curso_base?.codigo).toBe('SST');

          // Estados de las matrículas (máquina de estados y decisión #29; vencido, P-86 #166).
          const estados = await tx.$queryRawUnsafe<{ estado: string; n: number }[]>(`
            SELECT m.estado::text, count(*)::int AS n FROM matricula m JOIN empresa e ON e.id = m.empresa_id
            WHERE e.ruc = '${EMPRESA.ruc}' GROUP BY 1 ORDER BY 1`);
          expect(Object.fromEntries(estados.map((e) => [e.estado, e.n]))).toEqual({
            aprobado: 140 + 14,
            completado: 39,
            desaprobado: 3,
            en_curso: 21,
            no_iniciado: 16,
            vencido: 14,
          });

          // Cada matrícula es coherente: avance con sus lecciones completadas (RN-PRO-03), nota final
          // = mejor nota de sus intentos (RN-EVA-08) y respuestas correctas = nota (RN-EVA-03).
          const incoherentes = await tx.$queryRawUnsafe<unknown[]>(`
            SELECT m.id FROM matricula m JOIN empresa e ON e.id = m.empresa_id
            WHERE e.ruc = '${EMPRESA.ruc}' AND (
              m.avance_pct <> round((SELECT count(*) FROM progreso_leccion p WHERE p.matricula_id = m.id AND p.estado = 'completada') * 100.0 / 20)
              OR m.nota_final IS DISTINCT FROM (SELECT max(i.nota) FROM intento i WHERE i.matricula_id = m.id)
              OR m.intentos_usados <> (SELECT count(*) FROM intento i WHERE i.matricula_id = m.id)
              OR m.nota_minima <> e.nota_minima
              OR EXISTS (SELECT 1 FROM intento i WHERE i.matricula_id = m.id AND (
                   i.nota <> (SELECT count(*) FROM respuesta_intento r WHERE r.intento_id = i.id AND r.correcta)
                   OR i.aprobado <> (i.nota >= m.nota_minima)
                   OR jsonb_array_length(i.preguntas_sorteadas) <> 20))
              OR (m.estado = 'aprobado' AND m.nota_final < m.nota_minima)
              OR (m.estado IN ('completado', 'desaprobado') AND m.nota_final >= m.nota_minima))`);
          expect(incoherentes).toEqual([]);

          // P-188 (#496) y T-104 (#498): los intentos de una matrícula no repiten preguntas (RN-EVA-02).
          const repetidas = await tx.$queryRawUnsafe<unknown[]>(`
            SELECT i.matricula_id, p->>'pregunta_id' AS pregunta
            FROM intento i JOIN matricula m ON m.id = i.matricula_id
            JOIN empresa e ON e.id = m.empresa_id
            CROSS JOIN LATERAL jsonb_array_elements(i.preguntas_sorteadas) AS p
            WHERE e.ruc = '${EMPRESA.ruc}'
            GROUP BY 1, 2 HAVING count(*) > 1`);
          expect(repetidas).toEqual([]);

          // Una fila del Excel tal cual: Beatriz Ñahui, RCP, nota 19, 1 intento, vencido.
          const [beatriz] = CALIFICACIONES;
          expect(beatriz?.[0]).toBe('42810343');
          const rcp = await tx.matricula.findFirstOrThrow({
            where: {
              usuario: { nro_documento: '42810343' },
              curso: { codigo: 'RCP', empresa_id: null },
            },
          });
          expect(rcp).toMatchObject({ estado: 'vencido', intentos_usados: 1 });
          expect(rcp.nota_final?.toString()).toBe('19');

          // Con el contexto de Empresa Andina (RLS) se ven los 6 cursos y sus 247 matrículas.
          await aplicarAlcance(tx, { nivel: 'empresa', empresaId: rcp.empresa_id });
          const [visibles] = await tx.$queryRawUnsafe<{ cursos: number; matriculas: number }[]>(`
            SELECT (SELECT count(*)::int FROM curso WHERE empresa_id IS NULL AND codigo IN ('SST','EPP','ALT','LOTO','INC','RCP')) AS cursos,
                   (SELECT count(*)::int FROM matricula) AS matriculas`);
          expect(visibles).toEqual({ cursos: 6, matriculas: 247 });
          await tx.$executeRawUnsafe('RESET ROLE');

          // También carga con el contexto del sistema (como la API en un proceso de plataforma).
          await aplicarAlcance(tx, CONTEXTO_SISTEMA);
          await cargarSemillaEtapa1(tx);
          await tx.$executeRawUnsafe('RESET ROLE');
          expect(await contar(tx)).toEqual(primera);

          throw new Deshacer();
        },
        { timeout: 240_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }, 300_000);
});
