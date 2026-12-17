import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../pruebas/api-falsa';
import { ResumenTrabajador } from './mi-perfil';

afterEach(() => {
  vi.unstubAllGlobals();
});

const certificado = (codigo: string) => ({ estado: { codigo, etiqueta: codigo } });

describe('Mi perfil · resumen del trabajador (T-78 #423, P-178 #431)', () => {
  it('HU-T12 · muestra puntos, cursos y solo los certificados vigentes o por vencer', async () => {
    apiConError(403, {
      '/me/logros': { puntos: 1250 },
      '/me/matriculas': { datos: [], total: 8 },
      '/me/certificados': {
        datos: ['vigente', 'por_vencer', 'vencido', 'revocado', 'vigente'].map(certificado),
      },
    });
    render(<ResumenTrabajador />);
    const resumen = await screen.findByLabelText('Tu resumen');
    expect(resumen.textContent).toContain('1,250');
    expect(resumen.textContent).toContain('puntos');
    expect(resumen.textContent).toContain('8');
    expect(resumen.textContent).toContain('3');
    expect(resumen.textContent).toContain('certificados vigentes');
  });

  it('RN-SEG · sin el rol trabajador (403) no muestra la tarjeta', async () => {
    const espia = apiConError(403);
    const { container } = render(<ResumenTrabajador />);
    await waitFor(() => {
      const rutas = espia.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/v1/me/'));
      expect(rutas).toHaveLength(3);
    });
    expect(container.textContent).toBe('');
  });
});
