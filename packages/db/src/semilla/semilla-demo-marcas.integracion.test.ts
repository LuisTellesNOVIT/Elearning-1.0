import {
  CATALOGO_CORREOS,
  CLAVE_MARCA_PREDETERMINADA,
  duenoDelAjuste,
  validarRuc,
} from '@novit/reglas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import {
  CLIENTES_DEMO,
  EMPRESAS_DEMO,
  ESTADOS_DEMO,
  GESTION_DEMO,
  MARCA_DEMO,
  PLANES_DEMO,
} from './datos-demo-marcas.js';
import { cargarSemilla } from './index.js';
import { cargarDemoMarcas } from './semilla-demo-marcas.js';

// T-172 (#625): la segunda marca sobre la semilla base, en una transacción que se deshace.

class Deshacer extends Error {}

/** Solo de esta prueba, en una transacción que no se guarda. */
const SECRETOS = { clave: 'SoloPrueba172', pin: '749306' };

const personasDemo = EMPRESAS_DEMO.reduce((n, x) => n + x.familias.flat().length, 0);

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
        expect(primera.cuentas_creadas).toBe(personasDemo + GESTION_DEMO.length);
        expect(primera).toMatchObject({
          comunidades: EMPRESAS_DEMO.reduce((n, x) => n + x.comunidades.length, 0),
        });

        const marca = await tx.aseguradora.findUniqueOrThrow({
          where: { clave: MARCA_DEMO.clave },
          include: { empresas: { include: { automatizaciones: true } } },
        });
        expect(marca.empresas).toHaveLength(EMPRESAS_DEMO.length);
        // RN-ORG-10: cada empresa cliente con su RUC y el plan que contrató.
        const clientes = marca.empresas.filter((e) => e.tipo === 'cliente');
        expect(clientes).toHaveLength(CLIENTES_DEMO.length);
        for (const e of clientes) {
          expect(validarRuc(e.ruc).ok).toBe(true);
          expect(marca.empresas.find((x) => x.id === e.plan_id)?.tipo).toBe('plan_salud');
        }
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
        expect(personas).toHaveLength(personasDemo);
        expect(personas.filter((p) => p.titular_id === null)).toHaveLength(
          EMPRESAS_DEMO.reduce((n, x) => n + x.familias.length, 0),
        );
        const nombres = personas.map((p) =>
          [p.nombres, p.apellido_paterno, p.apellido_materno].join(' '),
        );
        expect(new Set(nombres).size).toBe(nombres.length);
        for (const p of personas) {
          const estado = ESTADOS_DEMO[p.nro_documento] ?? 'activo';
          expect(p).toMatchObject({ estado, celular: null });
          if (estado === 'pre_matriculado')
            expect(p).toMatchObject({ email: null, pin_hash: null });
          else expect(p.email).toMatch(/\.test$/);
        }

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
        ).reduce(
          (n, c) =>
            n + { empresa: EMPRESAS_DEMO.length, aseguradora: 1, plataforma: 0 }[duenoDelAjuste(c)],
          0,
        );
        expect(ajustes).toHaveLength(esperados);

        expect(await tx.curso.count({ where: { aseguradora_id: marca.id } })).toBe(20);
        expect(await tx.ruta.count({ where: { empresa_id: { in: planes } } })).toBe(
          5 * EMPRESAS_DEMO.length,
        );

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
          resenas: 0,
        });

        const matriculas = await tx.matricula.findMany({
          where: { empresa_id: { in: planes } },
          include: { certificados: true, curso: true, intentos: true, usuario: true },
        });
        const aprobo = (m: { estado: string }) => m.estado === 'aprobado' || m.estado === 'vencido';
        for (const estado of ['no_iniciado', 'en_curso', 'aprobado', 'desaprobado', 'vencido']) {
          expect(matriculas.some((m) => m.estado === estado)).toBe(true);
        }
        expect(matriculas.some((m) => m.certificados.some((c) => c.estado === 'por_vencer'))).toBe(
          true,
        );
        // RN-SEG-15: en los planes, quien gestiona ve cifras del curso sensible y no «Menos de 5».
        for (const e of marca.empresas.filter((x) => x.tipo === 'plan_salud')) {
          const suyas = matriculas.filter(
            (m) => m.empresa_id === e.id && m.curso.sensible && m.usuario.estado !== 'inactivo',
          );
          const terminaron = suyas.filter((m) => m.estado === 'aprobado').length;
          expect(terminaron).toBeGreaterThanOrEqual(5);
          expect(suyas.length - terminaron).toBeGreaterThanOrEqual(5);
        }
        for (const m of matriculas) {
          expect(m.certificados).toHaveLength(aprobo(m) ? 1 : 0);
          for (const c of m.certificados) expect(c.codigo).toMatch(/^SN-/);
          const evaluado = aprobo(m) || m.estado === 'desaprobado';
          expect(m.intentos).toHaveLength(evaluado ? m.intentos_usados : 0);
          expect(Number(m.nota_final ?? 0) >= Number(m.nota_minima)).toBe(aprobo(m));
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
      { timeout: 280_000, maxWait: 60_000 },
    );
    await expect(prueba).rejects.toThrow(Deshacer);
  }, 330_000);
});
