import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../pruebas/api-falsa';
import { ResumenTrabajador, useResumenTrabajador } from './mi-perfil';

const Resumen = () => <ResumenTrabajador resumen={useResumenTrabajador(true)} />;

beforeAll(() => {
  // jsdom no implementa la ventana nativa (como en Mi rendimiento).
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const certificado = (codigo: string, i: number) => ({
  id: `c${String(i)}`,
  codigo: `FS-SST-2026-${String(i)}`,
  estado: { codigo, etiqueta: codigo === 'vigente' ? 'Vigente' : 'Por vencer' },
  curso: { id: `k${String(i)}`, codigo: 'SST', titulo: `Curso ${String(i)}` },
  vence_en: '2027-10-09',
});

const LOGROS = {
  puntos: 1250,
  nivel: { numero: 2, nombre: 'Aprendiz', desde: 1000 },
  siguiente_nivel: { numero: 3, nombre: 'Experto', desde: 2000 },
  faltan: 750,
  movimientos: [
    {
      id: 'm1',
      motivo: 'curso_aprobado',
      puntos: 200,
      descripcion: 'Aprobaste SST',
      creado_en: '2026-12-01T15:00:00Z',
    },
  ],
};

const API = {
  '/me/logros': LOGROS,
  '/me/matriculas': { datos: [], total: 8 },
  '/me/certificados': {
    datos: ['vigente', 'por_vencer', 'vencido', 'revocado', 'vigente'].map(certificado),
  },
};

describe('Mi perfil · resumen del trabajador (T-78 #423, P-178 #431; T-89 #465)', () => {
  it('HU-T12 · muestra puntos, cursos y solo los certificados vigentes o por vencer', async () => {
    apiConError(403, API);
    render(<Resumen />);
    const resumen = await screen.findByRole('list', { name: 'Tu resumen' });
    const cifra = (c: string) => resumen.querySelector(`[data-cifra="${c}"]`);
    expect(cifra('puntos')?.textContent).toContain('1,250');
    expect(cifra('cursos')?.textContent).toContain('8');
    expect(cifra('certs.')?.textContent).toContain('3');
    expect(cifra('certs.')?.textContent).toContain('certificados vigentes');
  });

  it('T-89: cada cifra es un botón que abre su detalle en una ventana, sin llamadas nuevas a la API', async () => {
    const espia = apiConError(403, API);
    render(<Resumen />);
    const resumen = await screen.findByRole('list', { name: 'Tu resumen' });
    const llamadas = espia.mock.calls.length;
    const puntos = within(resumen).getByRole('button', { name: /1,250 puntos/ });
    expect(puntos.getAttribute('aria-haspopup')).toBe('dialog');

    fireEvent.click(puntos);
    const ventana = screen.getByRole('dialog', { name: 'Tus puntos' });
    expect(ventana.textContent).toContain('Nivel 2 · Aprendiz');
    expect(ventana.textContent).toContain('Te faltan 750 puntos para el nivel 3 · Experto.');
    expect(within(ventana).getByRole('link', { name: 'Ver mis logros e insignias' })).toBeTruthy();
    fireEvent.click(within(ventana).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(within(resumen).getByRole('button', { name: /certificados vigentes/ }));
    const certs = screen.getByRole('dialog', { name: 'Tus certificados vigentes' });
    expect(within(certs).getAllByRole('listitem')).toHaveLength(3);
    // Un clic en el fondo (la propia ventana) la cierra.
    fireEvent.click(certs);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(espia.mock.calls.length).toBe(llamadas);
  });

  it('RN-SEG · sin el rol trabajador (403) no muestra la tarjeta', async () => {
    const espia = apiConError(403);
    const { container } = render(<Resumen />);
    await waitFor(() => {
      const rutas = espia.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/v1/me/'));
      expect(rutas).toHaveLength(3);
    });
    await waitFor(() => {
      expect(container.childElementCount).toBe(0);
    });
  });
});
