import { fireEvent, render, screen, within } from '@testing-library/react';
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

const uso = (activos: number, ingreso_30d = 0, por_activar = 0) => ({
  activos,
  con_cuenta: activos - por_activar,
  por_activar,
  bloqueados: 0,
  ingreso_7d: 1,
  ingreso_30d,
});

const consolidado: Tablero = {
  fecha_corte: '2026-12-16',
  alcance: 'aseguradora',
  empresa: null,
  usuarios: uso(12, 6, 3),
  aprobaciones: { mes: 5, mes_anterior: 4, horas_mes: 2.5 },
  cumplimiento: { asignados: 3, cumplen: 2, porcentaje: 67 },
  trabajadores: { trabajadores: 3, al_dia: 2 },
  vencimientos: { vencidos: 1, por_vencer: 0 },
  por_sede: [],
  cursos_criticos: [],
  por_empresa: [
    {
      empresa_id: AREQUIPA,
      razon_social: 'Constructora Arequipa S.A.',
      usuarios: uso(2, 1),
      asignados: 1,
      cumplen: 1,
      porcentaje: 100,
      trabajadores: { trabajadores: 1, al_dia: 1 },
      vencimientos: { vencidos: 0, por_vencer: 0 },
    },
    {
      empresa_id: ANDINA,
      razon_social: 'Empresa Andina S.A.C.',
      usuarios: uso(10, 5, 3),
      asignados: 2,
      cumplen: 1,
      porcentaje: 50,
      trabajadores: { trabajadores: 2, al_dia: 1 },
      vencimientos: { vencidos: 1, por_vencer: 0 },
    },
    {
      empresa_id: SIN_CURSOS,
      razon_social: 'Agrícola del Norte S.A.C.',
      usuarios: uso(0),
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
    expect(within(filas[2] as HTMLElement).getAllByRole('cell')[2]?.textContent).toBe('—');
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
    const pdf = screen.getByRole<HTMLAnchorElement>('link', { name: 'PDF' });
    expect(new URL(pdf.href).searchParams.get('empresa_id')).toBe(ANDINA);
    unmount();

    render(<PantallaTablero />);
    expect(await screen.findByText('Cumplimiento general')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Cumplimiento por empresa' })).toBeNull();
  });

  it('T-169 (#617): usuarios activos, los que entraron y los que faltan activar', async () => {
    apiConError(403, { '/tablero': consolidado });
    render(<PantallaTablero portal="consola" />);
    const grupo = await screen.findByRole('region', { name: 'Usuarios de la plataforma' });
    const cifras = within(grupo)
      .getAllByRole('listitem')
      .map((li) => [...li.querySelectorAll('span')].map((s) => s.textContent));
    expect(cifras).toEqual([
      ['Usuarios activos', '12', '9 ya activaron su cuenta'],
      ['Entraron en 30 días', '6', '50 % de los activos · 1 en los últimos 7 días'],
      ['Por activar su cuenta', '3', 'aún no crean su PIN o contraseña'],
      ['Aprobados este mes', '5', 'cursos · 4 el mes pasado · 2.5 h de curso'],
    ]);
    expect(screen.getByText('de 3 con cursos obligatorios')).toBeTruthy();
  });

  it('T-169 (#617): cada cifra abre su detalle, y la empresa lleva a su Tablero', async () => {
    apiConError(403, { '/tablero': consolidado });
    render(<PantallaTablero portal="consola" />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Ver el detalle de Usuarios activos' }),
    );
    const ventana = await screen.findByRole('dialog', { name: 'Usuarios activos' });
    expect(
      within(ventana)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Con la cuenta activada9',
      'Por activar su cuenta3',
      'Bloqueados0',
      'Constructora Arequipa S.A.2',
      'Empresa Andina S.A.C.10',
      'Agrícola del Norte S.A.C.0',
    ]);
    expect(within(ventana).getByRole('link', { name: 'Empresa Andina S.A.C.' })).toHaveProperty(
      'pathname',
      `/consola/clientes/${ANDINA}/tablero`,
    );
  });
});
