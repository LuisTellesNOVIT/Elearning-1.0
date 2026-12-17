import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type * as ModuloCursos from '../../../lib/cursos';
import type { CursoCatalogo } from '../../../lib/cursos';
import { PantallaCatalogo } from './pantalla-catalogo';

// T-76 (#421), CP-CUR-11: el catálogo filtra por duración y ordena (Relevancia, Nombre A-Z,
// Obligatorios primero) en la pantalla, con lo que ya entrega GET /cursos.

vi.mock('../../../components/portal-con-sesion', () => import('../../../pruebas/api-falsa'));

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

vi.mock('../../../lib/cursos', async (original) => ({
  ...(await original<typeof ModuloCursos>()),
  catalogo: vi.fn(() =>
    Promise.resolve({
      ok: true,
      datos: { datos: DATOS, total: DATOS.length, categorias: [categoria] },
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
    ).toEqual(['Todas', 'Menos de 2 h', '2 a 4 h', 'Más de 4 h']);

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
