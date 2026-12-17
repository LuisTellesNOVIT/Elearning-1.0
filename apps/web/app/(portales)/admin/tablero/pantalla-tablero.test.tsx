import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../../pruebas/api-falsa';
import type { Tablero } from './api';
import { PantallaTablero } from './pantalla-tablero';

vi.mock('../../../../components/portal-con-sesion', () => import('../../../../pruebas/api-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANDINA = '00000000-0000-4000-8000-0000000000a1';
const AREQUIPA = '00000000-0000-4000-8000-0000000000a2';
const SIN_CURSOS = '00000000-0000-4000-8000-0000000000a3';

const consolidado: Tablero = {
  fecha_corte: '2026-12-16',
  alcance: 'aseguradora',
  empresa: null,
  cumplimiento: { asignados: 3, cumplen: 2, porcentaje: 67 },
  trabajadores: { trabajadores: 3, al_dia: 2 },
  vencimientos: { vencidos: 1, por_vencer: 0 },
  por_sede: [],
  cursos_criticos: [],
  por_empresa: [
    {
      empresa_id: AREQUIPA,
      razon_social: 'Constructora Arequipa S.A.',
      asignados: 1,
      cumplen: 1,
      porcentaje: 100,
      trabajadores: { trabajadores: 1, al_dia: 1 },
      vencimientos: { vencidos: 0, por_vencer: 0 },
    },
    {
      empresa_id: ANDINA,
      razon_social: 'Empresa Andina S.A.C.',
      asignados: 2,
      cumplen: 1,
      porcentaje: 50,
      trabajadores: { trabajadores: 2, al_dia: 1 },
      vencimientos: { vencidos: 1, por_vencer: 0 },
    },
    {
      empresa_id: SIN_CURSOS,
      razon_social: 'Agrícola del Norte S.A.C.',
      asignados: 0,
      cumplen: 0,
      porcentaje: null,
      trabajadores: { trabajadores: 0, al_dia: 0 },
      vencimientos: { vencidos: 0, por_vencer: 0 },
    },
  ],
};

describe('Tablero de la consola (T-69 #410, CP-REP-12)', () => {
  it('CP-REP-12: el consolidado muestra el cumplimiento por empresa con enlace a su detalle', async () => {
    const espia = apiConError(403, { '/tablero': consolidado });
    render(<PantallaTablero portal="consola" />);
    const tabla = await screen.findByRole('table', { name: 'Cumplimiento por empresa' });
    // GET /tablero sin empresa_id: el consolidado del alcance (RN-REP-01).
    expect(espia.mock.calls.map(([url]) => String(url))).toContain('/v1/tablero');
    const filas = within(tabla).getAllByRole('row').slice(1);
    expect(filas.map((f) => within(f).getAllByRole('cell')[0]?.textContent)).toEqual([
      'Constructora Arequipa S.A.',
      'Empresa Andina S.A.C.',
      'Agrícola del Norte S.A.C.',
    ]);
    expect(within(tabla).getByRole('link', { name: 'Empresa Andina S.A.C.' })).toHaveProperty(
      'pathname',
      `/consola/clientes/${ANDINA}`,
    );
    // Sin asignados: «—» y sin barra.
    expect(within(filas[2] as HTMLElement).getAllByRole('cell')[1]?.textContent).toBe('—');
    expect(within(filas[2] as HTMLElement).queryByRole('progressbar')).toBeNull();
    expect(
      within(filas[1] as HTMLElement)
        .getByRole('progressbar')
        .getAttribute('aria-valuenow'),
    ).toBe('50');
    expect(screen.getByText(/tus empresas/)).toBeTruthy();
  });

  it('CP-REP-12: «⬇ PDF» abre la vista imprimible «Consolidado», sin Excel ni programación', async () => {
    apiConError(403, { '/tablero': consolidado });
    render(<PantallaTablero portal="consola" />);
    const pdf = await screen.findByRole('link', { name: 'PDF' });
    const destino = new URL((pdf as HTMLAnchorElement).href);
    expect(destino.pathname).toBe('/admin/reportes/avance/imprimir');
    expect(destino.searchParams.get('empresa_id')).toBeNull();
    expect(destino.searchParams.get('desde')).toBe('consola');
    expect(screen.queryByText(/Excel|Programar/)).toBeNull();
  });

  it('el superadmin ve «todas las empresas»', async () => {
    apiConError(403, { '/tablero': { ...consolidado, alcance: 'todo' } });
    render(<PantallaTablero portal="consola" />);
    expect(await screen.findByText(/todas las empresas/)).toBeTruthy();
  });

  it('el Tablero de una empresa en la consola y el del portal admin no llevan la tabla por empresa', async () => {
    const deUna: Tablero = {
      ...consolidado,
      alcance: 'empresa',
      empresa: { id: ANDINA, razon_social: 'Empresa Andina S.A.C.' },
      por_empresa: [],
    };
    apiConError(403, { '/tablero': deUna });
    const { unmount } = render(<PantallaTablero empresaId={ANDINA} />);
    expect(await screen.findByText('Cumplimiento general')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Cumplimiento por empresa' })).toBeNull();
    const pdf = screen.getByRole('link', { name: 'PDF' }) as HTMLAnchorElement;
    expect(new URL(pdf.href).searchParams.get('empresa_id')).toBe(ANDINA);
    unmount();

    render(<PantallaTablero />);
    expect(await screen.findByText('Cumplimiento general')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Cumplimiento por empresa' })).toBeNull();
  });
});
