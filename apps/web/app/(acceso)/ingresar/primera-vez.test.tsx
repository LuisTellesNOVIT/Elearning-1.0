import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FormularioIngreso } from './formulario-ingreso';

// T-99 (#487): «¿Primera vez?» bajo el formulario de /ingresar (HU-T01 #59, HU-T14; P-186 #477,
// aprobado por NOVIT el 21/12/2026). Es un bloque informativo sin enlace ni botón, como en la
// muestra aprobada (docs/diseno/muestra-renovacion.html, sección 3).

vi.mock('next/navigation', () => ({
  usePathname: () => '/ingresar',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const TEXTO = 'Escanea el QR de tu empresa o abre su enlace para activar tu cuenta con tu DNI.';

function bloque(): HTMLElement {
  return screen.getByRole('region', { name: '¿Primera vez?' });
}

describe('HU-T01 · P-186: «¿Primera vez?» en Ingresar', () => {
  it('P-186: se muestra bajo el formulario con el separador y el texto aprobado', () => {
    const { container } = render(<FormularioIngreso />);
    const seccion = bloque();
    expect(within(seccion).getByRole('heading', { name: '¿Primera vez?' })).toBeTruthy();
    expect(within(seccion).getByText(TEXTO)).toBeTruthy();

    // Va después del formulario de ingreso.
    const formulario = container.querySelector('form');
    expect(formulario).not.toBeNull();
    expect(
      (formulario?.compareDocumentPosition(seccion) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(formulario?.contains(seccion)).toBe(false);
  });

  it('P-186: no tiene enlace ni botón; no lleva a ninguna pantalla', () => {
    render(<FormularioIngreso />);
    const seccion = bloque();
    expect(within(seccion).queryAllByRole('link')).toHaveLength(0);
    expect(within(seccion).queryAllByRole('button')).toHaveLength(0);
    expect(seccion.querySelector('a, button, [tabindex]')).toBeNull();
  });

  it('P-186: el ícono de QR es decorativo y el texto queda legible', () => {
    render(<FormularioIngreso />);
    const seccion = bloque();
    const iconos = seccion.querySelectorAll('svg');
    expect(iconos).toHaveLength(1);
    expect(iconos[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(iconos[0]?.getAttribute('focusable')).toBe('false');
    expect(seccion.textContent).toBe(`¿Primera vez?${TEXTO}`);
  });
});
