import { describe, expect, it } from 'vitest';
import {
  aporteSumaPuntos,
  diaLima,
  INSIGNIAS,
  limitesDiaLima,
  nivelPorPuntos,
  PUNTOS_POR_MOTIVO,
  rachaActual,
  semanaAnterior,
  semanaDeLima,
  semanaDeRachaPagada,
  semanasSeguidas,
  siguienteCorridaLogros,
  siguienteCorridaRacha,
  subeDeNivel,
  TOPE_DIARIO_COMUNIDAD,
} from '../index.js';

describe('RN-LOG-01 a RN-LOG-04 · puntos por motivo (P-133, #254)', () => {
  it('RN-LOG-01 a RN-LOG-04: +50 lección, +200 curso aprobado, +15 comunidad y +100 racha', () => {
    expect(PUNTOS_POR_MOTIVO).toEqual({
      leccion: 50,
      curso_aprobado: 200,
      comunidad: 15,
      racha: 100,
    });
  });
});

describe('RN-LOG-05 · nivel por puntos acumulados (P-133, #254)', () => {
  it('RN-LOG-05: cada umbral abre su nivel y se informa lo que falta para el siguiente', () => {
    expect(nivelPorPuntos(0)).toMatchObject({
      nivel: { numero: 1, nombre: 'Aprendiz' },
      faltan: 300,
    });
    expect(nivelPorPuntos(299)).toMatchObject({ nivel: { numero: 1 }, faltan: 1 });
    expect(nivelPorPuntos(300)).toMatchObject({
      nivel: { numero: 2, nombre: 'Observador' },
      faltan: 400,
    });
    expect(nivelPorPuntos(700).nivel.nombre).toBe('Practicante');
    expect(nivelPorPuntos(1250)).toMatchObject({
      nivel: { numero: 4, nombre: 'Prevencionista' },
      siguiente: { numero: 5, nombre: 'Líder en prevención', desde: 1600 },
      faltan: 350,
    });
    expect(nivelPorPuntos(2499).nivel.numero).toBe(5);
  });

  it('RN-LOG-05: el último nivel no tiene siguiente; valores raros cuentan como 0', () => {
    expect(nivelPorPuntos(9000)).toEqual({
      nivel: { numero: 6, nombre: 'Referente SST', desde: 2500 },
      siguiente: null,
      faltan: null,
    });
    expect(nivelPorPuntos(-10).nivel.numero).toBe(1);
    expect(nivelPorPuntos(Number.NaN).nivel.numero).toBe(1);
  });

  it('RN-LOG-08: subir de nivel se detecta al cruzar un umbral', () => {
    expect(subeDeNivel(290, 340)).toBe(true);
    expect(subeDeNivel(300, 340)).toBe(false);
  });
});

describe('RN-LOG-04 · semana de Lima y racha (P-133, #254)', () => {
  it('RN-LOG-04: la semana va de lunes a domingo en hora de Lima', () => {
    // Lunes 14/12/2026 00:10 de Lima = 05:10 UTC.
    expect(semanaDeLima(new Date('2026-12-14T05:10:00Z'))).toBe('2026-12-14');
    // Domingo 13/12/2026 23:59 de Lima = lunes 04:59 UTC: todavía es la semana anterior.
    expect(semanaDeLima(new Date('2026-12-14T04:59:00Z'))).toBe('2026-12-07');
    expect(semanaDeLima(new Date('2026-12-20T23:00:00Z'))).toBe('2026-12-14');
    expect(semanaAnterior('2027-01-04')).toBe('2026-12-28');
  });

  it('RN-LOG-04: la racha termina en la semana en curso o en la anterior', () => {
    const activas = ['2026-11-23', '2026-11-30', '2026-12-07'];
    // Martes 15/12: la semana en curso aún no es activa; cuenta la que terminó.
    expect(rachaActual(activas, new Date('2026-12-15T15:00:00Z'))).toBe(3);
    expect(rachaActual([...activas, '2026-12-14'], new Date('2026-12-15T15:00:00Z'))).toBe(4);
    // Dos semanas sin actividad cortan la racha.
    expect(rachaActual(activas, new Date('2026-12-22T15:00:00Z'))).toBe(0);
    expect(semanasSeguidas(['2026-12-07', '2026-11-23'], '2026-12-07')).toBe(1);
  });

  it('RN-LOG-04: el lunes paga la semana cerrada que lleva la racha a 2 o más; la primera no paga', () => {
    const lunes = new Date('2026-12-14T05:15:00Z'); // 00:15 de Lima
    expect(semanaDeRachaPagada(['2026-11-30', '2026-12-07'], lunes)).toBe('2026-12-07');
    expect(semanaDeRachaPagada(['2026-12-07'], lunes)).toBeNull();
    expect(semanaDeRachaPagada(['2026-11-30'], lunes)).toBeNull();
  });
});

describe('RN-LOG-03 · tope diario de comunidad (P-133, #254)', () => {
  it('RN-LOG-03: solo los primeros 5 aportes del día de Lima suman (75 puntos)', () => {
    expect(TOPE_DIARIO_COMUNIDAD).toBe(5);
    expect(aporteSumaPuntos(0)).toBe(true);
    expect(aporteSumaPuntos(4)).toBe(true);
    expect(aporteSumaPuntos(5)).toBe(false);
    expect(TOPE_DIARIO_COMUNIDAD * PUNTOS_POR_MOTIVO.comunidad).toBe(75);
  });

  it('RN-LOG-03: el día de Lima empieza a las 05:00 UTC', () => {
    expect(diaLima(new Date('2026-12-15T04:59:00Z'))).toBe('2026-12-14');
    expect(limitesDiaLima(new Date('2026-12-15T12:00:00Z'))).toEqual({
      desde: new Date('2026-12-15T05:00:00Z'),
      hasta: new Date('2026-12-16T05:00:00Z'),
    });
  });
});

describe('RN-LOG-06 · catálogo de insignias (P-133 #254, P-159 #323)', () => {
  it('RN-LOG-06: 9 insignias con clave única y su regla en JSON', () => {
    expect(INSIGNIAS).toHaveLength(9);
    expect(new Set(INSIGNIAS.map((i) => i.clave)).size).toBe(9);
    for (const i of INSIGNIAS) {
      expect(i.clave).toMatch(/^[a-z0-9_]{3,40}$/);
      expect(i.nombre.length).toBeLessThanOrEqual(60);
      expect(i.descripcion.length).toBeLessThanOrEqual(200);
      expect(Object.keys(i.regla).length).toBeGreaterThan(0);
    }
  });

  it('P-159 (#323): «Al día» exige al menos un curso obligatorio y «Colaborador destacado», 1 punto de comunidad', () => {
    const porClave = new Map(INSIGNIAS.map((i) => [i.clave, i.regla]));
    expect(porClave.get('al_dia')).toEqual({ obligatorios_al_dia: true, obligatorios_minimos: 1 });
    expect(porClave.get('colaborador_destacado')).toEqual({
      ranking_top: 10,
      puntos_comunidad_minimos: 1,
    });
  });
});

describe('RN-LOG-04 y P-159 · horarios de los jobs de logros', () => {
  it('RN-LOG-04: la racha corre el lunes a las 00:15 de Lima', () => {
    // Martes 15/12/2026 → lunes 21/12 00:15 de Lima (05:15 UTC).
    expect(siguienteCorridaRacha(new Date('2026-12-15T15:00:00Z'))).toEqual(
      new Date('2026-12-21T05:15:00Z'),
    );
    // Lunes 14/12 00:10 de Lima → el mismo lunes 00:15.
    expect(siguienteCorridaRacha(new Date('2026-12-14T05:10:00Z'))).toEqual(
      new Date('2026-12-14T05:15:00Z'),
    );
    // Lunes 00:15 exacto → el lunes siguiente.
    expect(siguienteCorridaRacha(new Date('2026-12-14T05:15:00Z'))).toEqual(
      new Date('2026-12-21T05:15:00Z'),
    );
  });

  it('P-159 (#323): el job de logros corre cada día a las 00:30 de Lima', () => {
    expect(siguienteCorridaLogros(new Date('2026-12-15T15:00:00Z'))).toEqual(
      new Date('2026-12-16T05:30:00Z'),
    );
    expect(siguienteCorridaLogros(new Date('2026-12-15T05:29:00Z'))).toEqual(
      new Date('2026-12-15T05:30:00Z'),
    );
    // 23:50 de Lima del 15 (04:50 UTC del 16) → 00:30 de Lima del 16.
    expect(siguienteCorridaLogros(new Date('2026-12-16T04:50:00Z'))).toEqual(
      new Date('2026-12-16T05:30:00Z'),
    );
  });
});
