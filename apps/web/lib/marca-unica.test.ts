import { afterEach, describe, expect, it, vi } from 'vitest';
import { rutaMarcaUnica } from './marca-unica';

const conMarcas = (...claves: string[]) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(claves.map((clave) => ({ clave })))))),
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Login con una sola aseguradora (T-173 #626)', () => {
  it('solo SANNA lleva a su login; FeSeguros sola o las dos, al de siempre', async () => {
    const claves = ['feseguros', 'sanna'];
    conMarcas('sanna');
    expect(await rutaMarcaUnica(claves)).toBe('/sanna/ingresar');
    conMarcas('feseguros');
    expect(await rutaMarcaUnica(claves)).toBeNull();
    conMarcas('feseguros', 'sanna');
    expect(await rutaMarcaUnica(claves)).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('sin red')));
    expect(await rutaMarcaUnica(claves)).toBeNull();
  });
});
