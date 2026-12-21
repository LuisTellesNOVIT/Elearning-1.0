import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as RecorteFoto from '../lib/recorte-foto';
import { FotoPerfil } from './foto-perfil';

vi.mock('../lib/recorte-foto', async (original) => ({
  ...(await original<typeof RecorteFoto>()),
  // jsdom no decodifica imágenes ni tiene canvas: el recorte se prueba en recorte-foto.test.ts.
  recortarFoto: vi.fn(() => Promise.resolve(new Blob(['jpg'], { type: 'image/jpeg' }))),
}));

beforeAll(() => {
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

const json = (estado: number, cuerpo: unknown) =>
  Promise.resolve(
    new Response(cuerpo === null ? null : JSON.stringify(cuerpo), {
      status: estado,
      headers: { 'content-type': 'application/json' },
    }),
  );

function preparar(respuestas: Record<string, () => Promise<Response>>) {
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:vista', revokeObjectURL: () => undefined }),
  );
  const espia = vi.fn((url: string, init?: RequestInit) => {
    const clave = `${init?.method ?? 'GET'} ${url}`;
    const r = respuestas[clave];
    if (!r) throw new Error(`Sin respuesta para ${clave}`);
    return r();
  });
  vi.stubGlobal('fetch', espia);
  return espia;
}

const elegir = (archivo: File) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [archivo] } });
};

describe('T-89 · foto de perfil en Mi perfil (P-185 #464)', () => {
  it('CP-USR-28: «Subir foto» muestra la vista previa recortada y «Guardar foto» la sube', async () => {
    const espia = preparar({
      'POST /v1/me/foto': () => json(200, { foto_url: 'https://archivos.test/rosa.jpg' }),
    });
    const alCambiar = vi.fn();
    render(<FotoPerfil nombre="Rosa Huamán" foto={null} alCambiar={alCambiar} />);
    expect(screen.queryByRole('button', { name: 'Quitar foto' })).toBeNull();
    const input = document.querySelector('input[type="file"]');
    expect(input?.getAttribute('accept')).toBe('image/jpeg,image/png');
    expect(screen.getByRole('button', { name: 'Subir foto' })).toBeTruthy();

    elegir(new File(['x'], 'rosa.png', { type: 'image/png' }));
    const ventana = await screen.findByRole('dialog', { name: 'Tu foto nueva' });
    expect(
      within(ventana).getByRole('img', { name: 'Vista previa de la foto de Rosa Huamán' }),
    ).toBeTruthy();
    fireEvent.click(within(ventana).getByRole('button', { name: 'Guardar foto' }));
    await waitFor(() => {
      expect(alCambiar).toHaveBeenCalledWith('https://archivos.test/rosa.jpg');
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Listo. Guardamos tu foto.');
    const [, init] = espia.mock.calls.find(([url]) => url === '/v1/me/foto') ?? [];
    expect(init?.body).toBeInstanceOf(FormData);
    expect((init?.body as FormData).get('archivo')).toBeInstanceOf(Blob);
  });

  it('CP-USR-29: otro tipo o más de 5 MB se rechaza sin subir nada', () => {
    const espia = preparar({});
    render(<FotoPerfil nombre="Rosa Huamán" foto={null} alCambiar={() => undefined} />);
    elegir(new File(['x'], 'rosa.gif', { type: 'image/gif' }));
    expect(screen.getByRole('alert').textContent).toBe('La foto debe ser JPG o PNG de hasta 5 MB.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(espia).not.toHaveBeenCalled();
  });

  it('CP-USR-30: con foto, «Cambiar foto» y «Quitar foto»; quitarla vuelve a las iniciales', async () => {
    preparar({ 'DELETE /v1/me/foto': () => json(204, null) });
    const alCambiar = vi.fn();
    render(
      <FotoPerfil
        nombre="Rosa Huamán"
        foto="https://archivos.test/rosa.jpg"
        alCambiar={alCambiar}
      />,
    );
    expect(screen.getByRole('button', { name: 'Cambiar foto' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar foto' }));
    await waitFor(() => {
      expect(alCambiar).toHaveBeenCalledWith(null);
    });
    expect(screen.getByRole('status').textContent).toBe('Listo. Quitamos tu foto.');
  });

  it('el error de la API se muestra con su mensaje', async () => {
    preparar({
      'POST /v1/me/foto': () =>
        json(422, {
          error: {
            codigo: 'VALIDACION',
            mensaje: 'Revisa los datos.',
            fields: [{ campo: 'archivo', mensaje: 'La foto debe ser JPG o PNG de hasta 5 MB.' }],
          },
        }),
    });
    render(<FotoPerfil nombre="Rosa Huamán" foto={null} alCambiar={() => undefined} />);
    elegir(new File(['x'], 'rosa.jpg', { type: 'image/jpeg' }));
    const ventana = await screen.findByRole('dialog', { name: 'Tu foto nueva' });
    fireEvent.click(within(ventana).getByRole('button', { name: 'Guardar foto' }));
    expect(
      await within(ventana).findByText('La foto debe ser JPG o PNG de hasta 5 MB.'),
    ).toBeTruthy();
  });
});
