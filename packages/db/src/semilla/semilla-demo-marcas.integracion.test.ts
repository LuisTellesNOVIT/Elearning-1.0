import { CATALOGO_CORREOS, CLAVE_MARCA_PREDETERMINADA, duenoDelAjuste } from '@novit/reglas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { MARCA_DEMO, PLANES_DEMO } from './datos-demo-marcas.js';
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

  it('una sola corrida deja la demostración lista, sin envíos ni cambios en la otra marca, y repetir no cambia nada', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        const hoy = new Date();
        const envios = () =>
          Promise.all([
            tx.envioMensaje.count(),
            tx.notificacion.count(),
            // Las de la demostración ya están respondidas o vencidas: ninguna espera un recordatorio.
            tx.envioEncuesta.count({
              where: { estado: { in: ['programado', 'enviado', 'abierto'] } },
            }),
          ]);
        const antes = await envios();
        // Lo de la primera marca, fila por fila (los cursos, aparte: quedan reservados a ella).
        const deLaOtra = () =>
          tx.$queryRaw<{ t: string; n: bigint; h: string | null }[]>`
            WITH e AS (SELECT e.id FROM empresa e JOIN aseguradora a ON a.id = e.aseguradora_id
                       WHERE a.clave <> ${MARCA_DEMO.clave}),
                 u AS (SELECT id FROM usuario WHERE empresa_id IN (SELECT id FROM e))
            SELECT 'usuario' t, count(*) n, md5(string_agg(x::text, '' ORDER BY id)) h FROM usuario x WHERE id IN (SELECT id FROM u)
            UNION ALL SELECT 'matricula', count(*), md5(string_agg(x::text, '' ORDER BY id)) FROM matricula x WHERE empresa_id IN (SELECT id FROM e)
            UNION ALL SELECT 'certificado', count(*), md5(string_agg(x::text, '' ORDER BY id)) FROM certificado x WHERE empresa_id IN (SELECT id FROM e)
            UNION ALL SELECT 'puntos', count(*), md5(string_agg(x::text, '' ORDER BY id)) FROM registro_puntos x WHERE usuario_id IN (SELECT id FROM u)
            UNION ALL SELECT 'comunidad', count(*), md5(string_agg(x::text, '' ORDER BY id)) FROM comunidad x WHERE empresa_id IN (SELECT id FROM e)
            UNION ALL SELECT 'ruta', count(*), md5(string_agg(x::text, '' ORDER BY id)) FROM ruta x WHERE empresa_id IN (SELECT id FROM e)
            UNION ALL SELECT 'curso', count(*), md5(string_agg((to_jsonb(x) - 'aseguradora_id' - 'actualizado_en')::text, '' ORDER BY id))
              FROM curso x WHERE codigo IN ('SST', 'RCP', 'EPP', 'ALT', 'LOTO', 'INC')
            ORDER BY 1`;
        const otraMarca = await deLaOtra();

        await expect(
          cargarDemoMarcas(tx, hoy, { clave: undefined, pin: undefined }),
        ).rejects.toThrow(/DEMO_MARCAS_CLAVE.*DEMO_MARCAS_PIN/);

        const primera = await cargarDemoMarcas(tx, hoy, SECRETOS);
        expect(primera.cuentas_creadas).toBe(36);
        expect(primera).toMatchObject({
          comunidades: PLANES_DEMO.reduce((n, x) => n + x.comunidades.length, 0),
        });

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

        expect(await tx.curso.count({ where: { aseguradora_id: marca.id } })).toBe(20);
        expect(await tx.ruta.count({ where: { empresa_id: { in: planes } } })).toBe(15);

        // Segunda corrida sin claves: no hay cuentas por crear.
        const segunda = await cargarDemoMarcas(tx, hoy, { clave: undefined, pin: undefined });
        expect(segunda).toMatchObject({
          marca: 'existente',
          planes_creados: 0,
          cuentas_creadas: 0,
          correos_apagados: 0,
          matriculas: 0,
          certificados: 0,
          semanas_de_racha: 0,
          comunidades: 0,
          publicaciones: 0,
          encuestas_enviadas: 0,
        });

        const matriculas = await tx.matricula.findMany({
          where: { empresa_id: { in: planes } },
          include: { certificados: true, curso: true, intentos: true, usuario: true },
        });
        for (const m of matriculas) {
          expect(m.certificados).toHaveLength(m.estado === 'aprobado' ? 1 : 0);
          for (const c of m.certificados) expect(c.codigo).toMatch(/^SN-/);
          const evaluado = m.estado === 'aprobado' || m.estado === 'desaprobado';
          expect(m.intentos).toHaveLength(evaluado ? m.intentos_usados : 0);
          expect(Number(m.nota_final ?? 0) >= Number(m.nota_minima)).toBe(m.estado === 'aprobado');
          // RN-RUT-02: la ruta pone la fecha límite. RN-PRO-10: lo obligatorio no se autoinscribe.
          expect(m.fecha_limite === null).toBe(m.origen === 'autoinscripcion');
          if (m.curso.obligatorio) expect(m.origen).toBe('ruta');
        }
        // RN-REP-04: en cada plan hay obligatorios cumplidos y por cumplir, nunca todo ni nada.
        for (const plan of planes) {
          const suyas = matriculas.filter((m) => m.empresa_id === plan && m.curso.obligatorio);
          const cumplen = suyas.filter((m) => m.estado === 'aprobado').length / suyas.length;
          expect(cumplen).toBeGreaterThan(0.2);
          expect(cumplen).toBeLessThan(0.9);
        }
        for (const plan of planes) {
          // La lista del gestor empieza por el último emitido: no por el curso sensible.
          const ultimo = await tx.certificado.findFirstOrThrow({
            where: { empresa_id: plan },
            orderBy: [{ emitido_en: 'desc' }, { codigo: 'asc' }],
            include: { curso: true },
          });
          expect(ultimo.curso.codigo).not.toBe('ANIMO');
          expect(
            await tx.respuestaEncuesta.count({
              where: { envio: { usuario: { empresa_id: plan } } },
            }),
          ).toBeGreaterThan(4);
        }
        // «Mamá y bebé» solo para las familias con niños en casa.
        const conNinos = PLANES_DEMO.flatMap((x) =>
          x.familias.filter((f) => x.con_ninos.includes(f[0]?.dni ?? '')).flat(),
        ).map((a) => a.dni);
        expect(
          matriculas
            .filter((m) => m.curso.codigo === 'ANEMIA')
            .map((m) => m.usuario.nro_documento)
            .sort(),
        ).toEqual(conNinos.sort());

        expect(await deLaOtra()).toEqual(otraMarca);
        expect(await envios()).toEqual(antes);
        throw new Deshacer();
      },
      { timeout: 120_000, maxWait: 60_000 },
    );
    await expect(prueba).rejects.toThrow(Deshacer);
  }, 150_000);
});
