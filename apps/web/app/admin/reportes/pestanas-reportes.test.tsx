import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Perfil } from '../../../components/portal-con-sesion';
import type { ReporteAvance, ReporteCertificados, ReporteCursos } from './api';
import { PantallaReportes } from './pantalla-reportes';

/** T-83 (#438; P-178 #433, punto 4; P-183 #454): pestañas de Reportes con una API falsa. */

const perfil = vi.hoisted(() => ({
  actual: {
    id: 'sup',
    nombres: 'Rosa',
    apellido_paterno: 'Delgado',
    portal: 'admin',
    debe_cambiar_password: false,
    empresa: null,
    roles: ['supervisor'],
    permisos: ['reporte.ver'],
  },
}));

vi.mock('../../../components/portal-con-sesion', () => ({
  PortalConSesion: ({ children }: { children: (p: Perfil) => ReactNode }) => (
    <>{children(perfil.actual as unknown as Perfil)}</>
  ),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const avance: ReporteAvance = {
  emitido_en: '2026-12-20T15:00:00Z',
  fecha_corte: '2026-12-20',
  periodo: { desde: '2026-12-01', hasta: '2026-12-20' },
  alcance: 'empresa',
  empresa: null,
  indicadores: {
    cumplimiento: { asignados: 0, cumplen: 0, porcentaje: null },
    trabajadores: { trabajadores: 0, al_dia: 0 },
    con_cursos_vencidos: 0,
    vencimientos: { vencidos: 0, por_vencer: 0 },
    horas: { total: 0, por_trabajador: null },
    nota_promedio: null,
    cursos_activos: { total: 0, obligatorios: 0 },
    certificados_vigentes: 0,
  },
  por_area: [],
  por_sede: [],
  cursos_criticos: [],
  trabajadores: [],
};
const cursos: ReporteCursos = {
  fecha_corte: '2026-12-20',
  cursos: [
    {
      curso_id: 'alt',
      titulo: 'Trabajos en altura',
      obligatorio: true,
      alto_riesgo: true,
      inscritos: 1200,
      avance: { asignados: 4, cumplen: 2, porcentaje: 50 },
      evaluaciones: 3,
      aprobacion_pct: 67,
      nota_promedio: 15.1,
    },
    {
      curso_id: 'rcp',
      titulo: 'Primeros auxilios',
      obligatorio: false,
      alto_riesgo: false,
      inscritos: 1,
      avance: { asignados: 0, cumplen: 0, porcentaje: null },
      evaluaciones: 0,
      aprobacion_pct: null,
      nota_promedio: null,
    },
  ],
};
const certificados: ReporteCertificados = {
  fecha_corte: '2026-12-20',
  vigentes: 48,
  por_vencer: 5,
  vencidos: 3,
  por_mes: Array.from({ length: 12 }, (_, i) => ({
    mes: i === 0 ? '2026-12' : `2027-${String(i).padStart(2, '0')}`,
    cantidad: i === 0 ? 1 : i === 1 ? 46 : 0,
  })),
  despues: 1,
};

function api(rutas: Record<string, unknown>): string[] {
  const pedidas: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((entrada: string) => {
      pedidas.push(entrada);
      const cuerpo = rutas[entrada];
      return Promise.resolve(
        new Response(JSON.stringify(cuerpo ?? { error: { mensaje: 'Recurso no disponible.' } }), {
          status: cuerpo === undefined ? 404 : 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }),
  );
  return pedidas;
}

describe('T-83 · Reportes «Por curso» y «Certificados y vencimientos»', () => {
  it('CP-REP-13: «Por curso» pide sus datos al abrirse, una sola vez, y muestra avance, aprobación y «—»', async () => {
    const pedidas = api({ '/v1/reportes/avance': avance, '/v1/reportes/cursos': cursos });
    render(<PantallaReportes />);
    expect(await screen.findByText('Cumplimiento general')).toBeTruthy();
    expect(pedidas).not.toContain('/v1/reportes/cursos');
    fireEvent.click(screen.getByRole('tab', { name: 'Por curso' }));
    const fila = await screen.findByRole('row', { name: /Trabajos en altura/ });
    expect(within(fila).getByText('Alto riesgo')).toBeTruthy();
    expect(
      within(fila)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['1,200', '2/4 · 50 %', '67 %', '15.1/20']);
    const opcional = screen.getByRole('row', { name: /Primeros auxilios/ });
    expect(within(opcional).getByText('Opcional')).toBeTruthy();
    expect(
      within(opcional)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['1', '—', '—', '—']);
    fireEvent.click(screen.getByRole('tab', { name: 'Cumplimiento' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Por curso' }));
    expect(pedidas.filter((p) => p === '/v1/reportes/cursos')).toHaveLength(1);
  });

  it('CP-REP-14: los tres totales, los 12 meses y los que vencen después; en la consola, de la empresa', async () => {
    const pedidas = api({
      '/v1/reportes/avance?empresa_id=e1': avance,
      '/v1/reportes/certificados?empresa_id=e1': certificados,
    });
    render(<PantallaReportes empresaId="e1" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Certificados y vencimientos' }));
    expect(await screen.findByText('dic 2026: 1 certificado')).toBeTruthy();
    expect(screen.getByText('ene 2027: 46 certificados')).toBeTruthy();
    expect(screen.getByText('nov 2027: 0 certificados')).toBeTruthy();
    expect(screen.getByText('1 certificado vence después de nov 2027.')).toBeTruthy();
    expect(screen.getByText('Vigentes').closest('li')?.textContent).toContain('48');
    expect(screen.getByText('Vencidos').closest('li')?.textContent).toContain('3');
    expect(pedidas).toContain('/v1/reportes/certificados?empresa_id=e1');
  });

  it('muestra el error de la API en su pestaña, sin afectar a las demás', async () => {
    api({ '/v1/reportes/avance': avance });
    render(<PantallaReportes />);
    fireEvent.click(screen.getByRole('tab', { name: 'Por curso' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Recurso no disponible.');
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Cumplimiento' }));
    expect(screen.getByText('Cumplimiento general')).toBeTruthy();
  });
});
