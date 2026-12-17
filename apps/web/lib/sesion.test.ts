import { describe, expect, it } from 'vitest';
import { destinoDe } from './sesion';

describe('Pantalla de entrada de cada portal (destinoDe)', () => {
  it('CP-REP-12 (T-69 #410): el superadmin y el admin de aseguradora entran al Tablero consolidado', () => {
    expect(destinoDe({ portal: 'consola', debe_cambiar_password: false })).toBe('/consola/tablero');
  });

  it('el admin y el supervisor entran a su Tablero; el trabajador, a Inicio', () => {
    expect(destinoDe({ portal: 'admin', debe_cambiar_password: false })).toBe('/admin/tablero');
    expect(destinoDe({ portal: 'trabajador', debe_cambiar_password: false })).toBe('/inicio');
  });

  it('con la contraseña por cambiar, primero la cambia', () => {
    expect(destinoDe({ portal: 'consola', debe_cambiar_password: true })).toBe(
      '/cambiar-contrasena',
    );
  });
});
