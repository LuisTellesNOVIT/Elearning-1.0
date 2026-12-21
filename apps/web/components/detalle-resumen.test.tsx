import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { CertificadoPropio } from '../lib/certificados';
import type { MiMatricula } from '../lib/cursos';
import type { Logros } from '../lib/logros';
import { DetalleResumen, type DatosResumen } from './detalle-resumen';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

const matricula = (
  id: string,
  titulo: string,
  codigo: MiMatricula['estado_visible']['codigo'],
  etiqueta: string,
  avance: number,
  fecha_limite: string | null,
) =>
  ({
    id,
    estado_visible: { codigo, etiqueta },
    avance_pct: avance,
    fecha_limite,
    curso: { id: `curso-${id}`, titulo },
  }) as unknown as MiMatricula;

const DATOS: DatosResumen = {
  logros: {
    puntos: 2100,
    nivel: { numero: 4, nombre: 'Maestro', desde: 2000 },
    siguiente_nivel: null,
    faltan: null,
    movimientos: [],
  } as unknown as Logros,
  matriculas: [
    matricula('1', 'Trabajos en altura', 'en_curso', 'En curso', 43, '2027-01-31'),
    matricula('2', 'Uso correcto de EPP', 'aprobado', 'Aprobado', 100, null),
    matricula('3', 'Incendios', 'en_curso', 'En curso', 10, null),
  ],
  totalCursos: 3,
  ahora: Date.parse('2026-12-20T15:00:00Z'),
  certificados: [
    {
      id: 'c1',
      codigo: 'FS-EPP-2026-A',
      estado: { codigo: 'por_vencer', etiqueta: 'Por vencer' },
      curso: { id: 'k', codigo: 'EPP', titulo: 'Uso correcto de EPP' },
      vence_en: '2027-01-10',
    } as unknown as CertificadoPropio,
  ],
};

describe('T-89 · detalle del resumen de Mi perfil (#465)', () => {
  it('Cursos: cuántos hay por estado y cada curso con su estado, fecha límite y avance', () => {
    render(<DetalleResumen cifra="cursos" datos={DATOS} onCerrar={() => undefined} />);
    const ventana = screen.getByRole('dialog', { name: 'Tus cursos' });
    expect(ventana.textContent).toContain('3 cursos');
    const estados = within(ventana).getByRole('list', { name: 'Cursos por estado' });
    expect(
      within(estados)
        .getAllByRole('listitem')
        .map((l) => l.textContent),
    ).toEqual(['En curso: 2', 'Aprobado: 1']);
    const detalle = within(ventana).getByRole('list', { name: 'Detalle de tus cursos' });
    const [altura] = within(detalle).getAllByRole('listitem');
    expect(altura?.textContent).toContain('En curso · fecha límite 31/01/2027');
    expect(altura?.textContent).toContain('43 %');
    expect(
      within(detalle).getByRole('link', { name: 'Trabajos en altura' }).getAttribute('href'),
    ).toBe('/cursos/curso-1');
    expect(
      within(ventana).getByRole('link', { name: 'Ir a Mis cursos' }).getAttribute('href'),
    ).toBe('/mis-cursos');
  });

  it('Certificados: código, vencimiento y días que quedan', () => {
    render(<DetalleResumen cifra="certificados" datos={DATOS} onCerrar={() => undefined} />);
    const ventana = screen.getByRole('dialog', { name: 'Tus certificados vigentes' });
    expect(ventana.textContent).toContain('FS-EPP-2026-A · vence el 10/01/2027 · Quedan 21 días');
    expect(
      within(ventana).getByRole('link', { name: 'Ir a Mis certificados' }).getAttribute('href'),
    ).toBe('/certificados');
  });

  it('Puntos: en el nivel más alto lo dice; sin movimientos invita a empezar', () => {
    render(<DetalleResumen cifra="puntos" datos={DATOS} onCerrar={() => undefined} />);
    const ventana = screen.getByRole('dialog', { name: 'Tus puntos' });
    expect(ventana.textContent).toContain('2,100 puntos');
    expect(ventana.textContent).toContain('Llegaste al nivel más alto.');
    expect(ventana.textContent).toContain('Aún no sumas puntos.');
  });

  it('«Cerrar» cierra la ventana y avisa con onCerrar', () => {
    const onCerrar = vi.fn();
    render(<DetalleResumen cifra="puntos" datos={DATOS} onCerrar={onCerrar} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });
});
