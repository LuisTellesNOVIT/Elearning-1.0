import type { TransaccionPrisma } from '@novit/db';
import { describe, expect, it, vi } from 'vitest';
import {
  DIAS_CONSERVACION_VERIFICACION_CORREO,
  depurarVerificacionesCorreo,
} from './verificacion-correo.js';

// RN-ACT-09 (T-57 #376): verificacion_correo «se borra a los 7 días» (03-modelo-de-datos). El
// borrado real contra PostgreSQL, con la RLS, está en test/activacion-publica.integracion.test.ts.

describe('RN-ACT-09 · depuración de verificacion_correo a los 7 días (T-57 #376)', () => {
  it('RN-ACT-09: borra solo las verificaciones creadas hace más de 7 días y devuelve cuántas', async () => {
    const deleteMany = vi.fn((_args: unknown) => Promise.resolve({ count: 5 }));
    const tx = { verificacionCorreo: { deleteMany } } as unknown as TransaccionPrisma;
    // 03:00 de Lima del 16/12/2026 (08:00 UTC), hora de la depuración diaria.
    const n = await depurarVerificacionesCorreo(tx, new Date('2026-12-16T08:00:00.000Z'));
    expect(DIAS_CONSERVACION_VERIFICACION_CORREO).toBe(7);
    expect(n).toBe(5);
    expect(deleteMany).toHaveBeenCalledOnce();
    expect(deleteMany).toHaveBeenCalledWith({
      where: { creado_en: { lt: new Date('2026-12-09T08:00:00.000Z') } },
    });
  });
});
