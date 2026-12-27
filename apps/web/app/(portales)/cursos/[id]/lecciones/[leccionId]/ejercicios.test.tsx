import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claseLeccion, ejercicioDe, tituloLimpio } from '../../../../../../lib/clase-leccion';
import { ponerMarca } from '../../../../../../lib/marca';
import { Ejercicio } from './ejercicios';

const tocar = (nombre: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name: nombre }));
};

const abrir = async (ejercicio: 'peligros' | 'pasos' | 'decidir', onFinal: () => void) => {
  render(<Ejercicio codigo="LOTO" ejercicio={ejercicio} html="<p>Escrito</p>" onFinal={onFinal} />);
  await screen.findByText('Este ejercicio es de práctica: no cambia tu nota.');
};

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal('fetch', (ruta: string) =>
    Promise.resolve(new Response(readFileSync(`public${ruta}`, 'utf8'))),
  );
});
afterEach(() => {
  // Se desmonta antes de quitar IntersectionObserver: un efecto tardío lo buscaba y fallaba.
  cleanup();
  ponerMarca(null);
  vi.unstubAllGlobals();
});

// jsdom no lo trae.
Element.prototype.scrollIntoView = vi.fn();

describe('T-152, T-155 · ejercicios interactivos', () => {
  it('la lección se reconoce por su título; con otro título se ve como lectura', () => {
    const l = { tipo: 'texto', titulo: '[MUESTRA] Ejercicio: Encuentra el peligro' };
    expect(ejercicioDe(l)).toBe('peligros');
    expect(claseLeccion(l)).toBe('interactivo');
    expect(tituloLimpio(l.titulo)).toBe('Encuentra el peligro');
    const otra = { tipo: 'texto', titulo: 'Ejercicio: Otro' };
    expect(ejercicioDe(otra)).toBeNull();
    expect(claseLeccion(otra)).toBe('lectura');
  });

  it('T-173: el número de cada peligro va encima de todas las zonas y no las tapa al tocar', async () => {
    const { container } = render(
      <Ejercicio codigo="DIABET" ejercicio="peligros" html="<p>Escrito</p>" onFinal={vi.fn()} />,
    );
    await screen.findByText('Este ejercicio es de práctica: no cambia tu nota.');
    tocar('Pies descalzos');
    tocar('Bolsa de agua caliente');
    const zonas = [...container.querySelectorAll('img ~ *')];
    expect(zonas.map((z) => z.tagName)).toEqual([...Array<string>(6).fill('BUTTON'), 'DIV', 'DIV']);
    expect(zonas.slice(6).map((z) => z.textContent)).toEqual(['1', '2']);
  });

  it('T-173: en la aseguradora de salud se busca un riesgo para la salud, no un peligro', async () => {
    ponerMarca('sanna');
    render(
      <Ejercicio codigo="PRESIO" ejercicio="peligros" html="<p>Escrito</p>" onFinal={vi.fn()} />,
    );
    expect(
      await screen.findByRole('heading', { name: 'Encuentra los 4 riesgos para la salud' }),
    ).toBeTruthy();
    tocar('Libreta');
    expect(screen.getByRole('status').textContent).toContain('Esto no es un riesgo.');
    expect(document.body.textContent).not.toMatch(/peligro/i);
    expect(tituloLimpio('[MUESTRA] Ejercicio: Encuentra el peligro')).toBe('Encuentra el riesgo');
  });

  it('RN-PRO-02: encontrar los 4 peligros lo completa; lo que está bien no cuenta', async () => {
    const onFinal = vi.fn();
    await abrir('peligros', onFinal);
    tocar('Extintor');
    expect(screen.getByRole('status').textContent).toContain('Esto no es un peligro.');
    expect(screen.queryByRole('list', { name: 'Peligros encontrados' })).toBeNull();
    tocar('Tablero eléctrico');
    tocar('Válvula de aire');
    tocar('Manómetro');
    expect(screen.getByText('3 de 4 peligros')).toBeTruthy();
    expect(onFinal).not.toHaveBeenCalled();
    tocar('Carga levantada');
    expect(screen.getByText('✓ Encontraste los 4 peligros')).toBeTruthy();
    // Los encontrados van en verde y numerados, con su explicación; lo que está bien, en gris.
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(document.querySelectorAll('img ~ div')[2]?.textContent).toBe('3');
    expect(screen.getByRole('button', { name: 'Manómetro' }).dataset.tono).toBe('bien');
    expect(screen.getByRole('button', { name: 'Extintor' }).dataset.tono).toBe('neutro');
    expect(onFinal).toHaveBeenCalledTimes(1);
    tocar('Repetir el ejercicio');
    expect(screen.getByText('0 de 4 peligros')).toBeTruthy();
    expect(onFinal).toHaveBeenCalledTimes(1);
  });

  it('ordenar: un paso fuera de orden explica por qué y no avanza', async () => {
    const onFinal = vi.fn();
    await abrir('pasos', onFinal);
    tocar(/^Verifica/);
    expect(screen.getByRole('status').textContent).toContain('Primero identifica las energías');
    for (const p of [/^Prepárate/, /^Apaga/, /^Aísla/, /^Bloquea/, /^Libera/]) tocar(p);
    expect(onFinal).not.toHaveBeenCalled();
    tocar(/^Verifica/);
    expect(screen.getByText('✓ Lo lograste con 1 error')).toBeTruthy();
    expect(onFinal).toHaveBeenCalledTimes(1);
  });

  it('decidir: muestra la consecuencia, deja volver a decidir y termina con las 2 correctas', async () => {
    const onFinal = vi.fn();
    await abrir('decidir', onFinal);
    tocar(/Corto el candado/);
    expect(screen.getByRole('status').textContent).toContain('Raúl estaba detrás de la faja.');
    tocar('Volver a decidir');
    tocar(/ubiquen a Raúl/);
    expect(onFinal).not.toHaveBeenCalled();
    tocar(/Siguiente decisión/);
    tocar(/Espero a que ponga el suyo/);
    expect(screen.getByText('✓ Resolviste las 2 decisiones')).toBeTruthy();
    expect(onFinal).toHaveBeenCalledTimes(1);
  });

  it('si no hay datos del curso o no cargan, muestra el ejercicio escrito', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })));
    render(<Ejercicio codigo="OTRO" ejercicio="pasos" html="<p>Escrito</p>" onFinal={vi.fn()} />);
    expect(await screen.findByText('Escrito')).toBeTruthy();
  });
});
