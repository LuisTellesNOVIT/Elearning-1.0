import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepararEntrada } from './entrada';
import type { Tokens } from './sesion';
import { esDelPortal, olvidarDestino, recordarDestino, tomarDestino } from './volver';

const tokens = (cambio: Partial<Tokens> = {}): Tokens => ({
  access_token: 'a',
  token_type: 'Bearer',
  expira_en: 900,
  debe_cambiar_password: false,
  portal: 'trabajador',
  ...cambio,
});

describe('Volver a la página pedida al ingresar (T-136)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{}'))),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('el enlace de un correo continúa en su página, con sus parámetros, una sola vez', () => {
    window.history.replaceState(null, '', '/encuestas/123?origen=correo');
    recordarDestino();
    expect(prepararEntrada(tokens())).toBe('/encuestas/123?origen=correo');
    expect(prepararEntrada(tokens())).toBe('/inicio');
  });

  it('quien debe cambiar su contraseña la cambia primero y después continúa', () => {
    window.history.replaceState(null, '', '/admin/usuarios');
    recordarDestino();
    expect(prepararEntrada(tokens({ portal: 'admin', debe_cambiar_password: true }))).toBe(
      '/cambiar-contrasena',
    );
    expect(prepararEntrada(tokens({ portal: 'admin' }))).toBe('/admin/usuarios');
  });

  it('si la página es de otro portal, entra al suyo', () => {
    window.history.replaceState(null, '', '/admin/usuarios');
    recordarDestino();
    expect(prepararEntrada(tokens())).toBe('/inicio');
  });

  it('al cerrar sesión o pasada media hora ya no vuelve', () => {
    window.history.replaceState(null, '', '/certificados');
    recordarDestino();
    olvidarDestino();
    expect(tomarDestino('trabajador')).toBeNull();
    vi.useFakeTimers();
    recordarDestino();
    vi.advanceTimersByTime(31 * 60_000);
    expect(tomarDestino('trabajador')).toBeNull();
  });

  it('nunca sale de la web ni regresa a Ingresar', () => {
    for (const ruta of ['//otro.com', '/\\otro.com', 'https://otro.com', '/', '/ingresar']) {
      expect(esDelPortal(ruta, 'trabajador')).toBe(false);
    }
    expect(esDelPortal('/administracion', 'trabajador')).toBe(true);
    expect(esDelPortal('/consola/tablero', 'consola')).toBe(true);
    expect(esDelPortal('/consola/tablero', 'admin')).toBe(false);
    // T-139 (#570): quien gestiona puede ser también trabajador.
    expect(esDelPortal('/mis-cursos', 'admin')).toBe(true);
    expect(esDelPortal('/inicio', 'admin')).toBe(false);
    expect(esDelPortal('/mis-cursos', 'consola')).toBe(false);
    expect(esDelPortal('/exportaciones/1', 'admin')).toBe(true);
  });
});
