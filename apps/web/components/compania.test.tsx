import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cabeceraCompania,
  CLAVE_COMPANIA,
  companiaElegida,
  recordarCompania,
  registroDeRuta,
  rutaSinRegistro,
} from '../lib/compania';
import { GUION_MARCA, marcaPuesta, ponerMarca } from '../lib/marca';
import { GUION_PRECARGA } from '../lib/precarga';
import { cerrarSesion, guardarTokens, llamarApi } from '../lib/sesion';
import { navegar, reiniciarCompanias, rutaAlCambiar } from './compania';
import { type Perfil, PortalConSesion } from './portal-con-sesion';

/** T-173 (#626): el superadmin elige una compañía y trabaja solo con esa (NOVIT, 27/12/2026). */

const pagina = vi.hoisted(() => ({
  ruta: '/consola/tablero',
  router: { replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => pagina.router,
  usePathname: () => pagina.ruta,
}));
vi.mock('./campana-con-sesion', () => ({ CampanaConSesion: () => null }));

const FESEGUROS = { clave: 'feseguros', razon_social: 'FeSeguros' };
const SANNA = { clave: 'sanna', razon_social: 'SANNA' };
const ID = '00000000-0000-4000-8000-0000000000a1';

const cuenta = (cambio: Partial<Perfil> = {}): Perfil => ({
  id: 'u1',
  nombres: 'Soporte',
  apellido_paterno: 'NOVIT',
  roles: ['superadmin'],
  permisos: ['tablero.ver', 'empresa.listar', 'lead.ver', 'integracion.gestionar'],
  portal: 'consola',
  debe_cambiar_password: false,
  empresa: null,
  ...cambio,
});

const administra = (clave: 'feseguros' | 'sanna'): Perfil =>
  cuenta({
    roles: ['admin_aseguradora'],
    aseguradora: {
      clave,
      tipo: clave === 'sanna' ? 'iafas' : 'seguros',
      razon_social: clave === 'sanna' ? 'SANNA' : 'FeSeguros',
      nombre_portal: clave === 'sanna' ? 'Escuela de Salud' : 'Escuela de Prevención',
    },
  });

let pedidos: { ruta: string; marca: string | null }[] = [];

function api(marcas: unknown[], quien: Perfil, registro: string | null = null) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const ruta = url.replace(/^\/v1/, '');
      pedidos.push({ ruta, marca: new Headers(init?.headers).get('X-Marca') });
      const cuerpo = ruta.startsWith('/marcas/registro/')
        ? { clave: registro }
        : ruta === '/marcas'
          ? marcas
          : ruta === '/me'
            ? quien
            : {};
      return Promise.resolve(new Response(JSON.stringify(cuerpo), { status: 200 }));
    }),
  );
}

const abrir = async (ruta = '/consola/tablero') => {
  pagina.ruta = ruta;
  window.history.replaceState(null, '', ruta);
  render(
    <PortalConSesion portal="consola" titulo="Clientes">
      {() => <p>Datos de la compañía</p>}
    </PortalConSesion>,
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 40));
  });
};

beforeEach(() => {
  pedidos = [];
  pagina.router.replace.mockClear();
  reiniciarCompanias();
  window.sessionStorage.clear();
  window.localStorage.clear();
  ponerMarca(null);
  vi.spyOn(navegar, 'a').mockImplementation(() => undefined);
  guardarTokens({
    access_token: 'a',
    token_type: 'Bearer',
    expira_en: 900,
    debe_cambiar_password: false,
    portal: 'consola',
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Compañía del superadmin (T-173 #626)', () => {
  it('con dos compañías elige una antes de ver nada; no existe la opción «Todas»', async () => {
    api([FESEGUROS, SANNA], cuenta());
    await abrir();
    screen.getByRole('heading', { name: '¿Con qué compañía vas a trabajar?' });
    expect(screen.queryByText('Datos de la compañía')).toBeNull();
    expect(screen.queryByText(/tod[ao]s/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Trabajar con SANNA/ }));
    expect(companiaElegida()).toBe('sanna');
    expect(marcaPuesta()).toBe('sanna');
    expect(navegar.a).toHaveBeenCalledWith('/consola/tablero?marca=sanna');
  });

  it('elegida, la manda en cada llamada, la pone en la dirección y se ve el selector', async () => {
    recordarCompania('sanna');
    api([FESEGUROS, SANNA], cuenta());
    await abrir();
    screen.getByText('Datos de la compañía');
    expect(window.location.search).toBe('?marca=sanna');
    expect(marcaPuesta()).toBe('sanna');
    const selector = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Compañía' });
    expect(selector.value).toBe('sanna');
    expect([...selector.options].map((o) => o.value)).toEqual(['feseguros', 'sanna']);
    await llamarApi('/tablero', { metodo: 'GET' });
    expect(pedidos.at(-1)).toEqual({ ruta: '/tablero', marca: 'sanna' });
    // Lo que solo existe en seguros no está con una compañía de salud.
    expect(screen.queryByRole('link', { name: /Leads/ })).toBeNull();
  });

  it('cambiar abre una página nueva; un registro abierto vuelve a su lista', async () => {
    recordarCompania('feseguros');
    api([FESEGUROS, SANNA], cuenta(), 'feseguros');
    await abrir(`/consola/clientes/${ID}`);
    fireEvent.change(screen.getByRole('combobox', { name: 'Compañía' }), {
      target: { value: 'sanna' },
    });
    expect(navegar.a).toHaveBeenCalledWith('/consola/clientes?marca=sanna');
    expect(rutaAlCambiar('/consola/leads', { tipo: 'iafas' })).toBe('/consola/tablero');
    expect(rutaAlCambiar('/consola/leads', { tipo: 'seguros' })).toBe('/consola/leads');
  });

  it('un enlace a un registro de la otra compañía cambia a ella sin mostrar nada, y avisa', async () => {
    recordarCompania('feseguros');
    api([FESEGUROS, SANNA], cuenta(), 'sanna');
    await abrir(`/consola/clientes/${ID}`);
    expect(screen.queryByText('Datos de la compañía')).toBeNull();
    expect(navegar.a).toHaveBeenCalledWith(`/consola/clientes/${ID}?marca=sanna`);
    reiniciarCompanias();
    await abrir(`/consola/clientes/${ID}`);
    screen.getByText('Este registro es de SANNA. Ahora trabajas con esa compañía.');
  });

  it('una compañía recordada que ya no existe pide elegir de nuevo', async () => {
    recordarCompania('otra');
    api([FESEGUROS, SANNA], cuenta());
    await abrir('/consola/clientes');
    expect(screen.getByText('¿Con qué compañía vas a trabajar?')).not.toBeNull();
    expect(screen.queryByText('Datos de la compañía')).toBeNull();
  });

  it('una sección que la compañía no tiene lleva a su Tablero', async () => {
    recordarCompania('sanna');
    api([FESEGUROS, SANNA], cuenta());
    await abrir('/consola/leads');
    expect(screen.queryByText('Datos de la compañía')).toBeNull();
    expect(navegar.a).toHaveBeenCalledWith('/consola/tablero?marca=sanna');
  });

  it('con una sola compañía no aparece ni la pantalla ni el selector', async () => {
    api([SANNA], cuenta());
    await abrir();
    screen.getByText('Datos de la compañía');
    expect(screen.queryByRole('combobox', { name: 'Compañía' })).toBeNull();
    expect(marcaPuesta()).toBe('sanna');
  });

  it('el administrador de una aseguradora no elige: se olvida lo que quedó en la pestaña', async () => {
    recordarCompania('sanna');
    api(
      [FESEGUROS, SANNA],
      cuenta({
        roles: ['admin_aseguradora'],
        aseguradora: {
          clave: 'feseguros',
          tipo: 'seguros',
          razon_social: 'FeSeguros',
          nombre_portal: 'Escuela de Prevención',
        },
      }),
    );
    await abrir();
    screen.getByText('Datos de la compañía');
    expect(screen.queryByRole('combobox', { name: 'Compañía' })).toBeNull();
    expect(companiaElegida()).toBeNull();
  });

  it.each([
    '/consola/activacion',
    '/consola/leads',
    `/consola/leads/${ID}`,
    '/consola/practicas',
    '/consola/integraciones',
  ])('T-177: la administradora de SANNA no abre %s, va a su Tablero', async (ruta) => {
    api([FESEGUROS, SANNA], administra('sanna'));
    await abrir(ruta);
    expect(screen.queryByText('Datos de la compañía')).toBeNull();
    expect(pagina.router.replace).toHaveBeenCalledWith('/consola/tablero');
  });

  it('T-177: el administrador de FeSeguros sigue entrando a Activación y Leads', async () => {
    api([FESEGUROS, SANNA], administra('feseguros'));
    await abrir('/consola/leads');
    screen.getByText('Datos de la compañía');
    expect(pagina.router.replace).not.toHaveBeenCalled();
  });

  it('al cerrar sesión se olvida', async () => {
    recordarCompania('sanna');
    api([], cuenta());
    await cerrarSesion();
    expect(companiaElegida()).toBeNull();
    expect(cabeceraCompania()).toEqual({});
  });

  it('los guiones del <head> usan la misma clave: elige por la dirección y precarga con ella', () => {
    window.history.replaceState(null, '', '/consola/clientes?marca=sanna');
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    (new Function(GUION_MARCA) as () => void)();
    expect(companiaElegida()).toBe('sanna');
    expect(GUION_PRECARGA).toContain(CLAVE_COMPANIA);
    expect(GUION_PRECARGA).toContain("'X-Marca'");
  });

  it('reconoce el registro de una ruta y su lista', () => {
    expect(registroDeRuta(`/consola/clientes/${ID}/tablero`)).toBe(ID);
    expect(registroDeRuta('/consola/clientes')).toBeNull();
    expect(rutaSinRegistro(`/consola/clientes/${ID}/tablero`)).toBe('/consola/clientes');
  });
});
