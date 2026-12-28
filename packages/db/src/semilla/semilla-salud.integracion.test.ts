import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { CATEGORIAS_SALUD } from './datos-etapa-1.js';
import { CURSOS_ANUNCIADOS, CURSOS_SALUD } from './datos-salud.js';
import { cargarSemilla } from './index.js';
import { RUTAS_SALUD } from './rutas-salud.js';
import { cargarCursosSalud, cargarRutasSalud } from './semilla-salud.js';

// T-174 (#627): los cursos de salud sobre la semilla base, en una transacción que se deshace.

class Deshacer extends Error {}
// Las pruebas de semillas se turnan: la espera cuenta dentro de la transacción.
const ESPERA = { timeout: 180_000, maxWait: 30_000 };

describe('Carga de los cursos de salud (T-174 #627)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('sin una aseguradora de salud no carga nada: los cursos se verían en todas las marcas', async () => {
    const prueba = cliente.$transaction(async (tx) => {
      await serializarSemilla(tx);
      await tx.aseguradora.updateMany({ where: { tipo: 'iafas' }, data: { tipo: 'seguros' } });
      await expect(cargarCursosSalud(tx)).rejects.toThrow('una sola aseguradora de tipo «iafas»');
      throw new Deshacer();
    }, ESPERA);
    await expect(prueba).rejects.toBeInstanceOf(Deshacer);
  }, 200_000);

  it('carga 6 completos y 14 anunciados solo para su marca, con rutas por plan y sin tocar lo demás', async () => {
    const prueba = cliente.$transaction(async (tx) => {
      await serializarSemilla(tx);
      await cargarSemilla(tx);
      const marca =
        (await tx.aseguradora.findFirst({ where: { tipo: 'iafas' } })) ??
        (await tx.aseguradora.create({
          data: {
            clave: 'salud-t174',
            tipo: 'iafas',
            ruc: '20999999174',
            razon_social: 'Salud de prueba',
            nombre_portal: 'Escuela de Salud',
            dominio: 'salud-t174.test',
            logo_url: '/logo.svg',
            color_primario: '#2A7B40',
            estado: 'activa',
          },
        }));
      const planes = await Promise.all(
        ['Plan Uno', 'Plan Dos', 'Plan Tres'].map((razon_social) =>
          tx.empresa.create({
            data: {
              aseguradora_id: marca.id,
              tipo: 'plan_salud',
              razon_social,
              origen: 'manual',
              estado: 'activa',
            },
          }),
        ),
      );
      const codigos = [...CURSOS_SALUD, ...CURSOS_ANUNCIADOS].map((c) => c.codigo);
      const otros = () =>
        tx.curso.findMany({ where: { codigo: { notIn: codigos } }, orderBy: { id: 'asc' } });
      const antes = await otros();
      const conteos = async () => [
        await tx.matricula.count(),
        await tx.rutaAsignacion.count(),
        await tx.notificacion.count(),
      ];
      const sinAvisos = await conteos();

      expect(await cargarCursosSalud(tx)).toEqual([
        ...CURSOS_SALUD.map(({ codigo }) => ({
          codigo,
          curso: 'creado',
          partes: 'reorganizado',
          ejercicios: 'agregado',
          preguntas: 60,
        })),
        ...CURSOS_ANUNCIADOS.map(({ codigo }) => ({ codigo, curso: 'anunciado' })),
      ]);
      const leer = () =>
        tx.curso.findMany({
          where: { codigo: { in: codigos } },
          orderBy: { codigo: 'asc' },
          include: {
            categoria: { select: { nombre: true } },
            evaluacion: true,
            banco: { include: { _count: { select: { preguntas: true } } } },
            modulos: {
              orderBy: { orden: 'asc' },
              include: { lecciones: { orderBy: { orden: 'asc' } } },
            },
          },
        });
      const cursos = await leer();
      expect(cursos).toHaveLength(20);
      for (const c of cursos) {
        expect(c.aseguradora_id).toBe(marca.id);
        expect(c.duracion_min).toBe(26);
        expect(CATEGORIAS_SALUD).toContain(c.categoria.nombre);
        if (c.estado === 'anunciado') {
          expect([c.modulos.length, c.banco, c.evaluacion]).toEqual([0, null, null]);
          continue;
        }
        expect(c.estado).toBe('publicado');
        expect(c.evaluacion).not.toBeNull();
        expect(c.banco?._count.preguntas).toBe(60);
        expect(c.modulos).toHaveLength(2);
        const lecciones = c.modulos.flatMap((m) => m.lecciones);
        expect(lecciones).toHaveLength(9);
        expect(lecciones.filter((l) => l.tipo === 'video' && l.recurso_id)).toHaveLength(2);
        const ejercicios = lecciones.filter((l) => l.titulo.includes('Ejercicio: '));
        expect(ejercicios).toHaveLength(3);
        for (const l of ejercicios) expect(l.contenido_texto).not.toContain('tu equipo');
      }
      expect(cursos.filter((c) => c.estado === 'anunciado')).toHaveLength(14);

      await cargarRutasSalud(tx);
      const leerRutas = () =>
        tx.ruta.findMany({
          where: { empresa_id: { in: planes.map((p) => p.id) } },
          orderBy: [{ empresa_id: 'asc' }, { nombre: 'asc' }],
          include: {
            cursos: {
              orderBy: { orden: 'asc' },
              include: { curso: { select: { codigo: true } } },
            },
          },
        });
      const rutas = await leerRutas();
      expect(rutas).toHaveLength(15);
      for (const r of rutas) {
        expect(r.estado).toBe('activa');
        expect(r.cursos.map((c) => c.curso.codigo)).toEqual(
          RUTAS_SALUD.find((x) => x.nombre === r.nombre)?.cursos,
        );
        // RN-RUT-04: sin prerrequisitos, nadie queda bloqueado.
        for (const c of r.cursos) expect(c.prerrequisito_curso_id).toBeNull();
      }

      const otra = await cargarCursosSalud(tx);
      expect(otra.map((r) => r.curso)).toEqual([
        ...Array<string>(6).fill('editado'),
        ...Array<string>(14).fill('existente'),
      ]);
      expect(new Set((await cargarRutasSalud(tx)).map((r) => r.accion))).toEqual(
        new Set(['existente']),
      );
      expect(await leer()).toEqual(cursos);
      expect(await leerRutas()).toEqual(rutas);
      expect(await otros()).toEqual(antes);
      expect(await conteos()).toEqual(sinAvisos);
      throw new Deshacer();
    }, ESPERA);
    await expect(prueba).rejects.toBeInstanceOf(Deshacer);
  }, 200_000);
});
