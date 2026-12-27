import { marcaPorClave } from '@novit/reglas';
import { menuAdmin, menuConsola } from '@novit/ui';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FormularioIngreso } from '../app/(acceso)/ingresar/formulario-ingreso';
import { ESTADOS, opcionesDeEstado } from '../app/admin/cursos/api';
import { ponerMarca } from '../lib/marca';
import { tituloConMarca } from './marca';
import { opcionesDeMarca } from './menu-marca';
import { avanceFamiliar, MiFamilia } from './mi-familia';
import { TarjetaCurso } from './tarjeta-curso';

const ruta = vi.hoisted(() => ({ actual: '/sanna/ingresar' }));
vi.mock('next/navigation', () => ({
  usePathname: () => ruta.actual,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  ponerMarca(null, true);
});

describe('RN-ORG-07 · T-173: login de cada aseguradora', () => {
  async function ingresarEn(direccion: string): Promise<Record<string, unknown>> {
    ruta.actual = direccion;
    const pedidos: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, opciones?: { body?: string }) => {
        if (url.includes('/auth/login')) pedidos.push(JSON.parse(opciones?.body ?? '{}') as never);
        return Promise.resolve(
          new Response(JSON.stringify({ error: { codigo: 'X', mensaje: 'No' } }), { status: 401 }),
        );
      }),
    );
    render(<FormularioIngreso />);
    fireEvent.change(screen.getByLabelText(/Correo o DNI/), { target: { value: '40000001' } });
    fireEvent.change(screen.getByLabelText(/^Contraseña o PIN/), { target: { value: '000000' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Ingresar/ }));
      await Promise.resolve();
    });
    return pedidos[0] ?? {};
  }

  it('T-173: /sanna/ingresar envía su marca y sus enlaces la conservan', async () => {
    expect(await ingresarEn('/sanna/ingresar')).toMatchObject({ marca: 'sanna' });
    const enlace = screen.getByRole('link', { name: '¿Olvidaste tu contraseña?' });
    expect(enlace.getAttribute('href')).toBe('/recuperar?marca=sanna');
  });

  it('T-173: /ingresar no envía marca: el pedido es el de siempre', async () => {
    expect(await ingresarEn('/ingresar')).not.toHaveProperty('marca');
  });
});

describe('RN-ORG-07 · T-173: portal con la marca', () => {
  it('T-173: el título de la pestaña lleva el nombre del portal y se puede volver a cambiar', () => {
    const sanna = tituloConMarca('Inicio · Escuela de Prevención', marcaPorClave('sanna'));
    expect(sanna).toBe('Inicio · Escuela de Salud');
    expect(tituloConMarca(sanna, marcaPorClave(null))).toBe('Inicio · Escuela de Prevención');
  });

  it('RN-CUR-04 · T-173: un curso anunciado tiene su etiqueta y solo la aseguradora de salud lo filtra', () => {
    expect(ESTADOS.anunciado.etiqueta).toBe('Próximamente');
    expect(opcionesDeEstado(true).map((o) => o.valor)).toContain('anunciado');
    expect(opcionesDeEstado(false).map((o) => o.valor)).toEqual([
      'borrador',
      'publicado',
      'archivado',
    ]);
  });

  it('T-173: las páginas declaran su título y el nombre del portal se añade según la marca', () => {
    expect(tituloConMarca('Inicio', marcaPorClave('sanna'))).toBe('Inicio · Escuela de Salud');
    expect(tituloConMarca('Inicio', marcaPorClave(null))).toBe('Inicio · Escuela de Prevención');
    const consola = ['Clientes · NOVIT Learning', 'Detalle del cliente · NOVIT Learning'];
    expect(consola.map((t) => tituloConMarca(t, marcaPorClave('sanna')))).toEqual([
      'Planes y empresas · NOVIT Learning',
      'Detalle del plan · NOVIT Learning',
    ]);
    expect(consola.map((t) => tituloConMarca(t, marcaPorClave(null)))).toEqual(consola);
  });

  it('T-173: el menú de una IAFAS no ofrece lo que es del SCTR; el de FeSeguros no cambia', () => {
    const rutas = opcionesDeMarca([...menuAdmin, ...menuConsola], { tipo: 'iafas' });
    const delSctr = /activacion|practicas|leads|consola\/integraciones/;
    expect(rutas.filter((o) => delSctr.test(o.ruta))).toEqual([]);
    expect(rutas.find((o) => o.ruta === '/consola/clientes')?.etiqueta).toBe('Planes y empresas');
    expect(opcionesDeMarca(menuAdmin, { tipo: 'seguros' })).toEqual(menuAdmin);
  });

  it('T-173: el titular ve a su familia y su avance; un familiar no ve la sección', () => {
    const integrantes = [
      {
        id: 'f1',
        nombre: 'Luis Huamán',
        parentesco: 'conyuge' as const,
        cursos_aprobados: 2,
        cursos_en_curso: 1,
      },
    ];
    const { rerender, container } = render(<MiFamilia familia={{ titular: true, integrantes }} />);
    const lista = within(screen.getByRole('region', { name: 'Mi familia' }));
    expect(lista.getByText('Luis Huamán')).toBeTruthy();
    expect(lista.getByText(/Cónyuge · 2 cursos aprobados y 1 en marcha/)).toBeTruthy();
    rerender(<MiFamilia familia={{ titular: false, integrantes }} />);
    expect(container.innerHTML).toBe('');
    expect(avanceFamiliar(0, 0)).toBe('Aún no empieza ningún curso');
  });

  it('T-173: un curso anunciado lleva «Próximamente»', () => {
    render(
      <TarjetaCurso
        id="c"
        titulo="Dormir bien"
        portada="/p.svg"
        categoria="Mente"
        obligatorio={false}
        datos={[]}
        proximamente
      />,
    );
    expect(screen.getByText('Próximamente')).toBeTruthy();
  });
});
