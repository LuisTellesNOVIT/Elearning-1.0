import { describe, expect, it } from 'vitest';
import { exito, fallo } from './index.js';

describe('Resultado de una regla', () => {
  it('exito() envuelve el valor y marca ok', () => {
    const r = exito(42);
    expect(r).toEqual({ ok: true, valor: 42 });
  });

  it('fallo() conserva la regla, el código y el mensaje en español', () => {
    const r = fallo({ regla: 'RN-XXX-00', codigo: 'VALIDACION', mensaje: 'Dato inválido.' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.regla).toBe('RN-XXX-00');
      expect(r.error.mensaje).toBe('Dato inválido.');
    }
  });
});
