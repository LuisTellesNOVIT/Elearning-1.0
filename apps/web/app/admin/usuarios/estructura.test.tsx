import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Estructura } from './estructura';

afterEach(() => {
  vi.unstubAllGlobals();
});

const montar = (respuesta: { estado: number; cuerpo: unknown }, puedeGestionar = true) => {
  const enviados: { url: string; cuerpo: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, o?: RequestInit) => {
      enviados.push({ url, cuerpo: JSON.parse(o?.body as string) });
      return Promise.resolve(
        new Response(JSON.stringify(respuesta.cuerpo), {
          status: respuesta.estado,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }),
  );
  const alCambiar = vi.fn();
  render(
    <Estructura
      sedes={[
        {
          id: 's1',
          nombre: 'Planta Lma',
          region: 'Lima',
          direccion: null,
          activa: true,
          usuarios_asignados: 3,
        },
      ]}
      areas={[{ id: 'a1', nombre: 'Operaciones', usuarios_asignados: 0 }]}
      puestos={[
        {
          id: 'p1',
          nombre: 'Soldador',
          nivel: 'operativo',
          alto_riesgo: true,
          usuarios_asignados: 1,
        },
      ]}
      puedeGestionar={puedeGestionar}
      alCambiar={alCambiar}
    />,
  );
  return { enviados, alCambiar };
};

describe('Editar sedes, áreas y puestos (T-141 #573)', () => {
  it('corrige el nombre y la dirección de una sede', async () => {
    const { enviados, alCambiar } = montar({ estado: 200, cuerpo: { nombre: 'Planta Lima' } });
    fireEvent.click(screen.getByRole('button', { name: 'Editar Planta Lma' }));
    const f = within(screen.getByRole('form', { name: 'Editar Planta Lma' }));
    const nombre = f.getByLabelText(/Nombre de la sede/);
    expect(document.activeElement).toBe(nombre);
    fireEvent.change(nombre, { target: { value: 'Planta Lima' } });
    fireEvent.change(f.getByLabelText(/Dirección/), { target: { value: 'Av. Argentina 1234' } });
    fireEvent.click(f.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Se guardaron los cambios de «Planta Lima».')).toBeTruthy();
    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.url).toContain('/sedes/s1');
    expect(enviados[0]?.cuerpo).toEqual({
      nombre: 'Planta Lima',
      region: 'Lima',
      direccion: 'Av. Argentina 1234',
    });
    expect(alCambiar).toHaveBeenCalledOnce();
  });

  it('RN-ORG-04: un puesto con nombre repetido muestra el mensaje y conserva lo escrito', async () => {
    const mensaje = 'Ya existe un puesto con ese nombre.';
    const { alCambiar } = montar({
      estado: 409,
      cuerpo: { error: { codigo: 'CONFLICTO', mensaje } },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Editar Soldador' }));
    const f = within(screen.getByRole('form', { name: 'Editar Soldador' }));
    expect(f.getByRole('checkbox', { name: /alto riesgo/ })).toHaveProperty('checked', true);
    fireEvent.change(f.getByLabelText(/Nombre del puesto/), { target: { value: 'Operario' } });
    fireEvent.click(f.getByRole('button', { name: 'Guardar cambios' }));
    expect(await f.findByText(mensaje)).toBeTruthy();
    expect(f.getByLabelText(/Nombre del puesto/)).toHaveProperty('value', 'Operario');
    expect(alCambiar).not.toHaveBeenCalled();
  });

  it('quien no gestiona no ve «Editar»', () => {
    montar({ estado: 200, cuerpo: {} }, false);
    expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull();
  });
});
