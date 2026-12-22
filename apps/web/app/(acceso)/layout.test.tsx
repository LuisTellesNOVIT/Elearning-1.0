import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import LayoutAcceso from './layout';

// T-108 (#513): panel de la marca con la opción A aprobada por NOVIT el 22/12/2026.

function panel(): HTMLElement {
  return screen.getByRole('region', { name: 'Escuela de Prevención FeSeguros' });
}

describe('HU-T01 · T-108: panel de la marca de las pantallas de acceso', () => {
  it('T-108: logo blanco de 44 px primero, lema y párrafo, sin antetítulo', () => {
    render(<LayoutAcceso>contenido</LayoutAcceso>);
    const seccion = panel();
    const logo = within(seccion).getByRole('img', { name: 'FeSeguros' });
    expect(logo.getAttribute('height')).toBe('44');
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

  it('T-108: las tarjetas de la plataforma son decorativas (aria-hidden)', () => {
    render(<LayoutAcceso>contenido</LayoutAcceso>);
    const vista = panel().querySelector('.acceso__vista');
    expect(vista?.getAttribute('aria-hidden')).toBe('true');
    expect(vista?.textContent).toContain('Tu avance: 80%');
    expect(vista?.textContent).toContain('Se verifica con QR');
  });

  it('T-108: NOVIT figura como operador en el panel, con su logo en carga diferida (bug #400)', () => {
    render(<LayoutAcceso>contenido</LayoutAcceso>);
    const logo = within(panel()).getByRole('img', { name: 'NOVIT Learning' });
    expect(logo.getAttribute('loading')).toBe('lazy');
    expect(logo.parentElement?.textContent).toContain('Plataforma operada por');
  });

  it('T-102: en el celular el operador va al final del formulario, después de la ayuda', () => {
    render(<LayoutAcceso>contenido</LayoutAcceso>);
    const principal = screen.getByRole('main');
    const ayuda = within(principal).getByRole('link', { name: '949 153 262' });
    const pie = within(principal).getByText(/Plataforma operada por/);
    expect(ayuda.compareDocumentPosition(pie) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
