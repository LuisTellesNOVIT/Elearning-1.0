import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { violacionesAccesibilidad } from '../pruebas/axe.js';
import { Pestanas } from './pestanas.js';

const pestanas = [
  { id: 'todos', etiqueta: 'Todos', contenido: <p>Todos los cursos</p> },
  { id: 'progreso', etiqueta: 'En progreso', contenido: <p>Cursos en progreso</p> },
  { id: 'completados', etiqueta: 'Completados', contenido: <p>Cursos completados</p> },
];

describe('Pestanas (patrón WAI-ARIA)', () => {
  it('expone tablist, tab y tabpanel con sus relaciones', async () => {
    const { container } = render(<Pestanas etiqueta="Estado de los cursos" pestanas={pestanas} />);
    expect(screen.getByRole('tablist', { name: 'Estado de los cursos' })).toBeTruthy();
    const primera = screen.getByRole('tab', { name: 'Todos' });
    expect(primera.getAttribute('aria-selected')).toBe('true');
    const panel = screen.getByRole('tabpanel', { name: 'Todos' });
    expect(panel.textContent).toBe('Todos los cursos');
    expect(primera.getAttribute('aria-controls')).toBe(panel.id);
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('solo la pestaña activa entra en el orden de tabulación', async () => {
    const usuario = userEvent.setup();
    render(<Pestanas etiqueta="Estado de los cursos" pestanas={pestanas} />);
    await usuario.tab();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Todos' }));
    await usuario.tab();
    expect(document.activeElement).toBe(screen.getByRole('tabpanel'));
  });

  it('las flechas, Inicio y Fin mueven la selección y el foco', async () => {
    const usuario = userEvent.setup();
    const alCambiar = vi.fn();
    render(<Pestanas etiqueta="Estado de los cursos" pestanas={pestanas} onCambio={alCambiar} />);
    await usuario.tab();

    await usuario.keyboard('{ArrowRight}');
    const progreso = screen.getByRole('tab', { name: 'En progreso' });
    expect(document.activeElement).toBe(progreso);
    expect(progreso.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toBe('Cursos en progreso');

    await usuario.keyboard('{End}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Completados' }));
    await usuario.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Todos' }));
    await usuario.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Completados' }));
    await usuario.keyboard('{Home}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Todos' }));

    expect(alCambiar.mock.calls.map(([id]) => id as string)).toEqual([
      'progreso',
      'completados',
      'todos',
      'completados',
      'todos',
    ]);
  });

  it('respeta la pestaña inicial y cambia con el clic', async () => {
    const usuario = userEvent.setup();
    render(
      <Pestanas
        etiqueta="Estado de los cursos"
        pestanas={pestanas}
        seleccionInicial="completados"
      />,
    );
    expect(screen.getByRole('tabpanel').textContent).toBe('Cursos completados');
    await usuario.click(screen.getByRole('tab', { name: 'En progreso' }));
    expect(screen.getByRole('tabpanel').textContent).toBe('Cursos en progreso');
  });
});
