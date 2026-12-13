import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serializarSemilla } from '../pruebas/semilla.js';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  crearClientePrisma,
  type PrismaClient,
} from '../index.js';
import { EMPRESA } from './datos-etapa-0.js';
import { PLANTILLAS } from './datos-etapa-2.js';
import { cargarSemillaEtapa0, type ClienteTransaccion } from './semilla.js';
import { cargarSemillaEtapa1 } from './semilla-etapa-1.js';
import { cargarSemillaEtapa2 } from './semilla-etapa-2.js';

// Carga real de la semilla de la etapa 2 (#192) sobre las de las etapas 0 y 1, dos veces, en una
// transacción que se deshace al final: 168 certificados, 28 recertificaciones, plantillas e
// integraciones; idempotente y con los estados del Excel a la fecha de corte 04/12/2026.

class Deshacer extends Error {}

const TABLAS = [
  'certificado',
  'recertificacion',
  'matricula',
  'plantilla_mensaje',
  'integracion',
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

async function huella(tx: ClienteTransaccion): Promise<unknown> {
  return tx.$queryRawUnsafe(`
    SELECT c.codigo, c.estado::text, c.nota::text, c.emitido_en, c.vence_en, c.hash_verificacion,
           r.generada_en, m.estado::text AS recert_estado, m.origen::text AS recert_origen
    FROM certificado c JOIN empresa e ON e.id = c.empresa_id
    LEFT JOIN recertificacion r ON r.certificado_anterior_id = c.id
    LEFT JOIN matricula m ON m.id = r.matricula_nueva_id
    WHERE e.ruc = '${EMPRESA.ruc}' ORDER BY c.codigo`);
}

describe('Carga de la semilla de la etapa 2 en PostgreSQL (#192)', () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('carga 168 certificados y 28 recertificaciones con los estados del Excel, y una segunda carga no cambia nada', async () => {
    await expect(
      cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          await cargarSemillaEtapa0(tx);
          await cargarSemillaEtapa1(tx);
          const antes = await contar(tx);
          const resumen = await cargarSemillaEtapa2(tx);
          const primera = await contar(tx);
          const huellaPrimera = await huella(tx);

          await cargarSemillaEtapa2(tx);
          expect(await contar(tx)).toEqual(primera);
          expect(await huella(tx)).toEqual(huellaPrimera);
          // La semilla de la etapa 1 tampoco se confunde con las matrículas de recertificación.
          await cargarSemillaEtapa1(tx);
          expect(await contar(tx)).toEqual(primera);
          expect(await huella(tx)).toEqual(huellaPrimera);

          expect(resumen).toEqual({
            certificados: 168,
            recertificaciones: 28,
            plantillas: PLANTILLAS.length,
            integraciones: 4,
          });
          expect(primera.recertificacion - antes.recertificacion).toBe(28);
          expect(primera.matricula - antes.matricula).toBe(28);

          // Estados a la fecha de corte: 140 vigentes, 14 por vencer y 14 vencidos; y coinciden con
          // RN-CER-04 calculado en la base con «hoy» = 04/12/2026 y la alerta de la empresa.
          const estados = await tx.$queryRawUnsafe<{ estado: string; n: number }[]>(`
            SELECT c.estado::text, count(*)::int AS n FROM certificado c JOIN empresa e ON e.id = c.empresa_id
            WHERE e.ruc = '${EMPRESA.ruc}' GROUP BY 1 ORDER BY 1`);
          expect(Object.fromEntries(estados.map((e) => [e.estado, e.n]))).toEqual({
            vigente: 140,
            por_vencer: 14,
            vencido: 14,
          });
          const incoherentes = await tx.$queryRawUnsafe<unknown[]>(`
            SELECT c.codigo FROM certificado c
            JOIN empresa e ON e.id = c.empresa_id
            JOIN matricula m ON m.id = c.matricula_id
            WHERE e.ruc = '${EMPRESA.ruc}' AND (
              c.estado::text <> CASE WHEN c.vence_en < DATE '2026-12-04' THEN 'vencido'
                                     WHEN c.vence_en - DATE '2026-12-04' <= e.alerta_vencimiento_dias THEN 'por_vencer'
                                     ELSE 'vigente' END
              OR c.vence_en <> (c.emitido_en + make_interval(months => e.vigencia_certificado_meses))::date
              OR c.nota <> m.nota_final
              OR c.emitido_en <> (SELECT max(i.enviado_en)::date FROM intento i WHERE i.matricula_id = m.id)
              OR m.estado::text <> CASE c.estado WHEN 'vencido' THEN 'vencido' ELSE 'aprobado' END
              OR m.origen = 'recertificacion')`);
          expect(incoherentes).toEqual([]);

          // #166 y #25: cada por vencer y cada vencido tiene su matrícula de recertificación sin iniciar.
          const recert = await tx.$queryRawUnsafe<{ estado: string; n: number }[]>(`
            SELECT c.estado::text, count(*)::int AS n FROM certificado c
            JOIN recertificacion r ON r.certificado_anterior_id = c.id
            JOIN matricula m ON m.id = r.matricula_nueva_id
            WHERE m.origen = 'recertificacion' AND m.estado = 'no_iniciado' AND m.avance_pct = 0
              AND r.generada_en < TIMESTAMPTZ '2026-12-04 05:05:00+00'
            GROUP BY 1 ORDER BY 1`);
          expect(Object.fromEntries(recert.map((e) => [e.estado, e.n]))).toEqual({
            por_vencer: 14,
            vencido: 14,
          });

          // Una fila del Excel: Beatriz Ñahui, RCP, nota 19, evaluada el 13/11/2025, vencido.
          const beatriz = await tx.certificado.findFirstOrThrow({
            where: { usuario: { nro_documento: '42810343' }, curso: { codigo: 'RCP' } },
          });
          expect(beatriz.codigo).toMatch(/^FS-RCP-2025-[0-9A-HJKMNP-TV-Z]{8}$/);
          expect(beatriz.estado).toBe('vencido');
          expect(beatriz.emitido_en.toISOString().slice(0, 10)).toBe('2025-11-13');
          expect(beatriz.vence_en.toISOString().slice(0, 10)).toBe('2026-11-13');

          // Plantillas y filas de integración (decisión #133), sin secretos; WhatsApp sin aprobar.
          const whatsapp = await tx.plantillaMensaje.findMany({ where: { canal: 'whatsapp' } });
          expect(whatsapp.every((p) => !p.activa && p.meta_template === null)).toBe(true);
          const integraciones = await tx.integracion.findMany({
            orderBy: { tipo: 'asc' },
            select: {
              tipo: true,
              aseguradora_id: true,
              estado: true,
              activa: true,
              secretos_cifrados: true,
            },
          });
          expect(integraciones.map((i) => [i.tipo, i.aseguradora_id === null])).toEqual(
            expect.arrayContaining([
              ['correo', true],
              ['whatsapp', true],
              ['token_2fa', true],
              ['emifast', false],
            ]),
          );

          // Con el contexto de Empresa Andina (RLS) se ven sus 168 certificados y 28 recertificaciones.
          await aplicarAlcance(tx, { nivel: 'empresa', empresaId: beatriz.empresa_id });
          const [visibles] = await tx.$queryRawUnsafe<{ c: number; r: number }[]>(`
            SELECT (SELECT count(*)::int FROM certificado) AS c,
                   (SELECT count(*)::int FROM recertificacion) AS r`);
          expect(visibles).toEqual({ c: 168, r: 28 });
          await tx.$executeRawUnsafe('RESET ROLE');

          // También carga con el contexto del sistema (como la API en un proceso de plataforma).
          await aplicarAlcance(tx, CONTEXTO_SISTEMA);
          await cargarSemillaEtapa2(tx);
          await tx.$executeRawUnsafe('RESET ROLE');
          expect(await contar(tx)).toEqual(primera);
          expect(await huella(tx)).toEqual(huellaPrimera);

          throw new Deshacer();
        },
        { timeout: 240_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }, 300_000);
});
