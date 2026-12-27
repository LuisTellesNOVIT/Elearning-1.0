import { describe, expect, it } from 'vitest';
import { BaseDatos } from './base-datos.js';

describe('Cliente de Prisma de la API (#61)', () => {
  it('sin DATABASE_URL no falla al crearse, solo al consultar', async () => {
    const base = new BaseDatos(undefined);
    await expect(base.conSistema(() => Promise.resolve(1))).rejects.toThrow(
      /Falta la variable DATABASE_URL/,
    );
    await expect(base.cerrar()).resolves.toBeUndefined();
  });

  it('crea el cliente una sola vez y solo en la primera consulta', async () => {
    const base = new BaseDatos('postgresql://usuario:clave@localhost:5432/novit');
    const interno = base as unknown as { instancia: unknown; cliente: unknown };
    expect(interno.instancia).toBeUndefined();
    expect(interno.cliente).toBe(interno.cliente);
    await base.cerrar();
    expect(interno.instancia).toBeUndefined();
  });
});

describe('El cliente de Prisma no sale de BaseDatos (#142)', () => {
  it('`cliente` es privado: el tipo público solo expone consultas con alcance', () => {
    type Publico = keyof BaseDatos;
    const claves: Record<Publico, true> = {
      conAlcance: true,
      conContexto: true,
      conSistema: true,
      // #149: solo lee catálogos de PostgreSQL (usuario conectado), sin datos de empresas.
      rolDeConexion: true,
      cerrar: true,
      configurada: true,
    };
    // Si `cliente` volviera a ser público, este objeto dejaría de compilar (falta la clave).
    expect(Object.keys(claves).sort()).toEqual([
      'cerrar',
      'conAlcance',
      'conContexto',
      'conSistema',
      'configurada',
      'rolDeConexion',
    ]);
  });
});
