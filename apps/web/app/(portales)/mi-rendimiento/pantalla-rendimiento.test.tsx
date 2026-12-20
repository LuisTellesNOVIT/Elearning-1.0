// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Rendimiento } from '../../../lib/logros';
import { DetalleIndicador, detalleDe, duracion, type Indicador } from './detalle-indicador';

const DATOS: Rendimiento = {
  anio: 2026,
  avance_general: 75,
  promedio_notas: 15.7,
  evaluaciones_del_anio: 3,
  horas_anio: 1.3,
  certificados: { vigentes: 1, por_vencer: 1 },
  evolucion: [],
  nota_minima: 14,
  notas_por_curso: [],
  horas_por_mes: [],
  sustento: {
    avance: [
      { curso: 'Trabajos en altura', completadas: 2, lecciones: 4 },
      { curso: 'Uso correcto de EPP', completadas: 4, lecciones: 4 },
    ],
    notas: [
      { curso: 'Uso correcto de EPP', nota: 14, nota_minima: 14, fecha: '2026-10-09T15:00:00Z' },
      { curso: 'Incendios', nota: 17, nota_minima: 14, fecha: '2026-02-19T15:00:00Z' },
      { curso: 'SST', nota: 16, nota_minima: 14, fecha: '2026-02-01T15:00:00Z' },
    ],
    horas: [{ curso: 'Uso correcto de EPP', lecciones: 4, minutos: 80 }],
    certificados: [
      { curso: 'SST', codigo: 'FS-SST-2026-A', estado: 'por_vencer', vence_en: '2027-01-10' },
      { curso: 'EPP', codigo: 'FS-EPP-2026-B', estado: 'vigente', vence_en: '2027-10-09' },
    ],
  },
};

beforeAll(() => {
  // jsdom no implementa la ventana nativa.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});
afterEach(cleanup);

describe('Mi rendimiento · detalle de cada indicador (P-134)', () => {
  it('la cuenta de cada indicador usa su sustento', () => {
    const cuenta = (i: Indicador) => detalleDe(i, DATOS).cuenta;
    expect(cuenta('avance')).toBe('6 de 8 lecciones = 75 %');
    expect(cuenta('promedio')).toBe('47.0 puntos ÷ 3 evaluaciones = 15.7');
    expect(cuenta('horas')).toBe('4 lecciones = 1 h 20 min (1.3 h)');
    expect(cuenta('certificados')).toBe('1 vigente y 1 por vencer');
  });

  it('la duración se lee en horas y minutos', () => {
    expect([45, 120, 80].map(duracion)).toEqual(['45 min', '2 h', '1 h 20 min']);
  });

  it('muestra el sustento y se cierra', () => {
    const onCerrar = vi.fn();
    render(<DetalleIndicador indicador="promedio" datos={DATOS} onCerrar={onCerrar} />);
    const ventana = screen.getByRole('dialog', { name: 'Promedio de notas' });
    const filas = within(ventana).getAllByRole('listitem');
    expect(filas).toHaveLength(3);
    expect(filas[0]?.textContent).toContain('Uso correcto de EPP');
    expect(filas[0]?.textContent).toContain('09/10/2026');
    fireEvent.click(within(ventana).getByRole('button', { name: 'Cerrar' }));
    expect(onCerrar).toHaveBeenCalledOnce();
  });

  it('sin datos lo dice y no inventa una cuenta', () => {
    const vacio: Rendimiento = {
      ...DATOS,
      promedio_notas: null,
      sustento: { avance: [], notas: [], horas: [], certificados: [] },
    };
    render(<DetalleIndicador indicador="promedio" datos={vacio} onCerrar={vi.fn()} />);
    expect(screen.getByText('Aún no tienes notas finales en 2026.')).toBeTruthy();
    expect(detalleDe('promedio', vacio).cuenta).toBeNull();
  });
});
