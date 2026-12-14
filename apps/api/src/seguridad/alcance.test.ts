import { valoresDelContexto } from '@novit/db';
import { describe, expect, it } from 'vitest';
import { contextoRls, estaEnAlcance, exigirEnAlcance, filtroDeAlcance } from './alcance.js';
import type { AlcanceSolicitud } from './sesion.js';

const FESEGUROS = 'a0000000-0000-4000-8000-000000000001';
const ANDINA = 'e0000000-0000-4000-8000-0000000000a1';
const AREQUIPA = 'e0000000-0000-4000-8000-0000000000a2';
const PLANTA_LIMA = '50000000-0000-4000-8000-0000000000a1';
const PLANTA_CALLAO = '50000000-0000-4000-8000-0000000000a2';
const ROSA = 'f0000000-0000-4000-8000-000000000001';

const alcance = (a: Partial<AlcanceSolicitud> & Pick<AlcanceSolicitud, 'alcance'>) => ({
  usuario_id: ROSA,
  empresa_id: ANDINA,
  aseguradora_id: null,
  sedes: [],
  ...a,
});

describe('Alcance de datos en la API (RN-SEG-08)', () => {
  const deLima = {
    empresa_id: ANDINA,
    aseguradora_id: FESEGUROS,
    sede_id: PLANTA_LIMA,
    usuario_id: ROSA,
  };
  const deCallao = { ...deLima, sede_id: PLANTA_CALLAO, usuario_id: 'otro' };
  const deArequipa = { ...deLima, empresa_id: AREQUIPA };

  it('RN-SEG-08: empresa, sede y propio nunca salen de la empresa del usuario', () => {
    expect(estaEnAlcance(alcance({ alcance: 'empresa' }), deLima)).toBe(true);
    expect(estaEnAlcance(alcance({ alcance: 'empresa' }), deArequipa)).toBe(false);
    const sede = alcance({ alcance: 'sede', sedes: [PLANTA_LIMA] });
    expect(estaEnAlcance(sede, deLima)).toBe(true);
    expect(estaEnAlcance(sede, deCallao)).toBe(false);
    expect(estaEnAlcance(sede, deArequipa)).toBe(false);
    expect(estaEnAlcance(sede, { empresa_id: ANDINA, sede_id: null })).toBe(false);
    const propio = alcance({ alcance: 'propio' });
    expect(estaEnAlcance(propio, deLima)).toBe(true);
    expect(estaEnAlcance(propio, deCallao)).toBe(false);
    expect(estaEnAlcance(propio, deArequipa)).toBe(false);
  });

  it('RN-ORG-02: la aseguradora ve los registros de sus empresas y exige conocer su aseguradora', () => {
    const aseguradora = alcance({
      alcance: 'aseguradora',
      empresa_id: null,
      aseguradora_id: FESEGUROS,
    });
    expect(estaEnAlcance(aseguradora, deArequipa)).toBe(true);
    expect(estaEnAlcance(aseguradora, { ...deArequipa, aseguradora_id: 'otra' })).toBe(false);
    expect(estaEnAlcance(aseguradora, { empresa_id: ANDINA })).toBe(false);
    expect(estaEnAlcance(alcance({ alcance: 'todo' }), { empresa_id: null })).toBe(true);
  });

  it('CP-SEG-09: fuera del alcance y no encontrado responden el mismo 404', () => {
    const empresa = alcance({ alcance: 'empresa' });
    const capturar = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return e as { codigo: string; getStatus(): number; message: string };
      }
      throw new Error('debió fallar');
    };
    const fuera = capturar(() => exigirEnAlcance(empresa, deArequipa));
    const nulo = capturar(() => exigirEnAlcance(empresa, null));
    expect([fuera.codigo, fuera.getStatus(), fuera.message]).toEqual([
      'NO_ENCONTRADO',
      404,
      'El recurso no existe.',
    ]);
    expect([nulo.codigo, nulo.getStatus(), nulo.message]).toEqual([
      fuera.codigo,
      fuera.getStatus(),
      fuera.message,
    ]);
    expect(exigirEnAlcance(empresa, deLima)).toBe(deLima);
  });

  it('CP-SEG-10: el filtro del supervisor limita a sus sedes dentro de su empresa', () => {
    expect(filtroDeAlcance(alcance({ alcance: 'sede', sedes: [PLANTA_LIMA] }))).toEqual({
      empresa_id: ANDINA,
      sede_id: { in: [PLANTA_LIMA] },
    });
    expect(filtroDeAlcance(alcance({ alcance: 'propio' }), { campoUsuario: 'id' })).toEqual({
      empresa_id: ANDINA,
      id: ROSA,
    });
    expect(filtroDeAlcance(alcance({ alcance: 'empresa' }))).toEqual({ empresa_id: ANDINA });
    expect(
      filtroDeAlcance(
        alcance({ alcance: 'aseguradora', empresa_id: null, aseguradora_id: FESEGUROS }),
      ),
    ).toEqual({ empresa: { aseguradora_id: FESEGUROS } });
    expect(filtroDeAlcance(alcance({ alcance: 'todo' }))).toEqual({});
  });

  it('RN-SEG-08: el contexto de la RLS aísla por empresa o aseguradora y siempre es válido', () => {
    const base = { nivel: 'empresa', empresaId: ANDINA, usuarioId: ROSA };
    // T-25 (#223): «sede» lleva las sedes del supervisor y «propio» su marca (políticas de la etapa 3).
    const esperados = {
      empresa: base,
      sede: { ...base, sedes: [PLANTA_LIMA] },
      propio: { ...base, propio: true },
    };
    for (const a of ['propio', 'sede', 'empresa'] as const) {
      const ctx = contextoRls(alcance({ alcance: a, sedes: a === 'empresa' ? [] : [PLANTA_LIMA] }));
      expect(ctx).toEqual(esperados[a]);
      expect(() => valoresDelContexto(ctx)).not.toThrow();
    }
    const aseguradora = contextoRls(
      alcance({ alcance: 'aseguradora', empresa_id: null, aseguradora_id: FESEGUROS }),
    );
    expect(aseguradora).toEqual({
      nivel: 'aseguradora',
      aseguradoraId: FESEGUROS,
      usuarioId: ROSA,
    });
    expect(() => valoresDelContexto(aseguradora)).not.toThrow();
    expect(contextoRls(alcance({ alcance: 'todo', empresa_id: null }))).toEqual({
      nivel: 'todo',
      usuarioId: ROSA,
    });
  });
});
