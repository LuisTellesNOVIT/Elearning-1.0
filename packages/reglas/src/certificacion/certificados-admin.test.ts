import { describe, expect, it } from 'vitest';
import {
  compararPorVencimiento,
  MENSAJES_CERTIFICADO,
  revocarCertificado,
  tieneCanalDeEnvio,
  validarMotivoRevocacion,
} from './certificado.js';

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('RN-CER-06 · revocación (HU-A09 #73, P-97 #195)', () => {
  it('CP-CER-06: sin motivo responde 422 «Escribe el motivo de la revocación.»', () => {
    for (const motivo of [undefined, null, '', '   ', 'corto', 'x'.repeat(501), 42]) {
      const r = validarMotivoRevocacion(motivo);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toEqual({
          regla: 'RN-CER-06',
          codigo: 'VALIDACION',
          mensaje: 'Escribe el motivo de la revocación.',
        });
      }
    }
  });

  it('acepta de 10 a 500 caracteres, sin los espacios de los extremos', () => {
    expect(validarMotivoRevocacion('  Emitido por error en la carga  ')).toEqual({
      ok: true,
      valor: 'Emitido por error en la carga',
    });
    expect(validarMotivoRevocacion('a'.repeat(10)).ok).toBe(true);
    expect(validarMotivoRevocacion('a'.repeat(500)).ok).toBe(true);
  });

  it('CP-CER-17: solo vigente y por_vencer se revocan; vencido y revocado → TRANSICION_INVALIDA', () => {
    expect(revocarCertificado('vigente')).toEqual({ ok: true, valor: 'revocado' });
    expect(revocarCertificado('por_vencer')).toEqual({ ok: true, valor: 'revocado' });
    for (const de of ['vencido', 'revocado'] as const) {
      const r = revocarCertificado(de);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.codigo).toBe('TRANSICION_INVALIDA');
    }
  });
});

describe('RN-CER-01 · reenvío (P-98 #196)', () => {
  const base = { email: null, correo_invalido_en: null, celular: null, acepta_whatsapp: false };

  it('CP-CER-16: sin correo ni WhatsApp no hay canal', () => {
    expect(tieneCanalDeEnvio(base)).toBe(false);
    expect(tieneCanalDeEnvio({ ...base, celular: '+51987654321' })).toBe(false);
    expect(
      tieneCanalDeEnvio({ ...base, email: 'norma@andina.pe', correo_invalido_en: new Date() }),
    ).toBe(false);
    expect(MENSAJES_CERTIFICADO.sinCanal).toBe(
      'El trabajador no tiene correo ni WhatsApp registrado.',
    );
  });

  it('un correo válido o WhatsApp con consentimiento son canal (RN-NOT-01)', () => {
    expect(tieneCanalDeEnvio({ ...base, email: 'norma@andina.pe' })).toBe(true);
    expect(tieneCanalDeEnvio({ ...base, celular: '+51987654321', acepta_whatsapp: true })).toBe(
      true,
    );
  });
});

describe('CP-CER-15 · orden de la lista del admin (P-98 #196)', () => {
  it('por vence_en ascendente y, a igual fecha, por código', () => {
    const filas = [
      { codigo: 'FS-SST-2026-BBBBBBBB', vence_en: d('2027-01-10') },
      { codigo: 'FS-RCP-2026-CCCCCCCC', vence_en: d('2026-12-20') },
      { codigo: 'FS-ALT-2026-AAAAAAAA', vence_en: d('2027-01-10') },
    ];
    expect([...filas].sort(compararPorVencimiento).map((f) => f.codigo)).toEqual([
      'FS-RCP-2026-CCCCCCCC',
      'FS-ALT-2026-AAAAAAAA',
      'FS-SST-2026-BBBBBBBB',
    ]);
  });
});
