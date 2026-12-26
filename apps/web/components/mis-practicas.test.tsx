import { AVISO_PRACTICA } from '@novit/reglas';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MiPractica } from '../lib/practicas';
import { MisPracticas } from './mis-practicas';

// T-170 (#621): lo que ve el trabajador en Inicio y en Mi perfil (RN-PRA-09 y RN-PRA-10).

const PENDIENTE: MiPractica = {
  curso: { id: 'c1', codigo: 'LOTO', titulo: 'Bloqueo y etiquetado' },
  estado: 'pendiente',
  hasta: '2027-01-24',
  fuera_de_plazo: false,
  vigente_hasta: null,
  registra: 'supervisor',
  pasos: ['Se prepara', 'Libera'].map((titulo) => ({ titulo, reforzar: false })),
  nota: null,
  registrado_en: null,
  registrado_por: null,
  leccion_id: 'l1',
};
const REGISTRADA = { registrado_en: '2026-12-26T15:00:00Z', registrado_por: 'Pedro Salazar' };

describe('Tu práctica en el puesto (T-170 #621)', () => {
  it('pendiente: a quién y hasta cuándo, con los pasos, la lección y el aviso fijo', () => {
    render(<MisPracticas practicas={[PENDIENTE]} />);
    expect(
      screen.getByText('Muéstrale a tu supervisor cómo lo haces. Tienes hasta el 24/01.'),
    ).toBeTruthy();
    expect(screen.getByText('Los 2 pasos')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toContain('l1');
    expect(screen.getByText(AVISO_PRACTICA)).toBeTruthy();
  });

  it('por reforzar: qué falta, la nota y la próxima fecha; sin lección abre el curso', () => {
    render(
      <MisPracticas
        practicas={[
          {
            ...PENDIENTE,
            ...REGISTRADA,
            estado: 'por_reforzar',
            hasta: '2027-01-02',
            pasos: [
              { titulo: 'Se prepara', reforzar: false },
              { titulo: 'Libera', reforzar: true },
            ],
            nota: 'Descarga la presión.',
            leccion_id: null,
          },
        ]}
      />,
    );
    expect(screen.getByText('Libera', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByText('Pedro Salazar te dice: «Descarga la presión.»')).toBeTruthy();
    expect(screen.getByText('Tu próxima práctica es el 02/01.')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/cursos/c1');
  });

  it('demostrada: ante quién y hasta cuándo vale; sin prácticas no aparece nada', () => {
    const { rerender, container } = render(
      <MisPracticas
        practicas={[
          { ...PENDIENTE, ...REGISTRADA, estado: 'demostrada', vigente_hasta: '2027-12-26' },
        ]}
      />,
    );
    expect(
      screen.getByText(
        'Demostraste los 2 pasos ante Pedro Salazar, el 26/12. Vale hasta el 26/12/2027.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    rerender(<MisPracticas practicas={[]} />);
    expect(container.textContent).toBe('');
  });
});
