import { describe, expect, it } from 'vitest';
import { BaseDatos } from './base-datos.js';

describe('Cliente de Prisma de la API (#61)', () => {
  it('sin DATABASE_URL no falla al crearse, solo al consultar', async () => {
    const base = new BaseDatos(undefined);
    expect(() => base.cliente).toThrow(/Falta la variable DATABASE_URL/);
    await expect(base.cerrar()).resolves.toBeUndefined();
  });

  it('crea el cliente una sola vez', async () => {
    const base = new BaseDatos('postgresql://usuario:clave@localhost:5432/novit');
    expect(base.cliente).toBe(base.cliente);
    await base.cerrar();
  });
});
