import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ModuloCursos from '../../../lib/cursos';
import { catalogo, type CursoCatalogo } from '../../../lib/cursos';
import { PantallaCatalogo } from './pantalla-catalogo';

// T-76 (#421), CP-CUR-11: el catálogo filtra por duración y ordena (Relevancia, Nombre A-Z,
// Obligatorios primero) en la pantalla, con lo que ya entrega GET /cursos.

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

// T-85 (#440): la búsqueda de la cabecera llega en `?q=`.
const url = vi.hoisted(() => ({ busqueda: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/catalogo',
  useSearchParams: () => new URLSearchParams(url.busqueda),
}));

const categoria = { id: 'c1', nombre: 'Seguridad' };
const curso = (id: string, titulo: string, duracion_min: number, obligatorio: boolean) =>
  ({
    id,
    codigo: id.toUpperCase(),
    titulo,
    descripcion: '',
    portada_url: '',
    duracion_min,
    nivel: 'basico',
    obligatorio,
    alto_riesgo: false,
    estado: 'publicado',
    propio: false,
    categoria,
    mi_matricula: null,
    puede_inscribirse: !obligatorio,
    bloqueo: { bloqueado: false, mensaje: null },
  }) satisfies CursoCatalogo;

const DATOS = [
  curso('alt', 'Trabajos en altura', 240, false),
  curso('sst', 'Seguridad y Salud en el Trabajo (SST)', 90, true),
  curso('esp', 'Espacios confinados', 300, false),
  curso('inc', 'Prevención y control de incendios', 120, true),
];

// En el orden de las rutas del puesto, distinto del catálogo.
const RECOMENDADOS = vi.hoisted((): string[] => []);

vi.mock('../../../lib/cursos', async (original) => ({
  ...(await original<typeof ModuloCursos>()),
  catalogo: vi.fn(() =>
    Promise.resolve({
      ok: true,
      datos: {
        datos: DATOS,
        total: DATOS.length,
        categorias: [categoria],
        recomendados: RECOMENDADOS,
      },
    }),
  ),
}));

const mostrados = () =>
  within(screen.getByRole('list', { name: 'Cursos del catálogo' }))
    .getAllByRole('article')
    .map((a) => a.getAttribute('data-curso'));

describe('Catálogo · filtro por duración y orden (T-76 #421, CP-CUR-11)', () => {
  it('CP-CUR-11: filtra por duración con los rangos del prototipo y actualiza el conteo', async () => {
    render(<PantallaCatalogo />);
    await waitFor(() => {
      expect(mostrados()).toEqual(['alt', 'sst', 'esp', 'inc']);
    });
    const duracion = screen.getByLabelText('Duración');
    expect(
      within(duracion)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Duración', 'Menos de 2 h', '2 a 4 h', 'Más de 4 h']);

    fireEvent.change(duracion, { target: { value: 'menos-2h' } });
    expect(mostrados()).toEqual(['sst']);
    expect(screen.getByRole('status').textContent).toBe('1 curso encontrado');

    fireEvent.change(duracion, { target: { value: '2-4h' } });
    expect(mostrados()).toEqual(['alt', 'inc']);

    fireEvent.change(duracion, { target: { value: 'mas-4h' } });
    expect(mostrados()).toEqual(['esp']);

    fireEvent.change(duracion, { target: { value: '' } });
    expect(screen.getByRole('status').textContent).toBe('4 cursos encontrados');
  });

  it('CP-CUR-11: ordena por Relevancia, Nombre A-Z y Obligatorios primero', async () => {
    render(<PantallaCatalogo />);
    await waitFor(() => {
      expect(mostrados()).toHaveLength(4);
    });
    const orden = screen.getByLabelText('Ordenar por');
    expect(
      within(orden)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Relevancia', 'Nombre A-Z', 'Obligatorios primero']);

    fireEvent.change(orden, { target: { value: 'nombre' } });
    expect(mostrados()).toEqual(['esp', 'inc', 'sst', 'alt']);

    fireEvent.change(orden, { target: { value: 'obligatorios' } });
    expect(mostrados()).toEqual(['sst', 'inc', 'alt', 'esp']);

    fireEvent.change(orden, { target: { value: 'relevancia' } });
    expect(mostrados()).toEqual(['alt', 'sst', 'esp', 'inc']);
  });

  it('combina el filtro de duración con el orden', async () => {
    render(<PantallaCatalogo />);
    await waitFor(() => {
      expect(mostrados()).toHaveLength(4);
    });
    fireEvent.change(screen.getByLabelText('Duración'), { target: { value: '2-4h' } });
    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'obligatorios' } });
    expect(mostrados()).toEqual(['inc', 'alt']);
  });
});

describe('Catálogo · «Recomendados para tu puesto» (T-85 #440, RN-RUT-05, CP-CUR-21)', () => {
  beforeEach(() => {
    url.busqueda = '';
    RECOMENDADOS.splice(0, RECOMENDADOS.length, 'inc', 'alt');
  });
  const recomendados = () =>
    within(screen.getByRole('list', { name: 'Recomendados para tu puesto' }))
      .getAllByRole('article')
      .map((a) => a.getAttribute('data-curso'));

  it('CP-CUR-21: muestra los recomendados en el orden de sus rutas y el catálogo completo debajo', async () => {
    render(<PantallaCatalogo />);
    await waitFor(() => {
      expect(recomendados()).toEqual(['inc', 'alt']);
    });
    expect(mostrados()).toEqual(['alt', 'sst', 'esp', 'inc']);
  });

  it('CP-CUR-21: con un filtro o una búsqueda no se muestran, y vuelven al quitarlos', async () => {
    render(<PantallaCatalogo />);
    const titulo = () => screen.queryByRole('heading', { name: 'Recomendados para tu puesto' });
    await waitFor(() => {
      expect(titulo()).not.toBeNull();
    });
    const duracion = screen.getByLabelText('Duración');
    fireEvent.change(duracion, { target: { value: 'mas-4h' } });
    expect(titulo()).toBeNull();
    fireEvent.change(duracion, { target: { value: '' } });
    expect(titulo()).not.toBeNull();
    fireEvent.change(screen.getByLabelText('Buscar cursos'), { target: { value: 'altura' } });
    await waitFor(() => {
      expect(titulo()).toBeNull();
    });
  });

  it('CP-CUR-21: sin rutas para el puesto no aparece la sección', async () => {
    RECOMENDADOS.length = 0;
    render(<PantallaCatalogo />);
    await waitFor(() => {
      expect(mostrados()).toHaveLength(4);
    });
    expect(screen.queryByRole('heading', { name: 'Recomendados para tu puesto' })).toBeNull();
  });
});

describe('Catálogo · búsqueda de la cabecera (T-85 #440, CP-CUR-22)', () => {
  it('CP-CUR-22: abre con `q` de la URL, y otra búsqueda reemplaza la anterior y quita los filtros', async () => {
    url.busqueda = 'q=altura';
    vi.mocked(catalogo).mockClear();
    const { rerender } = render(<PantallaCatalogo />);
    await waitFor(() => {
      expect(mostrados()).toHaveLength(4);
    });
    expect(vi.mocked(catalogo).mock.calls).toEqual([[{ q: 'altura', categoria_id: undefined }]]);
    const campo = screen.getByLabelText<HTMLInputElement>('Buscar cursos');
    expect(campo.value).toBe('altura');

    fireEvent.click(screen.getByRole('button', { name: 'Seguridad' }));
    await waitFor(() => {
      expect(catalogo).toHaveBeenLastCalledWith({ q: 'altura', categoria_id: 'c1' });
    });
    url.busqueda = 'q=epp';
    rerender(<PantallaCatalogo />);
    await waitFor(() => {
      expect(catalogo).toHaveBeenLastCalledWith({ q: 'epp', categoria_id: undefined });
    });
    expect(campo.value).toBe('epp');
  });

  it('CP-CUR-22: al escribir en el catálogo la URL deja de llevar la búsqueda de la cabecera', async () => {
    window.history.replaceState(null, '', '/catalogo?q=altura');
    url.busqueda = 'q=altura';
    render(<PantallaCatalogo />);
    await waitFor(() => {
      expect(mostrados()).toHaveLength(4);
    });
    fireEvent.change(screen.getByLabelText('Buscar cursos'), { target: { value: 'altur' } });
    expect(window.location.pathname + window.location.search).toBe('/catalogo');
  });
});
