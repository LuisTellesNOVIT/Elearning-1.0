import { describe, expect, it } from 'vitest';
import {
  ingresoReciente,
  MENSAJE_MOTIVO_SUSPENSION,
  MENSAJE_TRANSICION_EMPRESA,
  porcentajeEntero,
  transicionEmpresa,
  validarMotivoSuspension,
  validarRazonSocial,
  validarRubro,
  validarRuc,
  usoDeUsuarios,
} from './consola.js';

describe('Consola de clientes (HU-S01 #90)', () => {
  it('08 empresa.estado, CP-ORG-17: activa ⇄ suspendida; cualquier otra es TRANSICION_INVALIDA', () => {
    expect(transicionEmpresa('activa', 'suspender')).toEqual({ ok: true, valor: 'suspendida' });
    expect(transicionEmpresa('suspendida', 'reactivar')).toEqual({ ok: true, valor: 'activa' });
    for (const [de, accion] of [
      ['suspendida', 'suspender'],
      ['activa', 'reactivar'],
      ['baja', 'reactivar'],
      ['baja', 'suspender'],
    ] as const) {
      const r = transicionEmpresa(de, accion);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error.codigo).toBe('TRANSICION_INVALIDA');
        expect(r.error.mensaje).toBe(MENSAJE_TRANSICION_EMPRESA);
      }
    }
  });

  it('RN-ORG-03, CP-ORG-17: el motivo de la suspensión tiene de 5 a 300 caracteres', () => {
    for (const malo of [undefined, null, '', '   ', 'abcd', 'x'.repeat(301), 42]) {
      const r = validarMotivoSuspension(malo);
      expect(r.ok).toBe(false);
      if (!r.ok)
        expect(r.error).toMatchObject({ codigo: 'VALIDACION', mensaje: MENSAJE_MOTIVO_SUSPENSION });
    }
    expect(validarMotivoSuspension('  Solicitud del cliente  ')).toEqual({
      ok: true,
      valor: 'Solicitud del cliente',
    });
    expect(validarMotivoSuspension('x'.repeat(300)).ok).toBe(true);
  });

  it('RN-ORG-01, CP-ORG-01: RUC de 10 dígitos, que no empieza con 10 o 20, o con verificador errado → «El RUC no es válido.»', () => {
    for (const ruc of ['2051234567', '15512345678', '20512345678']) {
      const r = validarRuc(ruc);
      expect(r.ok).toBe(false);
      if (!r.ok)
        expect(r.error).toMatchObject({ codigo: 'VALIDACION', mensaje: 'El RUC no es válido.' });
    }
    expect(validarRuc(' 20512345671 ')).toEqual({ ok: true, valor: '20512345671' });
  });

  it('RN-ORG-08: razón social de 2 a 150 caracteres y rubro del catálogo (05)', () => {
    expect(validarRazonSocial('  Minera   del Sur S.A.C. ')).toEqual({
      ok: true,
      valor: 'Minera del Sur S.A.C.',
    });
    expect(validarRazonSocial('A').ok).toBe(false);
    expect(validarRazonSocial('x'.repeat(151)).ok).toBe(false);
    expect(validarRubro('mineria')).toEqual({ ok: true, valor: 'mineria' });
    expect(validarRubro('pesca').ok).toBe(false);
  });

  it('CP-ORG-16: 30 de 48 usuarios activos ingresaron en 30 días → 63 %; sin activos, null', () => {
    expect(porcentajeEntero(30, 48)).toBe(63);
    expect(porcentajeEntero(0, 0)).toBeNull();
    const ahora = new Date('2026-12-15T12:00:00Z');
    expect(ingresoReciente(new Date('2026-11-15T12:00:00Z'), ahora)).toBe(true);
    expect(ingresoReciente(new Date('2026-11-15T11:59:59Z'), ahora)).toBe(false);
    expect(ingresoReciente(null, ahora)).toBe(false);
  });

  it('T-169 (#617): el uso cuenta a los no dados de baja, por estado de cuenta e ingreso (P-127)', () => {
    const ahora = new Date('2026-12-26T12:00:00Z');
    const hace = (dias: number) => new Date(ahora.getTime() - dias * 86_400_000);
    const u = (estado: string, ultimo_acceso: Date | null = null) => ({ estado, ultimo_acceso });
    expect(
      usoDeUsuarios(
        [
          u('activo', hace(1)),
          u('activo', hace(20)),
          u('activo', hace(40)),
          u('pre_matriculado'),
          u('invitado'),
          u('bloqueado', hace(3)),
          u('inactivo', hace(2)),
        ],
        ahora,
      ),
    ).toEqual({
      activos: 6,
      con_cuenta: 3,
      por_activar: 2,
      bloqueados: 1,
      ingreso_7d: 2,
      ingreso_30d: 3,
    });
  });
});
