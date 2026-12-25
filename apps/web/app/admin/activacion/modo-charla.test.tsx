import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../pruebas/api-falsa';
import { violacionesAccesibilidad } from '../../../../../packages/ui/src/pruebas/axe';
import type { Charla, Resumen } from './api';
import { GUIAS_CHARLA, type GuiaCharla } from './guias-charla';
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

describe('Guías de 5 minutos en Modo charla (T-147 #580, RN-ACT-12)', () => {
  const guia = GUIAS_CHARLA[0] as GuiaCharla;

  const formulario = async () => {
    apiConError(403, { '/charlas': [] });
    pintar();
    const nueva = await screen.findByRole('form', { name: 'Nueva charla' });
    const campo = (nombre: string) =>
      within(nueva).getByLabelText<HTMLInputElement | HTMLSelectElement>(nombre);
    const escribir = (nombre: string, value: string) =>
      fireEvent.change(campo(nombre), { target: { value } });
    return { campo, escribir };
  };

  it('al elegir una guía llena tema y duración, que se pueden editar, y la muestra', async () => {
    const { campo, escribir } = await formulario();
    expect(campo('Guía de 5 minutos').value).toBe('');
    expect(screen.queryByRole('article')).toBeNull();

    escribir('Guía de 5 minutos', guia.codigo);
    expect(campo('Tema').value).toBe(guia.titulo);
    expect(campo('Duración (minutos)').value).toBe('5');
    const vista = within(screen.getByRole('article', { name: guia.titulo }));
    for (const titulo of [
      'Idea central',
      'Qué mostrar',
      'Guion',
      'Preguntas para el grupo',
      'Detén el trabajo si…',
      'Nuestro compromiso',
    ]) {
      expect(vista.getByRole('heading', { name: titulo })).toBeTruthy();
    }
    expect(vista.getByText(guia.idea)).toBeTruthy();
    expect(vista.getByText(guia.parar)).toBeTruthy();
    expect(vista.getByText(guia.preguntas[0]?.respuesta ?? '')).toBeTruthy();

    escribir('Tema', 'Bloqueo del tablero 3');
    escribir('Duración (minutos)', '10');
    expect(campo('Tema').value).toBe('Bloqueo del tablero 3');
    expect(campo('Duración (minutos)').value).toBe('10');
    expect(screen.getByRole('article', { name: guia.titulo })).toBeTruthy();
  });

  it('«Sin guía» la oculta y conserva lo escrito a mano, antes o después de elegirla', async () => {
    const { campo, escribir } = await formulario();
    escribir('Tema', 'Orden en el almacén');
    escribir('Guía de 5 minutos', guia.codigo);
    escribir('Duración (minutos)', '15');
    escribir('Guía de 5 minutos', '');
    expect(screen.queryByRole('article')).toBeNull();
    expect(campo('Tema').value).toBe('Orden en el almacén');
    expect(campo('Duración (minutos)').value).toBe('15');
  });

  it('con la charla abierta, «Ver guía» empieza cerrado; sin guía para el tema no aparece', async () => {
    apiConError(403, { '/charlas': [charla({ tema: guia.titulo })] });
    const { unmount } = pintar();
    const enCurso = await screen.findByRole('region', { name: 'Charla en curso' });
    const desplegable = within(enCurso).getByText('Ver guía').closest('details');
    expect(desplegable?.open).toBe(false);
    expect(desplegable?.textContent).toContain(guia.idea);
    unmount();

    apiConError(403, { '/charlas': [charla({})] });
    pintar();
    await screen.findByRole('region', { name: 'Charla en curso' });
    expect(screen.queryByText('Ver guía')).toBeNull();
  });

  it('«Imprimir guía» prepara una hoja con la firma, sin enviar el formulario, y la retira al terminar', async () => {
    const imprimir = vi.fn();
    vi.stubGlobal('print', imprimir);
    const { escribir } = await formulario();
    escribir('Guía de 5 minutos', guia.codigo);
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir guía' }));
    expect(imprimir).toHaveBeenCalledTimes(1);
    const hoja = document.querySelector('body > [data-hoja-guia]');
    expect(hoja?.textContent).toContain(guia.compromiso);
    expect(hoja?.textContent).toContain('Dictada por (nombre y firma)');
    fireEvent(window, new Event('afterprint'));
    expect(document.querySelector('[data-hoja-guia]')).toBeNull();
    expect(screen.getByRole('form', { name: 'Nueva charla' })).toBeTruthy();
  });

  it('la guía no tiene fallas de accesibilidad', async () => {
    const { escribir } = await formulario();
    escribir('Guía de 5 minutos', guia.codigo);
    expect(await violacionesAccesibilidad(document.body)).toEqual([]);
  });

  it('los códigos y los títulos no se repiten', () => {
    expect(new Set(GUIAS_CHARLA.map((g) => g.codigo)).size).toBe(GUIAS_CHARLA.length);
    expect(new Set(GUIAS_CHARLA.map((g) => g.titulo)).size).toBe(GUIAS_CHARLA.length);
  });

  it.each(GUIAS_CHARLA)('$codigo: completa, con 5 pasos y un tema que la API acepta', (g) => {
    expect(g.titulo.length).toBeLessThanOrEqual(200);
    expect(g.titulo).toBe(g.titulo.trim());
    expect(g.guion).toHaveLength(5);
    expect(new Set(g.guion.map((p) => p.minuto)).size).toBe(5);
    expect(g.mostrar.length).toBeGreaterThan(0);
    expect(g.preguntas.length).toBeGreaterThan(0);
    expect(JSON.stringify(g)).not.toMatch(/obrer[oa]/i);
  });
});
