import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type * as ModuloCertificados from '../../../lib/certificados';
import { type CertificadoPropio, guardarPdf, obtenerPdf } from '../../../lib/certificados';
import { PantallaCertificados } from './pantalla-certificados';

// T-76 (#421) y pedido de NOVIT del 20/12/2026: «Ver certificado» abre el PDF emitido dentro del
// portal, con «Exportar a PDF». El revocado no lo muestra, como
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
  obtenerPdf: vi.fn(() => Promise.resolve({ pdf: new Blob(['%PDF']) })),
  guardarPdf: vi.fn(),
}));
vi.mock('../../../lib/pdf', () => ({
  cargarPdfJs: () =>
    Promise.resolve({
      getDocument: () => ({
        destroy: () => Promise.resolve(),
        promise: Promise.resolve({
          getPage: () =>
            Promise.resolve({
              getViewport: ({ scale }: { scale: number }) => ({
                width: 842 * scale,
                height: 595 * scale,
              }),
              render: () => ({ promise: Promise.resolve() }),
            }),
        }),
      }),
    }),
}));

beforeAll(() => {
  // jsdom no implementa la ventana nativa.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

const tarjeta = (codigo: string) => {
  const elemento = document.querySelector(`[data-certificado="${codigo}"]`);
  if (!(elemento instanceof HTMLElement)) throw new Error(`Sin tarjeta ${codigo}`);
  return elemento;
};

describe('Mis certificados · «Ver certificado» (T-76 #421)', () => {
  it('con ?ver=… abre ese certificado, y al cerrar limpia la dirección (T-168 #615)', async () => {
    window.history.replaceState(null, '', '/certificados?ver=FS-SST-2026-00000123');
    render(<PantallaCertificados />);
    const visor = await screen.findByRole('dialog', { name: 'Seguridad y Salud en el Trabajo' });
    fireEvent.click(within(visor).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('«Ver certificado» muestra el PDF emitido y permite exportarlo', async () => {
    render(<PantallaCertificados />);
    await screen.findByRole('list', { name: 'Mis certificados' });
    fireEvent.click(
      within(tarjeta('FS-SST-2026-00000123')).getByRole('button', {
        name: 'Ver certificado de Seguridad y Salud en el Trabajo',
      }),
    );
    const visor = await screen.findByRole('dialog', { name: 'Seguridad y Salud en el Trabajo' });
    await vi.waitFor(() => {
      expect(within(visor).queryByText('Abriendo tu certificado…')).toBeNull();
    });
    expect(within(visor).getByRole('img').getAttribute('aria-label')).toBe(
      'Certificado de Seguridad y Salud en el Trabajo, código FS-SST-2026-00000123, nota 18.0, emitido el 17/11/2026 y vence el 17/11/2027',
    );
    expect(obtenerPdf).toHaveBeenCalledWith({ id: 'FS-SST-2026-00000123' });

    fireEvent.click(within(visor).getByRole('button', { name: 'Exportar a PDF' }));
    expect(guardarPdf).toHaveBeenCalledWith('FS-SST-2026-00000123', expect.any(Blob));
    fireEvent.click(within(visor).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('P-97: el revocado no muestra «Ver certificado» ni otras acciones', async () => {
    render(<PantallaCertificados />);
    await screen.findByRole('list', { name: 'Mis certificados' });
    const revocado = tarjeta('FS-LOTO-2026-00000456');
    expect(within(revocado).queryByRole('link')).toBeNull();
    expect(within(revocado).queryByRole('button')).toBeNull();
  });
});
