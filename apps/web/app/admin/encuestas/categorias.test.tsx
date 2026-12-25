import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Categoria } from './api';
import { AdministrarCategorias } from './categorias';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const categorias: Categoria[] = [
  { id: 'k1', nombre: 'Contenido', orden: 1, preguntas: 1, en_uso: true },
  { id: 'k2', nombre: 'Sin uso', orden: 2, preguntas: 0, en_uso: false },
  { id: 'k3', nombre: 'Recién elegida', orden: 3, preguntas: 0, en_uso: false },
];

const montar = (estado: number, cuerpo: unknown) => {
  // Sin sesión que renovar: solo cuentan los pedidos de la pantalla.
  const fetch = vi.fn((url: string, _o?: RequestInit) =>
    Promise.resolve(
      url.includes('/auth/')
        ? new Response(null, { status: 401 })
        : estado === 204
          ? new Response(null, { status: 204 })
          : new Response(JSON.stringify(cuerpo), {
              status: estado,
              headers: { 'content-type': 'application/json' },
            }),
    ),
  );
  vi.stubGlobal('fetch', fetch);
  const onCategorias = vi.fn();
  render(
    <AdministrarCategorias
      categorias={categorias}
      enPantalla={new Set(['k3'])}
      onCategorias={onCategorias}
    />,
  );
  fireEvent.click(screen.getByText('Administrar categorías (3)'));
  return { fetch, onCategorias };
};

describe('Administrar categorías (T-142 #574, RN-ENC-02)', () => {
  it('no deja eliminar la que usa una pregunta, guardada o no', () => {
    montar(204, null);
    expect(screen.getByRole('button', { name: 'Eliminar Contenido' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByRole('button', { name: 'Eliminar Recién elegida' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('elimina la que no se usa, después de confirmar', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { fetch, onCategorias } = montar(204, null);
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Sin uso' }));
    expect(await screen.findByText('Se eliminó «Sin uso».')).toBeTruthy();
    expect(fetch.mock.calls.at(-1)?.[0]).toContain('/encuestas/categorias/k2');
    expect(fetch.mock.calls.at(-1)?.[1]?.method).toBe('DELETE');
    expect(onCategorias).toHaveBeenCalledWith([categorias[0], categorias[2]]);
  });

  it('CP-ENC-14: un nombre repetido muestra el mensaje y sigue en edición', async () => {
    const mensaje = 'Ya existe la categoría «Contenido».';
    const { onCategorias } = montar(409, { error: { codigo: 'CONFLICTO', mensaje } });
    fireEvent.click(screen.getByRole('button', { name: 'Renombrar Sin uso' }));
    fireEvent.change(screen.getByLabelText('Nombre nuevo de Sin uso'), {
      target: { value: 'contenido' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(mensaje)).toBeTruthy();
    expect(screen.getByLabelText('Nombre nuevo de Sin uso')).toHaveProperty('value', 'contenido');
    expect(onCategorias).not.toHaveBeenCalled();
  });
});
