import { describe, expect, it } from 'vitest';
import {
  avanceRuta,
  cuentaComoAprobadoEnRuta,
  MENSAJES_MIS_RUTAS,
  promedioAvanceRuta,
} from '../index.js';

describe('HU-T11 · avance de Mis rutas (#85, P-147 #293)', () => {
  it('CP-RUT-12: SST aprobado y ALT no iniciado dan 50 %', () => {
    expect(avanceRuta(['aprobado', 'no_iniciado'])).toEqual({
      cursos_aprobados: 1,
      cursos_total: 2,
      avance_pct: 50,
    });
  });

  it('P-147: «Por vencer» cuenta como aprobado y «Vencido» no (como RN-REP-04)', () => {
    expect(cuentaComoAprobadoEnRuta('por_vencer')).toBe(true);
    expect(cuentaComoAprobadoEnRuta('vencido')).toBe(false);
    expect(cuentaComoAprobadoEnRuta('desaprobado')).toBe(false);
    expect(cuentaComoAprobadoEnRuta('en_curso')).toBe(false);
    expect(cuentaComoAprobadoEnRuta(null)).toBe(false);
    expect(avanceRuta(['por_vencer', 'vencido', 'en_curso']).avance_pct).toBe(33);
  });

  it('redondea a entero y no divide entre cero', () => {
    expect(avanceRuta(['aprobado', 'aprobado', 'no_iniciado']).avance_pct).toBe(67);
    expect(avanceRuta([])).toEqual({ cursos_aprobados: 0, cursos_total: 0, avance_pct: 0 });
  });

  it('CP-RUT-14: el avance en la lista del admin es el promedio entero de sus trabajadores; sin ninguno, null', () => {
    expect(promedioAvanceRuta([100, 50])).toBe(75);
    expect(promedioAvanceRuta([33, 33, 0])).toBe(22);
    expect(promedioAvanceRuta([67, 100])).toBe(84);
    expect(promedioAvanceRuta([0, 0])).toBe(0);
    expect(promedioAvanceRuta([])).toBeNull();
  });

  it('CP-RUT-13: texto del estado vacío', () => {
    expect(MENSAJES_MIS_RUTAS.sinRutas).toBe('Todavía no tienes rutas asignadas.');
  });
});
