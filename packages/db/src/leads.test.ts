import { describe, expect, it } from 'vitest';
import { rangoTrabajadoresBase, rangoTrabajadoresPrisma } from './leads.js';

describe('lead.rango_trabajadores entre la base y Prisma (T-33, #262)', () => {
  it('RN-LEA-01: cada valor de la base va y vuelve igual', () => {
    for (const valor of ['1_10', '11_50', '51_200', '201_500', 'mas_500'] as const) {
      expect(rangoTrabajadoresBase(rangoTrabajadoresPrisma(valor))).toBe(valor);
    }
    expect(rangoTrabajadoresPrisma('1_10')).toBe('r1_10');
  });
});
