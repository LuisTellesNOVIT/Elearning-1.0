import { describe, expect, it } from 'vitest';
import { crearClientePrisma, validarUrlBaseDatos } from './index.js';

describe('Conexión a PostgreSQL', () => {
  it('rechaza una DATABASE_URL vacía con un mensaje en español', () => {
    expect(() => validarUrlBaseDatos(undefined)).toThrow(/Falta la variable DATABASE_URL/);
    expect(() => validarUrlBaseDatos('  ')).toThrow(/Falta la variable DATABASE_URL/);
  });

  it('rechaza URLs mal formadas o de otro motor', () => {
    expect(() => validarUrlBaseDatos('no-es-url')).toThrow(/no es una URL válida/);
    expect(() => validarUrlBaseDatos('mysql://u:c@localhost:3306/x')).toThrow(/postgresql:\/\//);
  });

  it('crea el cliente sin abrir la conexión', async () => {
    // Puerto 1: nada escucha ahí. Crear el cliente no debe intentar conectarse.
    const cliente = crearClientePrisma('postgresql://prueba:prueba@127.0.0.1:1/prueba');
    expect(cliente).toBeDefined();
    await cliente.$disconnect();
  });
});
