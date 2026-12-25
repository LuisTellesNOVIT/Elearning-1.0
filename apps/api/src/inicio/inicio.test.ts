import { describe, expect, it } from 'vitest';
import {
  matriculaParaContinuar,
  pendientesObligatorios,
  resumenDeLecciones,
  siguienteLeccion,
} from './inicio.js';

const m = (
  id: string,
  d: {
    estado?: string;
    obligatorio?: boolean;
    fecha_limite?: string | null;
    titulo?: string;
    iniciado_en?: string | null;
  } = {},
) => ({
  id,
  estado: d.estado ?? 'en_curso',
  obligatorio: d.obligatorio ?? false,
  fecha_limite: d.fecha_limite ?? null,
  curso: { titulo: d.titulo ?? id },
  iniciado_en: d.iniciado_en ?? null,
  creado_en: '2026-12-01T10:00:00.000Z',
});

describe('Inicio del trabajador (HU-T02 #62)', () => {
  it('CP-PRO-14 (propuesto, #154): pendientes = obligatorios no aprobados, por fecha límite y sin fecha al final', () => {
    const lista = [
      m('sst', { obligatorio: true, fecha_limite: '2027-01-31' }),
      m('epp', { obligatorio: true, estado: 'no_iniciado', fecha_limite: '2027-01-15' }),
      m('alt', { obligatorio: true, estado: 'aprobado', fecha_limite: '2026-12-31' }),
      m('rcp', { obligatorio: false, fecha_limite: '2026-12-20' }),
      m('inc', { obligatorio: true, estado: 'completado' }),
      m('cer', { obligatorio: true, estado: 'cerrado', fecha_limite: '2026-12-01' }),
      m('des', {
        obligatorio: true,
        estado: 'desaprobado',
        fecha_limite: '2027-01-15',
        titulo: 'Abc',
      }),
    ];
    expect(pendientesObligatorios(lista).map((x) => x.id)).toEqual(['des', 'epp', 'sst', 'inc']);
  });

  it('CP-PRO-15 (propuesto): sin matrículas no hay pendientes ni curso para continuar', () => {
    expect(pendientesObligatorios([])).toEqual([]);
    expect(matriculaParaContinuar([], [])).toBeNull();
  });

  it('CP-PRO-14 (propuesto, #155): continúa la matrícula en_curso con la actividad más reciente', () => {
    const lista = [
      m('sst', { obligatorio: true, iniciado_en: '2026-12-10T10:00:00.000Z' }),
      m('rcp', { iniciado_en: '2026-12-02T10:00:00.000Z' }),
      m('epp', { estado: 'no_iniciado' }),
      m('loto', { estado: 'completado' }),
    ];
    const actividad = [
      { matricula_id: 'sst', actualizado_en: new Date('2026-12-11T10:00:00Z') },
      { matricula_id: 'rcp', actualizado_en: new Date('2026-12-12T09:00:00Z') },
      { matricula_id: 'epp', actualizado_en: new Date('2026-12-13T09:00:00Z') },
      { matricula_id: 'loto', actualizado_en: new Date('2026-12-13T09:00:00Z') },
    ];
    expect(matriculaParaContinuar(lista, actividad)?.id).toBe('rcp');
  });

  it('sin avance guardado, toma la matrícula en_curso que empezó más recientemente', () => {
    const lista = [
      m('a', { iniciado_en: '2026-12-02T10:00:00.000Z' }),
      m('b', { iniciado_en: '2026-12-05T10:00:00.000Z' }),
      m('c', { estado: 'aprobado', iniciado_en: '2026-12-09T10:00:00.000Z' }),
    ];
    expect(matriculaParaContinuar(lista, [])?.id).toBe('b');
  });

  it('solo matrículas no_iniciado o terminadas: no hay curso para continuar', () => {
    expect(
      matriculaParaContinuar(
        [m('a', { estado: 'no_iniciado' }), m('b', { estado: 'aprobado' })],
        [],
      ),
    ).toBeNull();
  });
});

describe('Tu siguiente paso (T-159 #598)', () => {
  const l = (id: string, completada: boolean) => ({ id, completada, duracion_min: 3 });

  it('sigue en la última que abrió si no la terminó; si la terminó, pasa a la siguiente pendiente', () => {
    const curso = [l('a', true), l('b', false), l('c', true), l('d', false)];
    expect(siguienteLeccion(curso, 'b')?.id).toBe('b');
    expect(siguienteLeccion(curso, 'c')?.id).toBe('d');
    // Terminó la última: vuelve a la que dejó pendiente antes.
    expect(siguienteLeccion([l('a', false), l('b', true)], 'b')?.id).toBe('a');
    // La lección que abrió ya no existe en el curso: la primera pendiente.
    expect(siguienteLeccion(curso, 'borrada')?.id).toBe('b');
    expect(siguienteLeccion([l('a', true)], 'a')?.id).toBe('a');
    expect(siguienteLeccion([], null)).toBeNull();
  });

  it('cuenta las lecciones hechas y los minutos que faltan', () => {
    expect(resumenDeLecciones([l('a', true), l('b', false), l('c', false)])).toEqual({
      lecciones: 3,
      completadas: 1,
      minutos_faltan: 6,
    });
  });
});
