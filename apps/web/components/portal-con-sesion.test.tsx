import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cerrarSesion, guardarTokens, perfilEnMemoria, type Tokens } from '../lib/sesion';
import { type Perfil, PortalConSesion } from './portal-con-sesion';

/** T-110 (#517): al cambiar de pantalla el marco no desaparece mientras se repite GET /me. */

const navegar = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navegar,
  usePathname: () => '/inicio',
}));
vi.mock('./campana-con-sesion', () => ({ CampanaConSesion: () => null }));
vi.mock('./buscador-cabecera', () => ({ BuscadorCabecera: () => null }));

const tokens = (access_token: string): Tokens => ({
  access_token,
  token_type: 'Bearer',
  expira_en: 900,
  debe_cambiar_password: false,
  portal: 'trabajador',
});

const perfil = (nombres: string): Perfil => ({
  id: nombres,
  nombres,
  apellido_paterno: 'Quispe',
  roles: ['trabajador'],
  permisos: [],
  portal: 'trabajador',
  debe_cambiar_password: false,
  empresa: null,
});

/** Responde GET /me cuando la prueba lo decide. */
let responder: ((estado: number, cuerpo: unknown) => void)[] = [];
const contestar = (estado: number, cuerpo: unknown) =>
  act(async () => {
    responder.shift()?.(estado, cuerpo);
    await new Promise((r) => setTimeout(r, 20));
  });

const abrir = (esperarPerfil = false) =>
  render(
    <PortalConSesion portal="trabajador" titulo="Inicio" esperarPerfil={esperarPerfil}>
      {(p) => <p>Hola, {p.nombres}</p>}
    </PortalConSesion>,
  );

const esperarPedido = () =>
  vi.waitFor(() => {
    expect(responder).toHaveLength(1);
  });

beforeEach(() => {
  responder = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url === '/v1/me'
        ? new Promise<Response>((listo) => {
            responder.push((estado, cuerpo) => {
              listo(new Response(JSON.stringify(cuerpo), { status: estado }));
            });
          })
        : Promise.resolve(new Response(null, { status: 204 })),
    ),
  );
  guardarTokens(tokens('a'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  navegar.replace.mockClear();
});

describe('PortalConSesion recuerda el perfil (T-110 #517)', () => {
  it('la primera pantalla espera GET /me; la siguiente se ve de inmediato y se actualiza', async () => {
    const primera = abrir();
    expect(screen.queryByText('Hola, Norma')).toBeNull();
    await esperarPedido();
    await contestar(200, perfil('Norma'));
    screen.getByText('Hola, Norma');
    primera.unmount();

    abrir();
    screen.getByText('Hola, Norma');
    await esperarPedido();
    await contestar(200, perfil('Norma Elena'));
    screen.getByText('Hola, Norma Elena');
  });

  it('Mi perfil muestra el marco y espera los datos frescos', async () => {
    const primera = abrir();
    await esperarPedido();
    await contestar(200, perfil('Norma'));
    primera.unmount();

    abrir(true);
    screen.getByText('Cargando tu perfil…');
    expect(screen.queryByText('Hola, Norma')).toBeNull();
    await esperarPedido();
    await contestar(200, perfil('Norma'));
    screen.getByText('Hola, Norma');
  });

  it('al ingresar otra persona o cerrar sesión no queda el perfil anterior (RN-SEG-08)', async () => {
    const primera = abrir();
    await esperarPedido();
    await contestar(200, perfil('Norma'));
    primera.unmount();
    guardarTokens(tokens('b'));
    expect(perfilEnMemoria()).toBeNull();
    const segunda = abrir();
    expect(screen.queryByText('Hola, Norma')).toBeNull();
    await esperarPedido();
    await contestar(200, perfil('Pedro'));
    segunda.unmount();
    await cerrarSesion();
    expect(perfilEnMemoria()).toBeNull();
  });

  it('si la sesión ya no vale, va a Ingresar aunque haya perfil recordado', async () => {
    const primera = abrir();
    await esperarPedido();
    await contestar(200, perfil('Norma'));
    primera.unmount();
    abrir();
    await esperarPedido();
    await contestar(401, { error: { codigo: 'NO_AUTENTICADO', mensaje: 'x' } });
    expect(navegar.replace).toHaveBeenCalledWith('/ingresar');
  });
});
