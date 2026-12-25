import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consejoDeRacha,
  type DatosInicio,
  esInicioVigente,
  rutaDeInicio,
  semanasDeRacha,
} from '../../../lib/inicio';
import type { MiRuta } from '../../../lib/rutas';
import type * as Sesion from '../../../lib/sesion';
import { ComoEstoy, MiRutaInicio } from './resumen-inicio';

// T-159 (#598): fase 1 del nuevo Inicio, «Cómo estoy», «Mi ruta» y «Mi racha».

vi.mock('../../../lib/sesion', async (original) => ({
  ...(await original<typeof Sesion>()),
  tokenVigente: () => Promise.resolve({ token: 'x' }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const responder = (cuerpo: unknown) =>
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      new Response(JSON.stringify(cuerpo), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );

const datos: DatosInicio = {
  pendientes: [],
  continuar: null,
  certificados_por_vencer: [],
  situacion: {
    por_terminar: ['Uso correcto de EPP', 'Orden y limpieza'],
    certificados_vigentes: 1,
    proximo_vencimiento: '2027-03-12',
  },
  repasos: [],
};

const curso = (id: string, codigo: string, avance = 0) =>
  ({
    id,
    titulo: `Curso ${id}`,
    avance_pct: avance,
    estado_visible: { codigo, etiqueta: codigo },
    bloqueo: { bloqueado: false, mensaje: null },
  }) as unknown as MiRuta['cursos'][number];
const ruta = (nombre: string, avance: number, cursos: MiRuta['cursos']): MiRuta => ({
  id: nombre,
  nombre,
  descripcion: null,
  duracion_min: 0,
  avance_pct: avance,
  cursos,
  cursos_total: cursos.length,
  cursos_aprobados: cursos.filter((c) => c.estado_visible.codigo === 'aprobado').length,
});

describe('Cómo estoy (T-159 #598)', () => {
  it('muestra las cuatro cifras y abre un solo detalle al tocar', async () => {
    responder({
      datos: [{ envio_id: 'e1', curso: { id: 'c', titulo: 'Trabajos en altura' }, preguntas: 3 }],
    });
    render(<ComoEstoy usuarioId="u" datos={datos} />);
    const cursos = screen.getByRole('button', { name: '2 cursos por terminar' });
    screen.getByRole('button', { name: '1 certificado vigente' });
    screen.getByRole('button', { name: '0 por vencer pronto' });
    const encuesta = await screen.findByRole('button', { name: '1 encuesta por responder' });

    fireEvent.click(cursos);
    expect(cursos.getAttribute('aria-expanded')).toBe('true');
    screen.getByText('Uso correcto de EPP');
    fireEvent.click(encuesta);
    expect(cursos.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Uso correcto de EPP')).toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Responder la encuesta de Trabajos en altura' })
        .getAttribute('href'),
    ).toBe('/encuestas/e1');
    fireEvent.click(encuesta);
    expect(encuesta.getAttribute('aria-expanded')).toBe('false');
  });

  it('lo guardado con la pantalla anterior no se usa', () => {
    expect(esInicioVigente({ pendientes: [], continuar: null })).toBe(false);
    expect(esInicioVigente(null)).toBe(false);
    expect(esInicioVigente(datos)).toBe(true);
  });
});

describe('Mi ruta (T-159 #598)', () => {
  const media = ruta('Media', 50, [curso('a', 'aprobado', 100), curso('b', 'no_iniciado')]);
  const lista = ruta('Lista', 100, [curso('a', 'aprobado', 100)]);
  const nueva = ruta('Nueva', 0, [curso('c', 'no_iniciado')]);

  it('elige la más avanzada de las que le faltan', () => {
    expect(rutaDeInicio([nueva, lista, media])?.nombre).toBe('Media');
    expect(rutaDeInicio([lista])?.nombre).toBe('Lista');
    expect(rutaDeInicio([])).toBeNull();
  });

  it('dice cuántos aprobó y qué curso sigue', async () => {
    responder({ datos: [nueva, media], total: 2 });
    render(<MiRutaInicio usuarioId="u" />);
    const bloque = await screen.findByRole('region', { name: 'Mi ruta: Media' });
    expect(bloque.textContent).toContain('1 de 2 cursos aprobados');
    expect(within(bloque).getByRole('link', { name: 'Curso b' }).getAttribute('href')).toBe(
      '/cursos/b',
    );
  });
});

describe('Mi racha (T-159 #598; RN-LOG-04)', () => {
  // Viernes 25/12/2026: el lunes de la semana es el 21.
  const ahora = new Date('2026-12-25T20:00:00Z');

  it('dibuja las semanas de la racha y la actual', () => {
    const r = semanasDeRacha({ racha_semanas: 3, semana_activa: false }, ahora);
    expect(r.map((s) => s.hecha)).toEqual([true, true, true, false]);
    expect(r.map((s) => s.lunes)).toEqual(['30 nov', '7 dic', '14 dic', '21 dic']);
    expect(
      semanasDeRacha({ racha_semanas: 9, semana_activa: true }, ahora).map((s) => s.hecha),
    ).toEqual([true, true, true, true]);
    expect(semanasDeRacha({ racha_semanas: 0 }, ahora).map((s) => s.hecha)).toEqual([false]);
  });

  it('la semana de Lima cambia el lunes, no el domingo por la noche', () => {
    // Domingo 27/12 a las 23:00 en Lima, ya lunes en UTC.
    const domingo = new Date('2026-12-28T04:00:00Z');
    expect(semanasDeRacha({ racha_semanas: 1, semana_activa: true }, domingo)[0]?.lunes).toBe(
      '21 dic',
    );
  });

  it('aconseja según la semana en curso', () => {
    expect(consejoDeRacha({ racha_semanas: 0 })).toContain('empieza tu racha');
    expect(consejoDeRacha({ racha_semanas: 3, semana_activa: false })).toContain('4 semanas');
    expect(consejoDeRacha({ racha_semanas: 3, semana_activa: true })).toContain('ya cumpliste');
  });
});
