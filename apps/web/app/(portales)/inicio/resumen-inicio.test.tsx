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
  certificados_por_vencer: [
    {
      id: 'v1',
      codigo: 'V1',
      curso: { id: 'rcp', titulo: 'RCP' },
      vence_en: '2027-01-10',
      recertificacion_matricula_id: 'm1',
    },
    {
      id: 'v2',
      codigo: 'V2',
      curso: { id: 'inc', titulo: 'Incendios' },
      vence_en: '2027-01-12',
      recertificacion_matricula_id: null,
    },
  ],
  situacion: {
    por_terminar: [
      {
        curso_id: 'epp',
        titulo: 'Uso correcto de EPP',
        avance_pct: 44,
        fecha_limite: '2027-01-15',
      },
      { curso_id: 'orden', titulo: 'Orden y limpieza', avance_pct: 0, fecha_limite: null },
    ],
    certificados_vigentes: 1,
    proximo_vencimiento: '2027-03-12',
  },
  repasos: [],
  practicas: [],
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
  const enlaces = () =>
    within(screen.getByRole('dialog'))
      .getAllByRole('link')
      .map((a) => [a.textContent, a.getAttribute('href')]);
  const cerrar = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  };

  it('cada cifra abre su ventana y cada línea lleva a lo suyo (T-168 #615)', async () => {
    const vigente = (id: string, codigo: string) => ({
      id,
      estado: { codigo, etiqueta: codigo },
      curso: { id: 'c', titulo: `Certificado ${id}` },
      vence_en: '2027-12-10',
    });
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            datos: url.includes('certificados')
              ? [vigente('c1', 'vigente'), vigente('c2', 'por_vencer')]
              : [{ envio_id: 'e1', curso: { id: 'c', titulo: 'Altura' }, preguntas: 3 }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
    render(<ComoEstoy usuarioId="u" datos={datos} />);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '2 cursos por terminar' }));
    screen.getByRole('dialog', { name: 'Cursos por terminar' });
    expect(enlaces()).toEqual([
      ['Uso correcto de EPP44 % avanzado · hasta el 15/01/2027Continuar', '/cursos/epp'],
      ['Orden y limpiezaSin empezarEmpezar', '/cursos/orden'],
      ['Ver todos mis cursos', '/mis-cursos'],
    ]);
    cerrar();
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '1 certificado vigente' }));
    await screen.findByText('Certificado c1');
    expect(enlaces()).toEqual([
      ['Certificado c1Vence el 10/12/2027Ver certificado', '/certificados?ver=c1'],
      ['Ver todos mis certificados', '/certificados'],
    ]);
    cerrar();

    fireEvent.click(screen.getByRole('button', { name: '2 por vencer pronto' }));
    expect(enlaces()).toEqual([
      ['RCPVence el 10/01/2027Recertificar', '/cursos/rcp'],
      ['IncendiosVence el 12/01/2027Ver certificado', '/certificados?ver=v2'],
    ]);
    cerrar();

    fireEvent.click(await screen.findByRole('button', { name: '1 encuesta pendiente' }));
    expect(enlaces()).toEqual([['Altura3 preguntasResponder', '/encuestas/e1']]);
  });

  it('una cifra en cero lo dice en su ventana, y un error al pedir los certificados también', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('sin red')));
    const { rerender } = render(<ComoEstoy usuarioId="v" datos={datos} />);
    fireEvent.click(screen.getByRole('button', { name: '1 certificado vigente' }));
    await within(screen.getByRole('dialog')).findByRole('alert');
    cerrar();
    rerender(<ComoEstoy usuarioId="v" datos={{ ...datos, certificados_por_vencer: [] }} />);
    fireEvent.click(screen.getByRole('button', { name: '0 por vencer pronto' }));
    within(screen.getByRole('dialog')).getByText('Ningún certificado vence pronto.');
  });

  it('lo guardado con la pantalla anterior no se usa', () => {
    expect(esInicioVigente({ pendientes: [], continuar: null })).toBe(false);
    expect(esInicioVigente(null)).toBe(false);
    const antes = { ...datos, situacion: { ...datos.situacion, por_terminar: ['EPP'] } };
    expect(esInicioVigente(antes)).toBe(false);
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
