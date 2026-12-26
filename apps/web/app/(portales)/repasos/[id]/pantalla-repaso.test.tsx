import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PreguntaRepaso, Repaso } from '../../../../lib/repasos';
import type * as Sesion from '../../../../lib/sesion';
import { ContenidoRepaso } from './pantalla-repaso';

// T-160 (#601): el repaso del trabajador (RN-RPS-04 a RN-RPS-06, CP-RPS-03).

vi.mock('../../../../lib/sesion', async (original) => ({
  ...(await original<typeof Sesion>()),
  tokenVigente: () => Promise.resolve({ token: 'x' }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const pregunta = (n: number, d: Partial<PreguntaRepaso> = {}): PreguntaRepaso => ({
  pregunta_id: `p${String(n)}`,
  tipo: 'unica',
  enunciado: `¿Pregunta ${String(n)}?`,
  alternativas: [
    { id: `a${String(n)}`, texto: 'Bloquear' },
    { id: `b${String(n)}`, texto: 'Seguir' },
  ],
  correccion: null,
  ...d,
});
const corregida = (n: number, marcada: 'a' | 'b') =>
  pregunta(n, {
    correccion: {
      correcta: marcada === 'a',
      marcadas: [`${marcada}${String(n)}`],
      correctas: [`a${String(n)}`],
      explicacion: 'El bloqueo protege.',
    },
  });
const repaso = (preguntas: PreguntaRepaso[], estado: Repaso['estado'] = 'pendiente'): Repaso => ({
  id: 'r1',
  curso: { id: 'c1', titulo: 'Trabajos en caliente' },
  dia: 7,
  estado,
  vence_en: '2027-03-16T04:59:59.000Z',
  lecturas: [{ id: 'l1', titulo: 'Guía de bloqueo' }],
  preguntas,
});

/** Responde en orden; cada elemento es [estado, cuerpo]. */
function api(...respuestas: [number, unknown][]) {
  const pedidos: { metodo: string; cuerpo: unknown }[] = [];
  vi.stubGlobal('fetch', (_url: string, o: RequestInit = {}) => {
    pedidos.push({
      metodo: o.method ?? 'GET',
      cuerpo: typeof o.body === 'string' ? (JSON.parse(o.body) as unknown) : null,
    });
    const [estado, cuerpo] = respuestas.shift() ?? [500, {}];
    return Promise.resolve(
      new Response(JSON.stringify(cuerpo), {
        status: estado,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  return pedidos;
}

describe('Repaso (T-160 #601)', () => {
  it('corrige al momento, muestra la explicación y la lectura, y termina', async () => {
    const pedidos = api(
      [200, repaso([pregunta(1), pregunta(2)])],
      [200, repaso([corregida(1, 'b'), pregunta(2)])],
      [200, repaso([corregida(1, 'b'), corregida(2, 'a')], 'respondido')],
    );
    render(<ContenidoRepaso id="r1" />);
    expect(await screen.findByRole('heading', { name: '¿Pregunta 1?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(await screen.findByText('No era esa.')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('El bloqueo protege.');
    expect(screen.getByRole('button', { name: /Bloquear.*Correcta/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Guía de bloqueo' }).getAttribute('href')).toEqual(
      expect.stringContaining('l1'),
    );
    expect(pedidos[1]).toEqual({
      metodo: 'POST',
      cuerpo: { pregunta_id: 'p1', alternativas: ['b1'] },
    });
    // Ya corregida, tocar otra alternativa no vuelve a responder.
    fireEvent.click(screen.getByRole('button', { name: /Bloquear/ }));
    expect(pedidos).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente pregunta' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '¿Pregunta 2?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Terminar repaso' }));
    expect(screen.getByRole('heading', { name: 'Terminaste tu repaso' })).toBeTruthy();
    expect(screen.getByText(/Recordaste 1 de 2/)).toBeTruthy();
  });

  it('con varias correctas se marca y se confirma', async () => {
    const pedidos = api(
      [200, repaso([pregunta(1, { tipo: 'multiple' })])],
      [200, repaso([corregida(1, 'a')], 'respondido')],
    );
    render(<ContenidoRepaso id="r1" />);
    const confirmar = await screen.findByRole('button', { name: 'Confirmar respuesta' });
    expect(confirmar.hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    fireEvent.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(pedidos).toHaveLength(1);
    fireEvent.click(confirmar);
    await waitFor(() => {
      expect(pedidos[1]?.cuerpo).toEqual({ pregunta_id: 'p1', alternativas: ['a1', 'b1'] });
    });
  });

  it('sigue en la primera sin responder', async () => {
    api([200, repaso([corregida(1, 'a'), pregunta(2)])]);
    render(<ContenidoRepaso id="r1" />);
    expect(await screen.findByText('Repaso · 2 de 2')).toBeTruthy();
  });

  it('fuera de plazo no se responde y se aclara que la nota sigue igual', async () => {
    api([200, repaso([pregunta(1)], 'no_respondido')]);
    render(<ContenidoRepaso id="r1" />);
    expect(
      await screen.findByRole('heading', { name: 'El plazo de este repaso terminó' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bloquear' })).toBeNull();
  });

  it('el de otra persona no se ve; si falla el envío, se puede volver a marcar', async () => {
    api([404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No existe.' } }]);
    const { unmount } = render(<ContenidoRepaso id="r1" />);
    expect(await screen.findByText('Este repaso no existe o no es tuyo.')).toBeTruthy();
    unmount();

    api(
      [200, repaso([pregunta(1)])],
      [410, { error: { codigo: 'ENLACE_VENCIDO', mensaje: 'El plazo terminó.' } }],
    );
    render(<ContenidoRepaso id="r1" />);
    const boton = await screen.findByRole('button', { name: 'Bloquear' });
    fireEvent.click(boton);
    expect(await screen.findByText('El plazo terminó.')).toBeTruthy();
    expect(boton.getAttribute('aria-pressed')).toBe('false');
  });
});
