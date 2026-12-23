import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { CURSOS_EN_PARTES } from './datos-partes.js';
import { reorganizarCurso } from './semilla-partes.js';
import { cargarSemillaEtapa1 } from './semilla-etapa-1.js';
import { cargarSemillaEtapa0, type ClienteTransaccion } from './semilla.js';
import type { CursoEnPartes } from './partes.js';

// T-125 y T-127: los cursos pasan a 2 partes sobre la semilla real, en una transacción que se deshace.

class Deshacer extends Error {}

/** Reorganiza el curso y comprueba lo que cambia y lo que no. */
async function comprobar(tx: ClienteTransaccion, plan: CursoEnPartes): Promise<void> {
  const curso = await tx.curso.findFirstOrThrow({
    where: { codigo: plan.codigo, empresa_id: null },
    include: { modulos: { include: { lecciones: true } } },
  });
  const terminadas = () =>
    tx.matricula.findMany({
      where: { curso_id: curso.id, estado: { notIn: ['no_iniciado', 'en_curso'] } },
      orderBy: { id: 'asc' },
    });
  const antes = await terminadas();
  expect(antes.length).toBeGreaterThan(0);
  const retirada = curso.modulos
    .flatMap((m) => m.lecciones)
    .find((l) => !plan.partes.some((p) => p.lecciones.some((x) => x.desde === l.titulo)));
  const { usuario_id } = antes[0] ?? { usuario_id: '' };
  const nota = await tx.notaPersonal.create({
    data: { usuario_id, leccion_id: retirada?.id ?? '', segundo: 5, texto: 'Mi nota' },
  });

  expect(await reorganizarCurso(tx, plan)).toMatchObject({
    accion: 'reorganizado',
    lecciones: 6,
    retiradas: 14,
    notas_movidas: 1,
  });

  const modulos = await tx.modulo.findMany({
    where: { curso_id: curso.id },
    orderBy: { orden: 'asc' },
    include: { lecciones: { orderBy: { orden: 'asc' } } },
  });
  expect(modulos.map((m) => [m.titulo, m.lecciones.map((l) => l.titulo)])).toEqual(
    plan.partes.map((p) => [p.titulo, p.lecciones.map((l) => l.titulo)]),
  );
  expect(await terminadas()).toEqual(antes);
  const nuevo = plan.partes.flatMap((p) => p.lecciones).find((l) => l.video);
  const conVideoNuevo = modulos.flatMap((m) => m.lecciones).find((l) => l.titulo === nuevo?.titulo);
  const movida = await tx.notaPersonal.findUniqueOrThrow({ where: { id: nota.id } });
  expect(movida).toMatchObject({
    texto: 'Mi nota',
    segundo: null,
    leccion_id: conVideoNuevo?.id,
  });
  // Las abiertas solo pueden conservar el video que no cambió: 0 % o 1 de 6.
  const abiertas = await tx.matricula.findMany({
    where: { curso_id: curso.id, estado: { in: ['no_iniciado', 'en_curso'] } },
  });
  for (const m of abiertas) {
    expect([0, 17]).toContain(Number(m.avance_pct));
    expect(m.version_curso).toBe(curso.version + 1);
  }

  expect((await reorganizarCurso(tx, plan)).accion).toBe('al_dia');
  await tx.modulo.update({
    where: { id: modulos[0]?.id ?? '' },
    data: { titulo: 'Editado en la consola' },
  });
  expect((await reorganizarCurso(tx, plan)).accion).toBe('distinto');
}

describe('Cursos en 2 partes (T-125, T-127, RN-CUR-05)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('retira 14 lecciones por curso, conserva terminadas, certificados y notas, y recalcula las abiertas', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemillaEtapa0(tx);
        await cargarSemillaEtapa1(tx);
        for (const plan of CURSOS_EN_PARTES) await comprobar(tx, plan);
        throw new Deshacer();
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
    await expect(prueba).rejects.toThrow(Deshacer);
  }, 150_000);
});
