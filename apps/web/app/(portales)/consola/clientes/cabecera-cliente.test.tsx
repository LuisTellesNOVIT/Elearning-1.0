import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccionesPortal, Perfil } from '../../../../components/portal-con-sesion';
import { apiConError, supervisor } from '../../../../pruebas/api-falsa';
import { PantallaDetalleCliente } from './[id]/pantalla-detalle';
import { EncabezadoCliente } from './encabezado-cliente';
import { PantallaClientes } from './pantalla-clientes';
import type { ListaClientes } from './api';

/**
 * T-95 (#473, fichas D2 y D3): cabecera de detalle del cliente con sus secciones como pestañas de
 * navegación (enlaces, no un `tablist`), «Suspender» con confirmación en una ventana y el vacío de
 * la lista de clientes.
 */

const perfil = vi.hoisted(() => ({ actual: null as Perfil | null }));

vi.mock('../../../../components/portal-con-sesion', () => ({
  PortalConSesion: ({ children }: { children: (p: Perfil, a: AccionesPortal) => ReactNode }) => {
    if (perfil.actual === null) throw new Error('Falta el perfil de la prueba.');
    return <>{children(perfil.actual, {} as AccionesPortal)}</>;
  },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => `/consola/clientes/${EMPRESA}/calificaciones`,
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  perfil.actual = null;
});

const EMPRESA = '00000000-0000-4000-8000-0000000000aa';

const superadmin: Perfil = {
  ...supervisor,
  nombres: 'Soporte',
  roles: ['superadmin'],
  permisos: ['empresa.listar', 'empresa.suspender', 'empresa.crear'],
  portal: 'consola',
  empresa: null,
};
const aseguradora: Perfil = {
  ...superadmin,
  roles: ['admin_aseguradora'],
  permisos: ['empresa.listar'],
};

const detalle = {
  id: EMPRESA,
  razon_social: 'Empresa Andina S.A.C.',
  ruc: '20512345671',
  rubro: 'mineria',
  origen: 'emifast',
  estado: 'activa',
  creado_en: '2026-12-01T15:00:00Z',
  indicadores: {
    usuarios_activos: 48,
    usuarios_ingreso_30d: 30,
    porcentaje_ingreso_30d: 63,
    cumplimiento: { porcentaje: 64, cumplen: 92, asignados: 144 },
  },
  admins: [],
  poliza_vigente: null,
  puede_nombrar_admin: false,
};

describe('Detalle del cliente renovado (T-95 #473, ficha D3)', () => {
  it('las secciones son enlaces en una navegación «Ver más de …», sin tablist', async () => {
    perfil.actual = superadmin;
    apiConError(403, { [`/empresas/${EMPRESA}`]: detalle });
    render(<PantallaDetalleCliente id={EMPRESA} />);
    const nav = await screen.findByRole('navigation', { name: 'Ver más de Empresa Andina S.A.C.' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual([
      'Tablero',
      'Reportes',
      'Calificaciones',
      'Encuestas',
      'Personalización',
      'Activación',
      'Certificados',
    ]);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Empresa Andina S.A.C.', level: 2 })).toBeTruthy();
    expect(screen.getByText('Activa').className).toContain('fs-etiqueta--exito');
    expect(screen.getByRole('link', { name: '← Volver a Clientes' }).getAttribute('href')).toBe(
      '/consola/clientes',
    );
  });

  it('«Suspender» es un botón de peligro que abre la ventana de confirmación con el motivo', async () => {
    perfil.actual = superadmin;
    apiConError(403, { [`/empresas/${EMPRESA}`]: detalle });
    render(<PantallaDetalleCliente id={EMPRESA} />);
    const suspender = await screen.findByRole('button', { name: 'Suspender' });
    expect(suspender.className).toContain('fs-boton--peligro');
    fireEvent.click(suspender);
    const ventana = screen.getByRole('dialog', { name: '¿Suspender Empresa Andina S.A.C.?' });
    expect(within(ventana).getByLabelText('Motivo *')).toBeTruthy();
    fireEvent.click(within(ventana).getByRole('button', { name: 'Confirmar suspensión' }));
    expect(
      await within(ventana).findByText('Escribe un motivo de 5 a 300 caracteres.'),
    ).toBeTruthy();
  });

  it('el admin de aseguradora no ve «Suspender»', async () => {
    perfil.actual = aseguradora;
    apiConError(403, { [`/empresas/${EMPRESA}`]: detalle });
    render(<PantallaDetalleCliente id={EMPRESA} />);
    await screen.findByRole('navigation', { name: 'Ver más de Empresa Andina S.A.C.' });
    expect(screen.queryByRole('button', { name: 'Suspender' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Certificados' })).toBeNull();
  });
});

describe('Encabezado del cliente en las subpáginas (T-95 #473)', () => {
  it('marca la sección actual y muestra «Certificados» solo al superadmin', async () => {
    apiConError(403, {
      [`/empresas/${EMPRESA}`]: detalle,
      '/me': { ...superadmin },
    });
    render(<EncabezadoCliente id={EMPRESA} />);
    const nav = await screen.findByRole('navigation', { name: 'Ver más de Empresa Andina S.A.C.' });
    expect(
      within(nav).getByRole('link', { name: 'Calificaciones' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(await within(nav).findByRole('link', { name: 'Certificados' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '← Volver al cliente' }).getAttribute('href')).toBe(
      `/consola/clientes/${EMPRESA}`,
    );
  });

  it('el admin de aseguradora no tiene el enlace a «Certificados»', async () => {
    apiConError(403, {
      [`/empresas/${EMPRESA}`]: detalle,
      '/me': { ...aseguradora },
    });
    render(<EncabezadoCliente id={EMPRESA} />);
    const nav = await screen.findByRole('navigation', { name: 'Ver más de Empresa Andina S.A.C.' });
    expect(within(nav).queryByRole('link', { name: 'Certificados' })).toBeNull();
  });
});

describe('Clientes renovado (T-95 #473, ficha D2)', () => {
  const vacia: ListaClientes = {
    indicadores: {
      clientes_activos: 0,
      usuarios_activos: 0,
      usuarios_ingreso_30d: 0,
      porcentaje_ingreso_30d: null,
      cumplimiento: { asignados: 0, cumplen: 0, porcentaje: null },
    },
    datos: [],
    total: 0,
    pagina: 1,
    por_pagina: 50,
    aseguradoras: [],
  };

  it('vacío común, indicadores en lista y «+ Crear cliente» en la cabecera', async () => {
    perfil.actual = superadmin;
    apiConError(403, { '/empresas': vacia });
    render(<PantallaClientes />);
    expect(await screen.findByText('No hay empresas que coincidan con la búsqueda.')).toBeTruthy();
    const indicadores = screen.getByRole('region', { name: 'Indicadores' });
    expect(within(indicadores).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('button', { name: '+ Crear cliente' })).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('sin «empresa.listar» muestra «No tienes permiso para ver esta sección.»', () => {
    perfil.actual = { ...superadmin, permisos: [] };
    apiConError(403);
    render(<PantallaClientes />);
    expect(screen.getByText('No tienes permiso para ver esta sección.')).toBeTruthy();
  });
});
