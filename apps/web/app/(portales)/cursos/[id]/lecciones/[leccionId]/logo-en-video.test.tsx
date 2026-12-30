import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ponerMarca } from '../../../../../../lib/marca';
import { LogoEnVideo } from './logo-en-video';

const COMPARTIDO = 'https://portal.test/videos-muestra/loto-1.mp4';

afterEach(() => {
  cleanup();
  ponerMarca(null, true);
});

describe('T-179 (#635): logo sobre los videos compartidos', () => {
  it('T-179: Grandia tapa el logo de FeSeguros con el suyo', () => {
    ponerMarca('grandia');
    const { container } = render(<LogoEnVideo url={COMPARTIDO} />);
    expect(container.querySelector('img')?.getAttribute('src')).toContain('grandia-logo-blanco');
  });

  it.each([null, 'feseguros', 'sanna'])('T-179: con la marca %s el video no cambia', (marca) => {
    if (marca !== null) ponerMarca(marca);
    render(<LogoEnVideo url={COMPARTIDO} />);
    expect(screen.queryByTestId('logo-en-video')).toBeNull();
  });

  it('T-179: un video propio de la empresa no lleva nada encima', () => {
    ponerMarca('grandia');
    render(<LogoEnVideo url="https://portal.test/archivos/propio.mp4" />);
    expect(screen.queryByTestId('logo-en-video')).toBeNull();
  });
});
