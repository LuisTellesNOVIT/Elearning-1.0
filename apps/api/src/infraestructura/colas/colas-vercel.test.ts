import { describe, expect, it, vi } from 'vitest';
import { ColasVercel } from './colas-vercel.js';

const entorno = { VERCEL: '1' };
const nada = () => Promise.resolve();

function clienteFalso() {
  return {
    send: vi.fn(() => Promise.resolve({ messageId: 'msg_1' })),
    handleNodeCallback: vi.fn(),
  };
}

describe('ColasVercel: no acepta trabajos que nadie entregaría', () => {
  it('registrarProcesador falla mientras el tema no tenga ruta de entrega', () => {
    const colas = new ColasVercel(entorno);
    expect(() => {
      colas.registrarProcesador('correo-envio', nada);
    }).toThrow(/«correo-envio» no tiene ruta de entrega en Vercel/);
  });

  it('encolar falla sin enviar nada mientras el tema no tenga ruta de entrega', async () => {
    const cliente = clienteFalso();
    const colas = new ColasVercel(entorno, new Set(), cliente);
    await expect(colas.encolar('correo-envio', {})).rejects.toThrow(/no tiene ruta de entrega/);
    expect(cliente.send).not.toHaveBeenCalled();
  });

  it('con ruta de entrega encola, y rechaza un segundo procesador del mismo tema', async () => {
    const cliente = clienteFalso();
    const colas = new ColasVercel(entorno, new Set(['correo-envio']), cliente);
    colas.registrarProcesador('correo-envio', nada);
    expect(() => {
      colas.registrarProcesador('correo-envio', nada);
    }).toThrow(/Ya hay un procesador registrado para el tema «correo-envio»/);
    const r = await colas.encolar('correo-envio', { n: 1 }, { claveIdempotencia: 'lote-1' });
    expect(r).toEqual({ id: 'msg_1' });
    expect(cliente.send).toHaveBeenCalledWith(
      'correo-envio',
      { n: 1 },
      { idempotencyKey: 'lote-1' },
    );
  });
});
