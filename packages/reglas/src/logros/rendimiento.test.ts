import { describe, expect, it } from 'vitest';
import {
  anioLima,
  avanceGeneral,
  evolucionNotas,
  horasDelAnio,
  horasPorMes,
  limitesAnioLima,
  mesLima,
  promedioNotas,
  ultimosMesesLima,
} from '../index.js';

// Relojes fijados en hora de Lima (UTC−5), nunca el día UTC (#329, #338).
describe('Mi rendimiento (HU-T10 #88, P-134 #255)', () => {
  it('P-134: el año y el mes son los de Lima', () => {
    // 31/12/2026 a las 23:30 de Lima ya es 2027 en UTC.
    const finDeAnio = new Date('2027-01-01T04:30:00Z');
    expect(anioLima(finDeAnio)).toBe(2026);
    expect(mesLima(finDeAnio)).toBe('2026-12');
    expect(limitesAnioLima(finDeAnio)).toEqual({
      desde: new Date('2026-01-01T05:00:00Z'),
      hasta: new Date('2027-01-01T05:00:00Z'),
    });
  });

  it('P-134: avance general entero; sin lecciones, null', () => {
    expect(avanceGeneral(17, 25)).toBe(68);
    expect(avanceGeneral(0, 0)).toBeNull();
    expect(avanceGeneral(5, 4)).toBe(100);
  });

  it('RN-EVA-08 · P-134: promedio de notas finales con un decimal', () => {
    expect(promedioNotas([16, 15, 18])).toBe(16.3);
    expect(promedioNotas([])).toBeNull();
  });

  it('P-134: horas del año solo con lecciones completadas en el año de Lima', () => {
    const ahora = new Date('2027-01-10T15:00:00Z');
    const lecciones = [
      // 31/12/2026 23:00 de Lima: no cuenta en 2027.
      { completada_en: new Date('2027-01-01T04:00:00Z'), duracion_min: 60 },
      // 01/01/2027 00:10 de Lima: cuenta.
      { completada_en: new Date('2027-01-01T05:10:00Z'), duracion_min: 45 },
      { completada_en: new Date('2027-01-09T15:00:00Z'), duracion_min: 30 },
    ];
    expect(horasDelAnio(lecciones, ahora)).toBe(1.3);
  });

  it('P-134: horas por mes de los últimos 6 meses, con los meses de Lima', () => {
    const ahora = new Date('2027-01-01T04:30:00Z'); // 31/12/2026 23:30 de Lima
    expect(ultimosMesesLima(ahora).map((m) => m.mes)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    const meses = horasPorMes(
      [
        { completada_en: new Date('2026-12-01T04:59:00Z'), duracion_min: 90 }, // 30/11 de Lima
        { completada_en: new Date('2026-12-01T05:00:00Z'), duracion_min: 30 }, // 01/12 de Lima
        { completada_en: new Date('2026-05-15T12:00:00Z'), duracion_min: 600 }, // fuera de la ventana
      ],
      ahora,
    );
    expect(meses.at(-2)).toEqual({ mes: '2026-11', etiqueta: 'Nov', horas: 1.5 });
    expect(meses.at(-1)).toEqual({ mes: '2026-12', etiqueta: 'Dic', horas: 0.5 });
    expect(meses[0]).toEqual({ mes: '2026-07', etiqueta: 'Jul', horas: 0 });
  });

  it('P-134: evolución con las últimas 5 notas finales por fecha', () => {
    const notas = [7, 2, 5, 1, 6, 3, 4].map((dia) => ({
      curso: `Curso ${String(dia)}`,
      nota: 10 + dia,
      nota_minima: 14,
      fecha: new Date(`2026-12-0${String(dia)}T15:00:00Z`),
    }));
    expect(evolucionNotas(notas).map((n) => n.nota)).toEqual([13, 14, 15, 16, 17]);
  });
});
