import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { encolarTrasConfirmar } from './encolar-tras-confirmar.js';

describe('Encolar después de confirmar, con compensación (#149, calidad N1 de #93)', () => {
  const logger = new Logger('prueba');

  it('#149 N1: si encolar funciona, no se compensa', async () => {
    const compensar = vi.fn(() => Promise.resolve());
    await encolarTrasConfirmar(() => Promise.resolve({ id: '1' }), compensar, logger, 'x');
    expect(compensar).not.toHaveBeenCalled();
  });

  it('#149 N1: si encolar falla, se compensa y se relanza el error de la cola', async () => {
    const compensar = vi.fn(() => Promise.resolve());
    await expect(
      encolarTrasConfirmar(() => Promise.reject(new Error('cola caída')), compensar, logger, 'x'),
    ).rejects.toThrow('cola caída');
    expect(compensar).toHaveBeenCalledOnce();
  });

  it('#149 N1: si también falla la compensación, se registra y se relanza el error de la cola', async () => {
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    await expect(
      encolarTrasConfirmar(
        () => Promise.reject(new Error('cola caída')),
        () => Promise.reject(new Error('base caída')),
        logger,
        'la invitación',
      ),
    ).rejects.toThrow('cola caída');
    expect(error).toHaveBeenCalledOnce();
    expect(String(error.mock.calls[0]?.[0])).toMatch(/No se pudo encolar la invitación/);
  });
});
