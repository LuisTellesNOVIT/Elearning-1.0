import { describe, expect, it } from 'vitest';
import {
  avisoDeNivel,
  COMO_GANAR_PUNTOS,
  descripcionMovimiento,
  esColaboradorDestacado,
  estaAlDia,
  INSIGNIAS_RETROACTIVAS,
  insigniasGanadas,
  PUNTOS_POR_MOTIVO,
  tituloAvisoInsignia,
} from '../index.js';

describe('RN-LOG-06 · insignias por hechos (HU-T10 #88)', () => {
  it('RN-LOG-06: sin hechos no hay insignias', () => {
    expect(insigniasGanadas({})).toEqual([]);
  });

  it('CP-LOG-05: primer curso aprobado en el primer intento con 20 da 3 insignias, en el orden del catálogo', () => {
    expect(
      insigniasGanadas({
        certificados: 1,
        cursosAprobados: 1,
        aprobadaEnPrimerIntento: true,
        notaPerfecta: true,
        obligatorios: { asignados: 2, cumplen: 1 },
      }),
    ).toEqual(['primer_certificado', 'a_la_primera', 'puntaje_perfecto']);
  });

  it('RN-LOG-06: cada umbral de la regla del catálogo', () => {
    expect(insigniasGanadas({ racha: 5 })).toEqual([]);
    expect(insigniasGanadas({ racha: 6 })).toEqual(['racha_6_semanas']);
    expect(insigniasGanadas({ cursosAprobados: 9 })).toEqual([]);
    expect(insigniasGanadas({ cursosAprobados: 10 })).toEqual(['maratonista']);
    expect(insigniasGanadas({ preguntasComentadas: 24 })).toEqual([]);
    expect(insigniasGanadas({ preguntasComentadas: 25 })).toEqual(['mentor']);
    expect(insigniasGanadas({ rutaCompleta: true })).toEqual(['ruta_completa']);
  });

  it('CP-LOG-08 · P-159: «Colaborador destacado» exige top 10 y al menos 1 punto de comunidad', () => {
    expect(esColaboradorDestacado(1, 15)).toBe(true);
    expect(esColaboradorDestacado(10, 15)).toBe(true);
    expect(esColaboradorDestacado(11, 15)).toBe(false);
    expect(esColaboradorDestacado(3, 0)).toBe(false);
    expect(esColaboradorDestacado(null, 30)).toBe(false);
    expect(insigniasGanadas({ posicionRanking: 2, puntosComunidad: 30 })).toEqual([
      'colaborador_destacado',
    ]);
  });

  it('CP-LOG-08 · P-159: «Al día» exige al menos un obligatorio y cumplir en todos', () => {
    expect(estaAlDia({ asignados: 0, cumplen: 0 })).toBe(false);
    expect(estaAlDia({ asignados: 3, cumplen: 2 })).toBe(false);
    expect(estaAlDia({ asignados: 2, cumplen: 2 })).toBe(true);
    expect(insigniasGanadas({ obligatorios: { asignados: 1, cumplen: 1 } })).toEqual(['al_dia']);
  });

  it('RN-LOG-07 · P-159: el retroactivo revisa todas menos «Colaborador destacado»', () => {
    expect(INSIGNIAS_RETROACTIVAS).toHaveLength(8);
    expect(INSIGNIAS_RETROACTIVAS).not.toContain('colaborador_destacado');
    expect(INSIGNIAS_RETROACTIVAS).toContain('al_dia');
  });
});

describe('RN-LOG-08 · avisos en la campana', () => {
  it('RN-LOG-08: aviso de insignia con su nombre', () => {
    expect(tituloAvisoInsignia('Primer certificado')).toBe(
      'Obtuviste la insignia «Primer certificado».',
    );
  });

  it('CP-LOG-02: de 1,150 a 1,350 sube a N4 «Prevencionista»; sin cruzar umbral no hay aviso', () => {
    expect(avisoDeNivel(1150, 1350)).toBe('Subiste al nivel 4 · Prevencionista.');
    expect(avisoDeNivel(1200, 1250)).toBeNull();
    expect(avisoDeNivel(0, 50)).toBeNull();
  });
});

describe('Logros · últimos movimientos y «Cómo ganar puntos» (P-133 #254)', () => {
  it('describe cada motivo con su referencia', () => {
    expect(descripcionMovimiento('leccion', { titulo: 'Casco de seguridad' })).toBe(
      'Completaste la lección «Casco de seguridad»',
    );
    expect(descripcionMovimiento('curso_aprobado', { titulo: 'Uso correcto de EPP' })).toBe(
      'Aprobaste el curso «Uso correcto de EPP»',
    );
    expect(descripcionMovimiento('racha', { semana: '2026-12-07' })).toBe(
      'Racha semanal · semana del 07/12/2026',
    );
    expect(descripcionMovimiento('comunidad')).toBe('Participaste en la comunidad');
    expect(descripcionMovimiento('leccion')).toBe(
      'Completaste una lección que ya no está en el curso',
    );
  });

  it('«Cómo ganar puntos»: +50, +200, +15 y +100', () => {
    expect(COMO_GANAR_PUNTOS.map((c) => PUNTOS_POR_MOTIVO[c.motivo])).toEqual([50, 200, 15, 100]);
  });
});
