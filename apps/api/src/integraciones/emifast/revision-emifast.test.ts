import { describe, expect, it, vi } from 'vitest';
import type { BaseDatos } from '../../base-datos/base-datos.js';
import type { ServicioAlertas } from '../../observabilidad/alertas.service.js';
import { LotesEmifastService } from './lotes-emifast.service.js';

// T-61 (#380): cuando la integración de Emifast pasa a requiere_revision (RN-INT-15, 08 ·
// Integración) sale una alerta al equipo NOVIT; si ya estaba en revisión, no se repite.

function armar(estado: string) {
  const update = vi.fn(() => Promise.resolve({}));
  const bd = {
    conSistema: (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ integracion: { findUnique: () => Promise.resolve({ estado }), update } }),
  } as unknown as BaseDatos;
  const avisar = vi.fn(() => Promise.resolve('enviada' as const));
  const alertas = { avisar } as unknown as ServicioAlertas;
  const nulo = null as never;
  const servicio = new LotesEmifastService(bd, nulo, nulo, nulo, nulo, nulo, nulo, nulo, alertas);
  return { servicio, update, avisar };
}

describe('Emifast en requiere_revision avisa al equipo NOVIT (T-61 #380, RN-INT-15)', () => {
  it('conectada → requiere_revision: cambia el estado y alerta con el lote', async () => {
    const { servicio, update, avisar } = armar('conectada');
    await servicio.marcarRequiereRevision('int-1', { tipo: 'planilla', id: 'lote-9', errores: 3 });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'int-1' },
      data: { estado: 'requiere_revision' },
    });
    expect(avisar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'emifast_revision',
        clave: 'emifast_revision:int-1',
        detalle: expect.objectContaining({
          Integración: 'int-1',
          Origen: 'planilla',
          Lote: 'lote-9',
          'Registros con error': 3,
        }) as unknown,
      }),
    );
  });

  it('ya en requiere_revision: no cambia nada ni repite la alerta', async () => {
    const { servicio, update, avisar } = armar('requiere_revision');
    await servicio.marcarRequiereRevision('int-1', { tipo: 'sincronizacion', id: 's-1' });
    expect(update).not.toHaveBeenCalled();
    expect(avisar).not.toHaveBeenCalled();
  });
});
