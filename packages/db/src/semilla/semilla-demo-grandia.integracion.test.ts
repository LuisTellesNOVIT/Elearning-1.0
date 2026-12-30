import { validarRuc } from '@novit/reglas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import {
  EMPRESAS_GRANDIA,
  GESTION_GRANDIA,
  GRANDIA_DEMO,
  LEADS_GRANDIA,
  SOLICITUDES_GRANDIA,
} from './datos-demo-grandia.js';
import { cargarSemilla } from './index.js';
import { activado, cargarDemoGrandia } from './semilla-demo-grandia.js';

// T-180 (#636): Grandia sobre la semilla base, en una transacción que se deshace.

class Deshacer extends Error {}

/** Solo de esta prueba, en una transacción que no se guarda. */
const SECRETOS = { clave: 'SoloPrueba180', pin: '749306' };
const trabajadores = EMPRESAS_GRANDIA.flatMap((e) => e.trabajadores);

describe('Carga de la demostración de Grandia (T-180 #636)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('RN-ORG-01: los RUC son válidos y nadie repite DNI ni nombre', () => {
    for (const ruc of [GRANDIA_DEMO.ruc, ...EMPRESAS_GRANDIA.map((e) => e.ruc)]) {
      expect(validarRuc(ruc).ok).toBe(true);
    }
    const dni = [...trabajadores, ...GESTION_GRANDIA, ...SOLICITUDES_GRANDIA].map((t) => t.dni);
    expect(new Set(dni).size).toBe(dni.length);
    const nombres = trabajadores.map((t) => [t.nombres, t.paterno, t.materno].join(' '));
    expect(new Set(nombres).size).toBe(nombres.length);
  });

  it('comparte los cursos de FeSeguros sin duplicarlos ni tocar sus datos, sin envíos, y repetir no cambia nada', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        const hoy = new Date();
        const envios = () => Promise.all([tx.envioMensaje.count(), tx.notificacion.count()]);
        const antes = await envios();
        const deLasOtras = () =>
          tx.$queryRaw<{ t: string; n: bigint; h: string | null }[]>`
            WITH e AS (SELECT e.id FROM empresa e JOIN aseguradora a ON a.id = e.aseguradora_id
                       WHERE a.clave <> ${GRANDIA_DEMO.clave}),
                 u AS (SELECT id FROM usuario WHERE empresa_id IN (SELECT id FROM e))
            SELECT 'usuario' t, count(*) n, md5(string_agg(x::text, '' ORDER BY id)) h FROM usuario x WHERE id IN (SELECT id FROM u)
            UNION ALL SELECT 'matricula', count(*), md5(string_agg(x::text, '' ORDER BY id)) FROM matricula x WHERE empresa_id IN (SELECT id FROM e)
            UNION ALL SELECT 'certificado', count(*), md5(string_agg(x::text, '' ORDER BY id)) FROM certificado x WHERE empresa_id IN (SELECT id FROM e)
            UNION ALL SELECT 'ruta', count(*), md5(string_agg(x::text, '' ORDER BY id)) FROM ruta x WHERE empresa_id IN (SELECT id FROM e)
            ORDER BY 1`;
        const otras = await deLasOtras();
        const cursos = await tx.curso.count({ where: { empresa_id: null } });

        await expect(
          cargarDemoGrandia(tx, hoy, { clave: undefined, pin: undefined }),
        ).rejects.toThrow(/DEMO_MARCAS_CLAVE.*DEMO_MARCAS_PIN/);

        const primera = await cargarDemoGrandia(tx, hoy, SECRETOS);
        expect(primera).toMatchObject({
          cuentas_creadas: trabajadores.length + GESTION_GRANDIA.length,
          leads: LEADS_GRANDIA.length,
          solicitudes: SOLICITUDES_GRANDIA.length,
        });
        expect(primera.matriculas).toBeGreaterThan(trabajadores.length);

        expect(await tx.curso.count({ where: { empresa_id: null } })).toBe(cursos);
        const sst = await tx.curso.findFirstOrThrow({ where: { codigo: 'SST', empresa_id: null } });
        expect(sst).toMatchObject({ aseguradora_id: null, aseguradora_tipo: 'seguros' });

        const marca = await tx.aseguradora.findUniqueOrThrow({
          where: { clave: GRANDIA_DEMO.clave },
          include: { empresas: { include: { automatizaciones: true, enlace_activacion: true } } },
        });
        expect(marca.curso_base_id).toBe(sst.id);
        expect(marca.empresas).toHaveLength(EMPRESAS_GRANDIA.length);
        for (const e of marca.empresas) {
          expect(e.enlace_activacion?.url).not.toMatch(/feseguros/i);
          expect(e.automatizaciones.some((a) => a.activa || a.de_base)).toBe(false);
        }
        const empresas = marca.empresas.map((e) => e.id);
        const ajustes = await tx.plantillaAjuste.findMany({
          where: { OR: [{ empresa_id: { in: empresas } }, { aseguradora_id: marca.id }] },
        });
        expect(ajustes.length).toBeGreaterThan(0);
        expect(ajustes.some((a) => a.activa !== false)).toBe(false);

        // RN-ACT-01: quien no se activó está solo en la planilla, sin correo ni PIN.
        const personas = await tx.usuario.findMany({
          where: { empresa_id: { in: empresas }, puesto_id: { not: null } },
          include: { activacion: true },
        });
        for (const e of EMPRESAS_GRANDIA) {
          for (const t of e.trabajadores) {
            const u = personas.find((x) => x.nro_documento === t.dni);
            if (activado(e, t)) {
              expect(u).toMatchObject({ estado: 'activo', activacion: { paso: 'completada' } });
              expect(u?.email).toMatch(/\.test$/);
            } else {
              expect(u).toMatchObject({
                estado: 'pre_matriculado',
                email: null,
                pin_hash: null,
                activacion: null,
              });
            }
          }
        }
        const certificados = await tx.certificado.findMany({
          where: { empresa_id: { in: empresas } },
        });
        expect(certificados.length).toBeGreaterThan(0);
        for (const c of certificados) expect(c.codigo).toMatch(/^GR-/);

        const segunda = await cargarDemoGrandia(tx, hoy, { clave: undefined, pin: undefined });
        const { marca: estado, ...cantidades } = segunda;
        expect(estado).toBe('existente');
        expect(Object.values(cantidades).every((n) => n === 0)).toBe(true);

        expect(await deLasOtras()).toEqual(otras);
        expect(await envios()).toEqual(antes);
        throw new Deshacer();
      },
      { timeout: 280_000, maxWait: 60_000 },
    );
    await expect(prueba).rejects.toThrow(Deshacer);
  }, 330_000);
});
