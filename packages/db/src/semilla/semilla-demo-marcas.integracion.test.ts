import { CATALOGO_CORREOS, CLAVE_MARCA_PREDETERMINADA, duenoDelAjuste } from '@novit/reglas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { CURSOS_COMPLETOS, MARCA_DEMO } from './datos-demo-marcas.js';
import { cargarSemilla } from './index.js';
import { cargarDemoMarcas } from './semilla-demo-marcas.js';

// T-172 (#625): la segunda marca sobre la semilla base, en una transacción que se deshace.

class Deshacer extends Error {}

/** Solo de esta prueba, en una transacción que no se guarda. */
const SECRETOS = { clave: 'SoloPrueba172', pin: '749306' };

describe('Carga de la segunda marca (T-172 #625)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('crea la marca sin envíos, exige las claves, repetir no cambia nada y completa los cursos después', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        const hoy = new Date();
        const envios = () =>
          Promise.all([tx.envioMensaje.count(), tx.notificacion.count(), tx.envioEncuesta.count()]);
        const antes = await envios();

        await expect(
          cargarDemoMarcas(tx, hoy, { clave: undefined, pin: undefined }),
        ).rejects.toThrow(/DEMO_MARCAS_CLAVE.*DEMO_MARCAS_PIN/);

        const primera = await cargarDemoMarcas(tx, hoy, SECRETOS);
        expect(primera.cuentas_creadas).toBe(36);
        expect(primera.cursos_pendientes).toEqual([...CURSOS_COMPLETOS]);
        expect(primera.matriculas).toBe(0);

        const marca = await tx.aseguradora.findUniqueOrThrow({
          where: { clave: MARCA_DEMO.clave },
          include: { empresas: { include: { automatizaciones: true } } },
        });
        expect(marca.empresas).toHaveLength(3);
        // Los cursos de siempre siguen en su marca.
        const sst = await tx.curso.findFirstOrThrow({
          where: { codigo: 'SST', empresa_id: null },
          include: { aseguradora: true },
        });
        expect(sst.aseguradora?.clave ?? CLAVE_MARCA_PREDETERMINADA).toBe(
          CLAVE_MARCA_PREDETERMINADA,
        );

        const personas = await tx.usuario.findMany({
          where: { empresa: { aseguradora_id: marca.id }, puesto_id: { not: null } },
        });
        expect(personas).toHaveLength(30);
        expect(personas.filter((p) => p.titular_id === null)).toHaveLength(12);
        expect(personas.every((p) => p.email?.endsWith('.test') && p.celular === null)).toBe(true);

        // RN-NOT-08: apagado todo correo que no sea fijo ni de la plataforma.
        const planes = marca.empresas.map((e) => e.id);
        for (const e of marca.empresas) {
          expect(e.automatizaciones.length).toBeGreaterThan(0);
          expect(e.automatizaciones.some((a) => a.activa || a.de_base)).toBe(false);
        }
        const ajustes = await tx.plantillaAjuste.findMany({
          where: { OR: [{ empresa_id: { in: planes } }, { aseguradora_id: marca.id }] },
          include: { plantilla: { select: { clave: true } } },
        });
        expect(ajustes.some((a) => a.activa !== false)).toBe(false);
        const esperados = CATALOGO_CORREOS.filter(
          (c) => !c.fija && !c.clave.startsWith('automatizacion_'),
        ).reduce((n, c) => n + { empresa: 3, aseguradora: 1, plataforma: 0 }[duenoDelAjuste(c)], 0);
        expect(ajustes).toHaveLength(esperados);

        // Segunda corrida sin claves: no hay cuentas por crear.
        const segunda = await cargarDemoMarcas(tx, hoy, { clave: undefined, pin: undefined });
        expect(segunda).toMatchObject({
          marca: 'existente',
          planes_creados: 0,
          cuentas_creadas: 0,
          correos_apagados: 0,
        });

        // Llegan los cursos de salud: la siguiente corrida arma los avances, una sola vez.
        const { categoria_id } = sst;
        for (const codigo of CURSOS_COMPLETOS) {
          const curso = await tx.curso.create({
            data: {
              aseguradora_id: marca.id,
              categoria_id,
              codigo,
              titulo: `Curso ${codigo} de prueba T-172`,
              descripcion: 'Curso de prueba.',
              portada_url: '/p.jpg',
              duracion_min: 20,
              nivel: 'basico',
              obligatorio: false,
              alto_riesgo: false,
              estado: 'publicado',
            },
          });
          await tx.modulo.create({
            data: {
              curso_id: curso.id,
              titulo: 'Módulo',
              orden: 1,
              lecciones: {
                create: [1, 2, 3].map((orden) => ({
                  titulo: `Lección ${String(orden)}`,
                  tipo: 'texto' as const,
                  duracion_min: 5,
                  orden,
                  contenido_texto: '<p>Prueba</p>',
                  permite_offline: false,
                  hash_contenido: 'b'.repeat(64),
                })),
              },
            },
          });
        }
        const tercera = await cargarDemoMarcas(tx, hoy, { clave: undefined, pin: undefined });
        expect(tercera.cursos_pendientes).toEqual([]);
        expect(tercera.matriculas).toBeGreaterThan(60);
        expect(tercera.certificados).toBeGreaterThan(20);
        const matriculas = await tx.matricula.findMany({
          where: { empresa_id: { in: planes } },
          include: { certificados: true },
        });
        // Sin fecha límite y sin certificados por vencer: ningún aviso programado las alcanza.
        expect(matriculas.every((m) => m.fecha_limite === null)).toBe(true);
        for (const m of matriculas) {
          expect(m.certificados).toHaveLength(m.estado === 'aprobado' ? 1 : 0);
          for (const c of m.certificados) expect(c.codigo).toMatch(/^SN-/);
          expect(Number(m.nota_final ?? 20)).toBeGreaterThanOrEqual(Number(m.nota_minima));
        }
        const cuarta = await cargarDemoMarcas(tx, hoy, { clave: undefined, pin: undefined });
        expect(cuarta).toMatchObject({ matriculas: 0, certificados: 0, correos_apagados: 0 });

        expect(await envios()).toEqual(antes);
        throw new Deshacer();
      },
      { timeout: 120_000, maxWait: 60_000 },
    );
    await expect(prueba).rejects.toThrow(Deshacer);
  }, 150_000);
});
