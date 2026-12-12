import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient } from './index.js';

// Variable propia, distinta de DATABASE_URL, para no usar por error la base de desarrollo.
// Si falta, la prueba falla: nunca se omite en silencio.
describe('Conexión real a PostgreSQL 18', () => {
  let url: string;
  let cliente: PrismaClient;

  beforeAll(() => {
    url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('el servidor es PostgreSQL 18, en UTC y con UTF-8', async () => {
    const [fila] = await cliente.$queryRaw<{ version: number; desfase: number; codigo: string }[]>`
      SELECT current_setting('server_version_num')::int / 10000 AS version,
             extract(timezone FROM now())::int AS desfase,
             current_setting('server_encoding') AS codigo`;
    expect(fila).toEqual({ version: 18, desfase: 0, codigo: 'UTF8' });
  });

  it('escribe y lee dentro de una transacción', async () => {
    const texto = 'Señalización en Áncash: ñandú';
    const filas = await cliente.$transaction(async (tx) => {
      await tx.$executeRaw`CREATE TEMP TABLE sonda (id uuid DEFAULT gen_random_uuid(), texto text) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO sonda (texto) VALUES (${texto})`;
      return tx.$queryRaw<{ id: string; texto: string }[]>`SELECT id::text, texto FROM sonda`;
    });
    expect(filas).toHaveLength(1);
    expect(filas[0]?.texto).toBe(texto);
    expect(filas[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rechaza una clave incorrecta', async () => {
    const mala = new URL(url);
    mala.password = 'incorrecta';
    const otro = crearClientePrisma(mala.toString());
    await expect(otro.$queryRaw`SELECT 1`).rejects.toThrow(/authentication|credentials/i);
    await otro.$disconnect();
  });
});
