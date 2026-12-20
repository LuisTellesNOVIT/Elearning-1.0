import { afterEach, describe, expect, it, vi } from 'vitest';
import { detalleCurso } from './cursos';
import type * as ModuloCursos from './cursos';
import {
  descargarCursos,
  type DescargaPreparada,
  ErrorSecuencia,
  prepararCursos,
} from './descargas';

// T-85 (#440; P-178 #433, punto 10): preparación y descarga en secuencia (RN-PRO-07, P-118).

vi.mock('./cursos', async (original) => ({
  ...(await original<typeof ModuloCursos>()),
  detalleCurso: vi.fn(),
}));

const detalle = (id: string) => ({
  id,
  titulo: `Curso ${id}`,
  portada_url: '',
  obligatorio: true,
  categoria: { id: 'c', nombre: 'Seguridad' },
  modulos: [],
  mi_matricula: { id: `m-${id}` },
});

/** Cache Storage y `fetch` falsos: todo se guarda, salvo las páginas del curso `falla`. */
function navegador(falla?: string) {
  const cache = { put: vi.fn(), delete: vi.fn(), match: vi.fn(), keys: vi.fn() };
  vi.stubGlobal('caches', { open: () => Promise.resolve(cache) });
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: { estimate: () => Promise.resolve({ quota: 1e9, usage: 0 }) },
  });
  vi.stubGlobal('fetch', (ruta: string) =>
    Promise.resolve(
      new Response('<html></html>', { status: falla && ruta.includes(falla) ? 500 : 200 }),
    ),
  );
}

const indice = () =>
  Object.keys(
    (JSON.parse(localStorage.getItem('novit-descargas') ?? '{"cursos":{}}') as { cursos: object })
      .cursos,
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(detalleCurso).mockReset();
  localStorage.clear();
});

const responder = () =>
  vi
    .mocked(detalleCurso)
    .mockImplementation((id) =>
      Promise.resolve({ ok: true, estado: 200, datos: detalle(id) } as never),
    );
const preparar = (ids: string[]): Promise<DescargaPreparada[]> =>
  prepararCursos(ids.map((id) => ({ id, titulo: `Curso ${id}` })));

describe('CP-PRO-25 · descarga en secuencia (T-85 #440, RN-PRO-07)', () => {
  it('CP-PRO-25: baja los cursos uno por uno, en orden, y los registra', async () => {
    navegador();
    responder();
    const pasos: string[] = [];
    await descargarCursos(
      'u',
      await preparar(['a', 'b']),
      (n, titulo) => pasos.push(`${String(n)} ${titulo}`),
      () => pasos.push(`listos ${indice().join()}`),
    );
    expect(pasos).toEqual(['1 Curso a', 'listos a', '2 Curso b', 'listos a,b']);
  });

  it('CP-PRO-25: se detiene en el que falla, dice cuál es y conserva los anteriores', async () => {
    navegador('/cursos/b');
    responder();
    const empezados: number[] = [];
    const error: unknown = await descargarCursos(
      'u',
      await preparar(['a', 'b', 'c']),
      (n) => empezados.push(n),
      () => undefined,
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorSecuencia);
    expect((error as ErrorSecuencia).titulo).toBe('Curso b');
    expect(empezados).toEqual([1, 2]);
    expect(indice()).toEqual(['a']);
  });

  it('CP-PRO-25: pide otra vez las URL firmadas si ya pasaron más de 5 minutos', async () => {
    navegador();
    responder();
    const [a, b] = await preparar(['a', 'b']);
    vi.mocked(detalleCurso).mockClear();
    const lista = [a, { ...b, preparada_en: Date.now() - 6 * 60_000 }] as DescargaPreparada[];
    await descargarCursos(
      'u',
      lista,
      () => undefined,
      () => undefined,
    );
    expect(vi.mocked(detalleCurso).mock.calls).toEqual([['b']]);
  });
});
