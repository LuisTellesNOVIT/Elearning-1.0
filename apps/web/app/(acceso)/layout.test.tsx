import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import LayoutAcceso from './layout';

// T-102 (#494): panel de la marca y pie de las pantallas de acceso iguales a la muestra aprobada
// (docs/diseno/muestra-renovacion.html, sección 3).

function panel(): HTMLElement {
  return screen.getByRole('region', { name: 'Escuela de Prevención FeSeguros' });
}

describe('HU-T01 · T-102: panel de la marca de las pantallas de acceso', () => {
  it('T-102: logo blanco de 36 px primero, lema y párrafo de la muestra, sin antetítulo', () => {
    render(<LayoutAcceso>contenido</LayoutAcceso>);
    const seccion = panel();
    const logo = within(seccion).getByRole('img', { name: 'FeSeguros' });
    expect(logo.getAttribute('height')).toBe('36');
    expect(seccion.firstElementChild).toBe(logo);
    expect(
      within(seccion).getByText('Capacitación que te protege a ti y a tu familia'),
    ).toBeTruthy();
    expect(
      within(seccion).getByText(
        'Escuela de Prevención: tus cursos de seguridad y salud en el trabajo, desde tu celular.',
      ),
    ).toBeTruthy();
    expect(seccion.textContent).not.toContain('PORTAL DE CAPACITACIÓN');
  });

  it('T-102: la ilustración es decorativa (aria-hidden)', () => {
    render(<LayoutAcceso>contenido</LayoutAcceso>);
    const ilustracion = panel().querySelector('svg.acceso__ilustracion');
    expect(ilustracion?.getAttribute('aria-hidden')).toBe('true');
    expect(ilustracion?.getAttribute('focusable')).toBe('false');
  });

  it('T-102: tres ventajas con ícono decorativo', () => {
    render(<LayoutAcceso>contenido</LayoutAcceso>);
    const items = within(panel()).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([
      'Desde tu celular',
      'Certificado con QR',
      'Datos protegidos',
    ]);
    for (const item of items) {
      expect(item.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('T-102: el pie del operador va al final del formulario, después de la ayuda por WhatsApp', () => {
    render(<LayoutAcceso>contenido</LayoutAcceso>);
    expect(within(panel()).queryByText(/Plataforma operada por/)).toBeNull();
    const principal = screen.getByRole('main');
    const ayuda = within(principal).getByRole('link', { name: '949 153 262' });
    const pie = within(principal).getByText(/Plataforma operada por/);
    expect(ayuda.compareDocumentPosition(pie) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(principal.querySelector('.acceso__formulario')?.lastElementChild?.textContent).toBe(
      pie.textContent,
    );
  });
});
