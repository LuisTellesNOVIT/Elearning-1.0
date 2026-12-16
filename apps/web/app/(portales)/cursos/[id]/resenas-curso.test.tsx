import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SeccionResenas } from './resenas-curso';

describe('Reseñas del curso · error en la primera carga (#343)', () => {
  it('sin lista y con error muestra el mensaje, sin «Cargando reseñas…»', () => {
    render(
      <SeccionResenas
        lista={null}
        error="No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo."
        cargandoMas={false}
        onVerMas={() => undefined}
      />,
    );
    expect(
      screen.getByText('No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.'),
    ).toBeTruthy();
    expect(screen.queryByText('Cargando reseñas…')).toBeNull();
  });

  it('sin lista ni error sigue mostrando «Cargando reseñas…»', () => {
    render(<SeccionResenas lista={null} cargandoMas={false} onVerMas={() => undefined} />);
    expect(screen.getByRole('status').textContent).toBe('Cargando reseñas…');
  });
});
