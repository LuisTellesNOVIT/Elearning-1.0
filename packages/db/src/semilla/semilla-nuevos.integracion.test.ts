import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { CURSOS_NUEVOS } from './datos-nuevos.js';
import { cargarSemilla } from './index.js';
import { RUTAS_NUEVAS } from './rutas-nuevas.js';
import { cargarCursosNuevos, cargarRutasNuevas } from './semilla-nuevos.js';

// T-156 (#593): los cursos nuevos sobre la semilla base, en una transacción que se deshace.

class Deshacer extends Error {}

describe('Carga de los cursos nuevos (T-156 #593)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('crea los cursos completos, sin matrículas ni cambios en los demás, y repetir no cambia nada', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        const codigos = CURSOS_NUEVOS.map((c) => c.codigo);
        const otros = () =>
          tx.curso.findMany({ where: { codigo: { notIn: codigos } }, orderBy: { id: 'asc' } });
        const antes = await otros();
        const matriculas = await tx.matricula.count();

        expect(await cargarCursosNuevos(tx)).toEqual(
          codigos.map((codigo) => ({
            codigo,
            curso: 'creado',
            partes: 'reorganizado',
            ejercicios: 'agregado',
            preguntas: 60,
          })),
        );
        const leer = () =>
          tx.curso.findMany({
            where: { codigo: { in: codigos } },
            orderBy: { codigo: 'asc' },
            include: {
              evaluacion: true,
              banco: { include: { _count: { select: { preguntas: true } } } },
              modulos: {
                orderBy: { orden: 'asc' },
                include: { lecciones: { orderBy: { orden: 'asc' } } },
              },
            },
          });
        const cursos = await leer();
        expect(cursos).toHaveLength(12);
        for (const c of cursos) {
          expect(c.estado).toBe('publicado');
          expect(c.evaluacion).not.toBeNull();
          expect(c.banco?._count.preguntas).toBe(60);
          expect(c.duracion_min).toBe(26);
          expect(c.modulos).toHaveLength(2);
          const lecciones = c.modulos.flatMap((m) => m.lecciones);
          expect(lecciones).toHaveLength(9);
          expect(lecciones.filter((l) => l.tipo === 'video' && l.recurso_id)).toHaveLength(2);
          expect(lecciones.filter((l) => l.titulo.includes('Ejercicio: '))).toHaveLength(3);
        }
        expect(await otros()).toEqual(antes);
        expect(await tx.matricula.count()).toBe(matriculas);

        const otra = await cargarCursosNuevos(tx);
        expect(otra.map((r) => [r.curso, r.partes, r.ejercicios])).toEqual(
          Array(12).fill(['editado', 'al_dia', 'al_dia']),
        );
        expect(await leer()).toEqual(cursos);

        // T-166 (#613): las rutas van activas y sin asignar, y repetir no las toca.
        const nombres = RUTAS_NUEVAS.map((r) => r.nombre);
        const asignadas = await tx.rutaAsignacion.count();
        expect((await cargarRutasNuevas(tx)).map((r) => [r.nombre, r.accion])).toEqual(
          nombres.map((n) => [n, 'creada']),
        );
        const leerRutas = () =>
          tx.ruta.findMany({
            where: { nombre: { in: nombres } },
            orderBy: { id: 'asc' },
            include: {
              cursos: {
                orderBy: { orden: 'asc' },
                include: { curso: { select: { codigo: true } } },
              },
            },
          });
        const rutas = await leerRutas();
        expect(rutas.map((r) => [r.estado, r.cursos.map((c) => c.curso.codigo)])).toEqual(
          RUTAS_NUEVAS.map((r) => ['activa', r.cursos]),
        );
        for (const { cursos: pasos } of rutas) {
          expect(pasos.map((c) => c.prerrequisito_curso_id)).toEqual(
            pasos.map((_, i) => pasos[i - 1]?.curso_id ?? null),
          );
        }
        expect((await cargarRutasNuevas(tx)).map((r) => r.accion)).toEqual(
          nombres.map(() => 'existente'),
        );
        expect(await leerRutas()).toEqual(rutas);
        expect(await leer()).toEqual(cursos);
        expect(await tx.rutaAsignacion.count()).toBe(asignadas);
        expect(await tx.matricula.count()).toBe(matriculas);
        throw new Deshacer();
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
    await expect(prueba).rejects.toBeInstanceOf(Deshacer);
  }, 120_000);
});
