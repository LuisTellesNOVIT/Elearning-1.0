import { describe, expect, it } from 'vitest';
import { RUTAS_CATALOGO } from './datos-catalogo.js';
import { RUTA } from './datos-etapa-3.js';
import { CURSOS_NUEVOS } from './datos-nuevos.js';
import { RUTAS_NUEVAS } from './rutas-nuevas.js';

// T-166 (#613): las rutas de los cursos nuevos.

describe('Rutas de los cursos nuevos (T-166 #613)', () => {
  it('cada curso nuevo está en alguna ruta, y los ids y nombres no chocan (RN-RUT-01)', () => {
    const enRutas = new Set(RUTAS_NUEVAS.flatMap((r) => r.cursos));
    expect([...enRutas].sort()).toEqual(CURSOS_NUEVOS.map((c) => c.codigo).sort());
    const todas = [...RUTAS_CATALOGO, ...RUTAS_NUEVAS];
    expect(new Set(todas.map((r) => r.id)).size).toBe(todas.length);
    expect(new Set(todas.map((r) => r.nombre.toLowerCase())).size).toBe(todas.length);
    for (const c of CURSOS_NUEVOS) for (const r of todas) expect(r.id).not.toBe(c.id);
  });

  // Incluye la ruta de la semilla base: sin ella no se vio el cruce de T-171 (#623).
  it('los prerrequisitos no forman un círculo entre todas las rutas, la base incluida (RN-RUT-04)', () => {
    const antes = new Map<string, Set<string>>();
    const base = { cursos: RUTA.cursos.map((c) => c.codigo) };
    for (const { cursos } of [base, ...RUTAS_CATALOGO, ...RUTAS_NUEVAS]) {
      expect(new Set(cursos).size).toBe(cursos.length);
      cursos.forEach((c, i) => {
        antes.set(c, (antes.get(c) ?? new Set<string>()).add(cursos[i - 1] ?? ''));
      });
    }
    const alcanza = (desde: string, meta: string, vistos = new Set<string>()): boolean =>
      [...(antes.get(desde) ?? [])].some(
        (p) => p === meta || (!vistos.has(p) && alcanza(p, meta, vistos.add(p))),
      );
    expect([...antes.keys()].filter((c) => alcanza(c, c))).toEqual([]);
  });
});
