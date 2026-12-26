import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from '../index.js';
import { serializarSemilla } from '../pruebas/semilla.js';
import { cargarSemilla } from './index.js';
import { cargarUsuariosMuestra, TOTAL_MUESTRA } from './usuarios-muestra.js';

// T-169 (#617): los 100 usuarios de muestra sobre la semilla base, en una transacción que se deshace.

class Deshacer extends Error {}

describe('Usuarios de muestra (T-169 #617)', () => {
  let cliente: PrismaClient;
  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });
  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('agrega 100 sin correo ni clave, no cambia a los demás y repetir no agrega nada', async () => {
    const prueba = cliente.$transaction(
      async (tx) => {
        await serializarSemilla(tx);
        await cargarSemilla(tx);
        if ((await tx.empresa.count({ where: { ruc: '20603456786' } })) === 0) {
          const { aseguradora_id } = await tx.empresa.findUniqueOrThrow({
            where: { ruc: '20512345671' },
          });
          await tx.empresa.create({
            data: {
              aseguradora_id,
              ruc: '20603456786',
              razon_social: 'Transportes Cóndor S.A.C.',
              rubro: 'servicios',
              origen: 'manual',
              estado: 'activa',
            },
          });
        }
        const otros = () =>
          tx.usuario.findMany({
            where: {
              nro_documento: { not: { startsWith: '609001' } },
              origen: { not: 'importacion' },
            },
            orderBy: { id: 'asc' },
          });
        const antes = await otros();
        const hoy = new Date();
        const r = await cargarUsuariosMuestra(tx, hoy);
        expect(r.map((e) => e.creados)).toEqual([60, 40]);
        expect(await otros()).toEqual(antes);

        const nuevos = await tx.usuario.findMany({
          where: { nro_documento: { gte: '60900001', lte: '60900100' } },
        });
        expect(nuevos).toHaveLength(TOTAL_MUESTRA);
        expect(
          new Set(nuevos.map((u) => `${u.nombres} ${u.apellido_paterno} ${u.apellido_materno}`))
            .size,
        ).toBe(TOTAL_MUESTRA);
        // Sin correo ni celular no les llega nada, y sin clave ni PIN nadie entra con ellos.
        for (const u of nuevos) {
          expect([u.email, u.celular, u.password_hash, u.pin_hash]).toEqual([
            null,
            null,
            null,
            null,
          ]);
          if (u.ultimo_acceso !== null)
            expect(u.ultimo_acceso.getTime()).toBeLessThan(hoy.getTime());
          expect(u.ultimo_acceso === null).toBe(u.estado === 'pre_matriculado');
        }
        const recientes = nuevos.filter(
          (u) => u.ultimo_acceso !== null && hoy.getTime() - u.ultimo_acceso.getTime() < 30 * 864e5,
        ).length;
        expect(recientes).toBeGreaterThan(40);
        const certificados = await tx.certificado.groupBy({
          by: ['estado'],
          where: { usuario_id: { in: nuevos.map((u) => u.id) } },
          _count: true,
        });
        expect(certificados.map((c) => c.estado).sort()).toEqual([
          'por_vencer',
          'vencido',
          'vigente',
        ]);

        const matriculas = await tx.matricula.count();
        const otra = await cargarUsuariosMuestra(tx, hoy);
        expect(otra.map((e) => [e.creados, e.ya_estaban])).toEqual([
          [0, 60],
          [0, 40],
        ]);
        expect(await tx.matricula.count()).toBe(matriculas);
        throw new Deshacer();
      },
      { timeout: 300_000, maxWait: 60_000 },
    );
    await expect(prueba).rejects.toBeInstanceOf(Deshacer);
  }, 320_000);
});
