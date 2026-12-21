import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../pruebas/api-falsa';
import type { Charla, Resumen } from './api';
import { PestanaCharla } from './pantalla-activacion';

afterEach(() => {
  vi.unstubAllGlobals();
});

const resumen = {
  curso_base: 'Seguridad y Salud en el Trabajo (SST)',
  curso_base_id: 'curso-1',
  solo_sedes: false,
} as Resumen;

const charla = (parcial: Partial<Charla>): Charla => ({
  id: 'charla-1',
  curso_id: 'curso-1',
  curso: 'Seguridad y Salud en el Trabajo (SST)',
  sede_id: null,
  sede: 'Planta Lima',
  fecha: '2026-12-20T15:00:00.000Z',
  duracion_min: 45,
  horas: '0.75 h',
  tipo: 'induccion',
  tema: 'Inducción en obra',
  capacitador: 'María Fuentes',
  responsable: 'María Fuentes',
  estado: 'abierta',
  lista_firmada: false,
  asistentes: [],
  ...parcial,
});

const pintar = () =>
  render(<PestanaCharla resumen={resumen} avisar={() => undefined} alCambiar={() => undefined} />);

describe('Modo charla renovado (T-95 #473, RN-ACT-12)', () => {
  it('«Nueva charla» en una columna con «Empezar charla» primario a todo el ancho', async () => {
    apiConError(403, { '/charlas': [] });
    pintar();
    const formulario = await screen.findByRole('form', { name: 'Nueva charla' });
    const empezar = within(formulario).getByRole('button', { name: 'Empezar charla' });
    expect(empezar.className).toContain('fs-boton--primario');
    expect(empezar.className).toContain('fs-boton--bloque');
    expect(empezar.className).toContain('fs-boton--grande');
    expect(within(formulario).getByLabelText('Capacitador')).toBeTruthy();
  });

  it('«Charla en curso»: cabecera fija con curso, contador y cierre; documento grande y numérico', async () => {
    apiConError(403, {
      '/charlas': [
        charla({
          asistentes: [
            {
              usuario_id: 'u1',
              nombre: 'Torres, Ana',
              tipo_documento: 'dni',
              nro_documento: '42441057',
              cargo: null,
            },
            {
              usuario_id: 'u2',
              nombre: 'Gómez, Luis',
              tipo_documento: 'ce',
              nro_documento: '001234567',
              cargo: null,
            },
          ],
        }),
      ],
    });
    pintar();
    const enCurso = await screen.findByRole('region', { name: 'Charla en curso' });
    expect(within(enCurso).getByText('2')).toBeTruthy();
    expect(within(enCurso).getByText('asistentes')).toBeTruthy();
    const cerrar = within(enCurso).getByRole('button', {
      name: 'Cerrar charla y guardar asistencia',
    });
    expect(cerrar.className).toContain('fs-boton--primario');
    const documento = within(enCurso).getByLabelText('Número de documento del asistente');
    expect(documento.getAttribute('inputmode')).toBe('numeric');
    expect(within(enCurso).getByText('DNI 42441057')).toBeTruthy();
    expect(within(enCurso).getByText('CE 001234567')).toBeTruthy();
    expect(
      within(enCurso).getByRole('button', { name: 'Quitar a Torres, Ana' }).className,
    ).toContain('fs-boton--texto');
    expect(within(enCurso).getByRole('button', { name: 'Anular charla' }).className).toContain(
      'fs-boton--peligro',
    );
  });

  it('sin asistentes: «Aún no hay asistentes.» y el cierre deshabilitado', async () => {
    apiConError(403, { '/charlas': [charla({})] });
    pintar();
    const enCurso = await screen.findByRole('region', { name: 'Charla en curso' });
    expect(within(enCurso).getByText('Aún no hay asistentes.')).toBeTruthy();
    expect(
      within(enCurso)
        .getByRole<HTMLButtonElement>('button', { name: 'Cerrar charla y guardar asistencia' })
        .hasAttribute('disabled'),
    ).toBe(true);
  });

  it('«Charlas anteriores» en tarjetas: «Sin lista firmada» como aviso y «Anulada» sin acciones', async () => {
    apiConError(403, {
      '/charlas': [
        charla({ id: 'c-cerrada', estado: 'cerrada', tema: 'Charla cerrada' }),
        charla({ id: 'c-anulada', estado: 'anulada', tema: 'Charla anulada' }),
      ],
    });
    pintar();
    const anteriores = await screen.findByRole('region', { name: 'Charlas anteriores' });
    const cerrada = anteriores.querySelector('[data-charla="c-cerrada"]') as HTMLElement;
    const anulada = anteriores.querySelector('[data-charla="c-anulada"]') as HTMLElement;
    expect(within(cerrada).getByText('Sin lista firmada').className).toContain(
      'fs-etiqueta--advertencia',
    );
    expect(within(cerrada).getByLabelText('Adjuntar lista firmada')).toBeTruthy();
    expect(
      within(cerrada).getByRole('button', { name: 'Imprimir lista de asistencia' }),
    ).toBeTruthy();
    expect(within(anulada).getByText('Anulada')).toBeTruthy();
    expect(within(anulada).queryByRole('button')).toBeNull();
  });
});
