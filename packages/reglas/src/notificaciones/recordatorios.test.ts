import { describe, expect, it } from 'vitest';
import {
  claveRecordatorio,
  enTandas,
  MAX_RECORDATORIOS_POR_PEDIDO,
  MENSAJES_RECORDATORIO,
  motivoSinRecordatorio,
  validarDestinatariosRecordatorio,
} from './recordatorios.js';

const activo = { estado: 'activo' as const, pendientes: 2, recordadoHoy: false };

describe('RN-NOT-07 · recordatorio manual (T-79 #434, P-178 #433, P-180 #443)', () => {
  it('CP-NOT-16: un activo con cursos pendientes recibe el recordatorio', () => {
    expect(motivoSinRecordatorio(activo)).toBeNull();
  });

  it('CP-NOT-16: nunca a quien no activó su cuenta (la activación va solo por correo, CP-ACT-16)', () => {
    expect(motivoSinRecordatorio({ ...activo, estado: 'pre_matriculado' })).toBe('sinActivar');
    expect(motivoSinRecordatorio({ ...activo, estado: 'invitado' })).toBe('sinActivar');
    expect(MENSAJES_RECORDATORIO.sinActivar).toBe('Aún no activa su cuenta.');
  });

  it('CP-NOT-16: bloqueados, inactivos y sin pendientes quedan omitidos con su motivo', () => {
    expect(motivoSinRecordatorio({ ...activo, estado: 'bloqueado' })).toBe('bloqueado');
    expect(motivoSinRecordatorio({ ...activo, estado: 'inactivo' })).toBe('inactivo');
    expect(motivoSinRecordatorio({ ...activo, pendientes: 0 })).toBe('sinPendientes');
  });

  it('CP-NOT-16: máximo uno al día por trabajador', () => {
    expect(motivoSinRecordatorio({ ...activo, recordadoHoy: true })).toBe('yaHoy');
    expect(MENSAJES_RECORDATORIO.yaHoy).toBe('Ya recibió un recordatorio hoy.');
    // El estado de la cuenta manda sobre el límite del día.
    expect(motivoSinRecordatorio({ ...activo, estado: 'inactivo', recordadoHoy: true })).toBe(
      'inactivo',
    );
  });

  it('CP-NOT-17: de 1 a 500 destinatarios, sin repetidos', () => {
    expect(validarDestinatariosRecordatorio([])).toEqual({
      ok: false,
      mensaje: 'Elige al menos un trabajador.',
    });
    const muchos = Array.from({ length: MAX_RECORDATORIOS_POR_PEDIDO + 1 }, (_, i) => `id-${i}`);
    expect(validarDestinatariosRecordatorio(muchos)).toEqual({
      ok: false,
      mensaje: 'Puedes enviar hasta 500 recordatorios a la vez.',
    });
    expect(validarDestinatariosRecordatorio(['a', 'b', 'a'])).toEqual({
      ok: true,
      ids: ['a', 'b'],
    });
    // 501 ids con un repetido son 500 únicos: pasan.
    expect(validarDestinatariosRecordatorio([...muchos.slice(0, 500), 'id-0']).ok).toBe(true);
  });

  it('la clave de idempotencia es por trabajador y día de Lima', () => {
    expect(claveRecordatorio('u1', '2026-12-17')).toBe('recordatorio:u1:2026-12-17');
  });

  it('la web parte las listas grandes en tandas de 500', () => {
    const lista = Array.from({ length: 1201 }, (_, i) => i);
    expect(enTandas(lista).map((t) => t.length)).toEqual([500, 500, 201]);
    expect(enTandas([])).toEqual([]);
  });
});
