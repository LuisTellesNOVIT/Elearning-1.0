import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Perfil } from '../../../../components/portal-con-sesion';
import { apiConError, supervisor } from '../../../../pruebas/api-falsa';
import type { ListaClientes } from './api';
import { PantallaClientes } from './pantalla-clientes';

const superadmin: Perfil = {
  ...supervisor,
  nombres: 'Soporte',
  roles: ['superadmin'],
  permisos: ['empresa.listar', 'tablero.ver', 'reporte.ver', 'calificacion.ver'],
  portal: 'consola',
  empresa: null,
};

vi.mock('../../../../components/portal-con-sesion', () => ({
  PortalConSesion: ({ children }: { children: (perfil: Perfil, acciones: unknown) => ReactNode }) =>
    children(superadmin, {}),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANDINA = '00000000-0000-4000-8000-0000000000a1';

const lista: ListaClientes = {
  indicadores: {
    clientes_activos: 1,
    usuarios_activos: 48,
    usuarios_ingreso_30d: 30,
    porcentaje_ingreso_30d: 63,
    cumplimiento: { asignados: 10, cumplen: 7, porcentaje: 70 },
  },
  datos: [
    {
      id: ANDINA,
      razon_social: 'Empresa Andina S.A.C.',
      ruc: '20512345671',
      rubro: 'mineria',
      origen: 'manual',
      estado: 'activa',
      usuarios_activos: 48,
      porcentaje_ingreso_30d: 63,
      porcentaje_cumplimiento: 70,
      creado_en: '2026-12-01T15:00:00.000Z',
    },
  ],
  total: 1,
  pagina: 1,
  por_pagina: 50,
  aseguradoras: [],
};

describe('Clientes · accesos por fila (T-69 #410)', () => {
  it('cada fila tiene Tablero, Reportes y Calificaciones de su empresa', async () => {
    apiConError(403, { '/empresas': lista });
    render(<PantallaClientes />);
    const accesos = await screen.findByRole('list', { name: 'Accesos de Empresa Andina S.A.C.' });
    const enlaces = within(accesos).getAllByRole<HTMLAnchorElement>('link');
    expect(enlaces.map((a) => [a.textContent, new URL(a.href).pathname])).toEqual([
      ['Tablero', `/consola/clientes/${ANDINA}/tablero`],
      ['Reportes', `/consola/clientes/${ANDINA}/reportes`],
      ['Calificaciones', `/consola/clientes/${ANDINA}/calificaciones`],
    ]);
    // El nombre de la empresa sigue identificando un solo enlace: el de su detalle.
    expect(screen.getAllByRole('link', { name: /Empresa Andina S\.A\.C\./ })).toHaveLength(1);
    expect(screen.getByRole('columnheader', { name: 'Accesos' })).toBeTruthy();
  });
});
