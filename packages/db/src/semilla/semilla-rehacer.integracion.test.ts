import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { CURSOS_CATALOGO } from './datos-catalogo.js';
import { CURSOS_REHECHOS } from './datos-rehacer.js';
import { cargarSemilla } from './index.js';
import { cargarSemillaCatalogo } from './semilla-catalogo.js';
import { rehacerCurso } from './semilla-rehacer.js';
import { cargarVideos } from './semilla-videos.js';

// T-130 (#551): cinco cursos del catálogo pasan a 2 partes, en una transacción que se deshace.

class Deshacer extends Error {}

describe('Cursos del catálogo rehechos en 2 partes (T-130, RN-CUR-05)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('reemplaza el relleno, conserva banco y matrículas, y no toca cursos empezados o editados', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        const codigos = CURSOS_REHECHOS.map((c) => c.codigo);
        await cargarSemillaCatalogo(tx, {
          cursos: CURSOS_CATALOGO.filter((c) => codigos.includes(c.codigo)),
          rutas: [],
        });
        await cargarVideos(tx);
        const persona = await tx.matricula.findFirstOrThrow();

        for (const plan of CURSOS_REHECHOS) {
          const antes = await tx.curso.findFirstOrThrow({
            where: { codigo: plan.codigo },
            include: { banco: true, evaluacion: true },
          });
          const { id: matricula_id } = await tx.matricula.create({
            data: {
              ...persona,
              id: undefined,
              curso_id: antes.id,
              estado: 'no_iniciado',
              avance_pct: 0,
              version_curso: antes.version,
              iniciado_en: null,
              completado_en: null,
            },
          });

          // Alguien lo empezó: no se toca.
          await tx.matricula.update({ where: { id: matricula_id }, data: { avance_pct: 20 } });
          expect((await rehacerCurso(tx, plan)).accion, plan.codigo).toBe('distinto');
          await tx.matricula.update({ where: { id: matricula_id }, data: { avance_pct: 0 } });

          // Vio parte de un video: tampoco.
          const leccion = await tx.leccion.findFirstOrThrow({
            where: { modulo: { curso_id: antes.id } },
          });
          const { id: progreso_id } = await tx.progresoLeccion.create({
            data: { matricula_id, leccion_id: leccion.id, estado: 'en_curso', posicion_seg: 5 },
          });
          expect((await rehacerCurso(tx, plan)).accion, plan.codigo).toBe('distinto');

          // Solo la abrió, con 0 %: se reorganiza y la matrícula sigue en curso.
          await tx.progresoLeccion.update({
            where: { id: progreso_id },
            data: { posicion_seg: 0 },
          });
          await tx.matricula.update({
            where: { id: matricula_id },
            data: { estado: 'en_curso', iniciado_en: new Date() },
          });

          expect(await rehacerCurso(tx, plan), plan.codigo).toMatchObject({
            accion: 'reorganizado',
            lecciones: 6,
            matriculas_recalculadas: 1,
          });
          const ahora = await tx.curso.findUniqueOrThrow({
            where: { id: antes.id },
            include: {
              banco: true,
              evaluacion: true,
              modulos: {
                orderBy: { orden: 'asc' },
                include: { lecciones: { orderBy: { orden: 'asc' } } },
              },
            },
          });
          expect(ahora.titulo).toBe(plan.titulo ?? antes.titulo);
          expect(ahora.titulo).not.toMatch(/PDF|PPT/);
          expect(ahora.banco).toEqual(antes.banco);
          expect(ahora.evaluacion).toEqual(antes.evaluacion);
          expect(ahora.duracion_min).toBe(18);
          expect(ahora.modulos.map((m) => m.lecciones.map((l) => l.tipo))).toEqual([
            ['video', 'texto', 'texto'],
            ['video', 'texto', 'texto'],
          ]);
          const matricula = await tx.matricula.findUniqueOrThrow({ where: { id: matricula_id } });
          expect(matricula.version_curso).toBe(antes.version + 1);
          expect(matricula.estado).toBe('en_curso');

          expect((await rehacerCurso(tx, plan)).accion).toBe('al_dia');
          await tx.modulo.update({
            where: { id: ahora.modulos[0]?.id ?? '' },
            data: { titulo: 'Editado en la consola' },
          });
          expect((await rehacerCurso(tx, plan)).accion).toBe('distinto');
        }
        throw new Deshacer();
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
    await expect(prueba).rejects.toThrow(Deshacer);
  }, 150_000);
});
