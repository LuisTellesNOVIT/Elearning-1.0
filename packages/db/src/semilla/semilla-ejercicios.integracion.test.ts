import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { CURSOS_EN_PARTES } from './datos-partes.js';
import { cargarSemilla } from './index.js';
import { agregarEjercicios, EJERCICIOS_LOTO } from './semilla-ejercicios.js';
import { reorganizarCurso } from './semilla-partes.js';
import { cargarVideos } from './semilla-videos.js';

// T-152 (#587): los ejercicios de LOTO, en una transacción que se deshace.

class Deshacer extends Error {}

describe('Ejercicios interactivos de LOTO (T-152, RN-CUR-05)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('agrega 3 lecciones en su lugar, recalcula las abiertas y no toca las terminadas', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        await cargarVideos(tx);
        const plan = CURSOS_EN_PARTES.find((c) => c.codigo === 'LOTO');
        if (!plan) throw new Error('Falta LOTO.');
        // Con 4 módulos todavía no se agregan.
        expect((await agregarEjercicios(tx)).accion).toBe('distinto');
        await reorganizarCurso(tx, plan);

        const curso = await tx.curso.findFirstOrThrow({
          where: { codigo: 'LOTO', empresa_id: null },
          include: { modulos: { orderBy: { orden: 'asc' }, include: { lecciones: true } } },
        });
        await tx.matricula.updateMany({
          where: { curso_id: curso.id, estado: { in: ['no_iniciado', 'en_curso'] } },
          data: { estado: 'cerrado' },
        });
        const terminadas = await tx.matricula.findMany({
          where: { curso_id: curso.id },
          orderBy: { id: 'asc' },
        });
        const persona = await tx.usuario.findFirstOrThrow({
          where: { empresa_id: { not: null }, matriculas: { none: { curso_id: curso.id } } },
        });
        const abierta = await tx.matricula.create({
          data: {
            empresa_id: persona.empresa_id ?? '',
            usuario_id: persona.id,
            curso_id: curso.id,
            origen: 'admin',
            estado: 'en_curso',
            avance_pct: 50,
            nota_minima: 14,
            version_curso: curso.version,
          },
        });
        for (const l of curso.modulos[0]?.lecciones ?? []) {
          await tx.progresoLeccion.create({
            data: { matricula_id: abierta.id, leccion_id: l.id, estado: 'completada' },
          });
        }

        expect(await agregarEjercicios(tx)).toEqual({
          accion: 'agregado',
          lecciones: 3,
          duracion_min: curso.duracion_min + 8,
          matriculas_recalculadas: 1,
        });
        const despues = await tx.modulo.findMany({
          where: { curso_id: curso.id },
          orderBy: { orden: 'asc' },
          include: { lecciones: { orderBy: { orden: 'asc' } } },
        });
        const cortos = despues.map((m) =>
          m.lecciones.map((l) => l.titulo.replace(/^\[MUESTRA\] /, '').split(':')[0]),
        );
        expect(cortos).toEqual([
          ['Video', 'Lectura', 'Ejercicio', 'Caso práctico'],
          ['Video', 'Lectura', 'Ejercicio', 'Caso práctico', 'Ejercicio'],
        ]);
        for (const m of despues) {
          expect(m.lecciones.map((l) => l.orden)).toEqual(m.lecciones.map((_, i) => i + 1));
        }
        const m = await tx.matricula.findUniqueOrThrow({ where: { id: abierta.id } });
        expect([Number(m.avance_pct), m.version_curso]).toEqual([33, curso.version + 1]);
        expect(
          await tx.matricula.findMany({
            where: { curso_id: curso.id, id: { not: abierta.id } },
            orderBy: { id: 'asc' },
          }),
        ).toEqual(terminadas);

        // Otra vez no cambia nada.
        expect((await agregarEjercicios(tx)).accion).toBe('al_dia');
        expect(EJERCICIOS_LOTO).toHaveLength(3);
        throw new Deshacer();
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
    await expect(prueba).rejects.toBeInstanceOf(Deshacer);
  }, 150_000);
});
