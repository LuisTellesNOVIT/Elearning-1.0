import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type * as ModuloCertificados from '../../../lib/certificados';
import type { CertificadoPropio } from '../../../lib/certificados';
import { PantallaCertificados } from './pantalla-certificados';

// T-76 (#421): «Ver certificado» en Mis certificados abre la verificación pública
// `/verificar/{codigo}` (prototipo `is.certificados`; CP-CER-03). El revocado no lo muestra, como
// tampoco su enlace de verificación ni su descarga (P-97 #195).

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));
vi.mock('../../../components/encuestas-pendientes', () => ({ AvisosEncuesta: () => null }));

const certificado = (
  codigo: string,
  titulo: string,
  estado: CertificadoPropio['estado'],
): CertificadoPropio => ({
  id: codigo,
  codigo,
  estado,
  curso: { id: `curso-${codigo}`, codigo: 'SST', titulo },
  nota: 18,
  emitido_en: '2026-11-17T15:00:00.000Z',
  vence_en: estado.codigo === 'revocado' ? null : '2027-11-17T15:00:00.000Z',
  descargable: estado.codigo !== 'revocado',
  enlace_verificacion: `/verificar/${codigo}`,
  recertificacion: null,
});

const DATOS = [
  certificado('FS-SST-2026-00000123', 'Seguridad y Salud en el Trabajo', {
    codigo: 'vigente',
    etiqueta: 'Vigente',
  }),
  certificado('FS-LOTO-2026-00000456', 'Bloqueo y etiquetado de energías peligrosas', {
    codigo: 'revocado',
    etiqueta: 'Revocado',
  }),
];

vi.mock('../../../lib/certificados', async (original) => ({
  ...(await original<typeof ModuloCertificados>()),
  misCertificados: vi.fn(() => Promise.resolve({ ok: true, datos: { datos: DATOS } })),
}));

const tarjeta = (codigo: string) => {
  const elemento = document.querySelector(`[data-certificado="${codigo}"]`);
  if (!(elemento instanceof HTMLElement)) throw new Error(`Sin tarjeta ${codigo}`);
  return elemento;
};

describe('Mis certificados · «Ver certificado» (T-76 #421, CP-CER-03)', () => {
  it('CP-CER-03: «Ver certificado» abre /verificar/{codigo} del certificado', async () => {
    render(<PantallaCertificados />);
    await screen.findByRole('list', { name: 'Mis certificados' });
    const enlace = within(tarjeta('FS-SST-2026-00000123')).getByRole('link', {
      name: 'Ver certificado de Seguridad y Salud en el Trabajo',
    });
    expect(enlace.getAttribute('href')).toBe('/verificar/FS-SST-2026-00000123');
    expect(enlace.textContent).toBe('Ver certificado');
  });

  it('P-97: el revocado no muestra «Ver certificado» ni otras acciones', async () => {
    render(<PantallaCertificados />);
    await screen.findByRole('list', { name: 'Mis certificados' });
    const revocado = tarjeta('FS-LOTO-2026-00000456');
    expect(within(revocado).queryByRole('link')).toBeNull();
    expect(within(revocado).queryByRole('button')).toBeNull();
  });
});
