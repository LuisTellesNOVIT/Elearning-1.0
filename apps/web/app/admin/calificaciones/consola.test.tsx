import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFalsa, EMPRESA_CLIENTE, portalesPedidos } from '../../../pruebas/consola-falsa';
import type { FilaCalificacion, Lista, Resumen, TrabajadorCalificaciones } from './api';
import { PantallaCalificaciones } from './pantalla-calificaciones';

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/consola-falsa'));

afterEach(() => {
  vi.unstubAllGlobals();
  portalesPedidos.length = 0;
});

const RESUMEN: Resumen = {
  indicadores: {
    promedio: 15.2,
    evaluaciones: 1,
    aprobados: 0,
    aprobacion_pct: 0,
    desaprobados: 1,
    recertificacion: { total: 0, vencidos: 0, por_vencer: 0 },
    pendientes: { total: 0, en_curso: 0, no_iniciado: 0 },
  },
  distribucion: [],
  por_curso: [
    { id: 'c1', nombre: 'Trabajos en altura', evaluaciones: 1, aprobacion_pct: 0, promedio: 12 },
  ],
  por_sede: [],
  estados: [{ estado: 'todos', etiqueta: 'Todos', cantidad: 1 }],
  filas_filtradas: 1,
  filas_total: 1,
  hay_filtros: false,
};

const FILA: FilaCalificacion = {
  matricula_id: 'm1',
  usuario: {
    id: 'u1',
    nombre: 'Silvia Ponce',
    nro_documento: '47706962',
    cargo: null,
    sede: null,
  },
  empresa: { id: EMPRESA_CLIENTE, razon_social: 'Constructora Andina S.A.C.' },
  curso: { id: 'c1', titulo: 'Trabajos en altura' },
  obligatorio: true,
  avance_pct: 100,
  nota_final: 12,
  nota_minima: 14,
  intentos: 1,
  estado: { codigo: 'desaprobado', etiqueta: 'Desaprobado' },
  requiere_accion: true,
  texto_puede_rendir: null,
  fecha_evaluacion: '2026-12-01',
  vence_en: null,
  dias_para_vencer: null,
  certificado: null,
  recertificacion: null,
};

const LISTA: Lista<TrabajadorCalificaciones> = {
  datos: [
    {
      usuario: { ...FILA.usuario, sede: null },
      empresa: FILA.empresa,
      estado: FILA.estado,
      requiere_accion: true,
      promedio: 12,
      cursos_al_dia: 0,
      cursos_total: 1,
      cursos: [FILA],
    },
  ],
  total: 1,
  page: 1,
  por_pagina: 50,
};

const rutas = {
  '/calificaciones/resumen': RESUMEN,
  '/calificaciones?': LISTA,
  'POST /calificaciones/exportaciones': {
    id: 'e1',
    tipo: 'calificaciones_xlsx',
    estado: 'lista',
    filas: 1,
    por_correo: false,
    mensaje: null,
    expira_en: '2026-12-17T10:00:00Z',
    archivo: 'calificaciones.xlsx',
    url: '/v1/archivos/e1',
  },
};

describe('Consola › Clientes › Calificaciones (T-70 #411, P-99 #197)', () => {
  it('CP-CAL-01 y CP-CAL-08: el resumen y la lista van con empresa_id del cliente, en la consola', async () => {
    const llamadas = apiFalsa(rutas);
    render(<PantallaCalificaciones empresaId={EMPRESA_CLIENTE} encabezado={<p>Encabezado</p>} />);
    expect(await screen.findByText('Silvia Ponce')).toBeTruthy();
    expect(portalesPedidos).toContain('consola');
    expect(screen.getByText('Encabezado')).toBeTruthy();
    const gets = llamadas.filter(
      (l) => l.metodo === 'GET' && l.url.startsWith('/v1/calificaciones'),
    );
    expect(gets.length).toBeGreaterThanOrEqual(2);
    for (const l of gets) {
      expect(new URL(l.url, 'http://x').searchParams.get('empresa_id')).toBe(EMPRESA_CLIENTE);
    }
    expect(screen.getByText(/Notas de todos los trabajadores de la empresa/)).toBeTruthy();
    // «Matriculados» del curso es del portal admin: la consola no enlaza ahí.
    expect(document.querySelector('a[href^="/admin/"]')).toBeNull();
  });

  it('CP-CAL-04 y CP-CAL-08: el Excel se pide con la empresa del cliente', async () => {
    const llamadas = apiFalsa(rutas);
    render(<PantallaCalificaciones empresaId={EMPRESA_CLIENTE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Exportar Excel/ }));
    await waitFor(() => {
      expect(
        llamadas.some((l) => l.metodo === 'POST' && l.url.startsWith('/v1/calificaciones')),
      ).toBe(true);
    });
    const post = llamadas.find(
      (l) => l.metodo === 'POST' && l.url.startsWith('/v1/calificaciones'),
    );
    expect(post?.cuerpo).toEqual({ tipo: 'calificaciones_xlsx', empresa_id: EMPRESA_CLIENTE });
  });

  it('en el portal admin no manda empresa_id', async () => {
    const llamadas = apiFalsa(rutas);
    render(<PantallaCalificaciones />);
    expect(await screen.findByText('Silvia Ponce')).toBeTruthy();
    expect(portalesPedidos).toContain('admin');
    expect(llamadas.some((l) => l.url.includes('empresa_id'))).toBe(false);
  });
});
