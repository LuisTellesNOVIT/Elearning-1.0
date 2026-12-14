import { describe, expect, it } from 'vitest';
import { INTEGRACIONES, PLANTILLAS, REMITENTE_ADMINISTRADOR } from './datos-etapa-2.js';
import {
  certificadosDelExcel,
  codigoSemilla,
  estadoACorte,
  generadaEn,
  sumarMeses,
} from './semilla-etapa-2.js';

// Datos de la semilla de la etapa 2 (#192) frente al Excel oficial y a la especificación (DF §12,
// decisiones #25, #26, #27 y #166). La carga real está en semilla-etapa-2.integracion.test.ts.

const certificados = certificadosDelExcel();
const PATRON = /^FS-[A-Z0-9]{2,6}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{8}$/;

describe('Certificados de la semilla (#192)', () => {
  it('son los 168 del Excel: 140 vigentes, 14 por vencer y 14 vencidos a la fecha de corte', () => {
    expect(certificados).toHaveLength(168);
    const por = (estado: string) => certificados.filter((c) => c.estado === estado).length;
    expect([por('vigente'), por('por_vencer'), por('vencido')]).toEqual([140, 14, 14]);
  });

  it('RN-CER-04: el estado del Excel es el que corresponde a sus fechas el 04/12/2026 con 30 días', () => {
    for (const c of certificados) expect(estadoACorte(c.vence_en), c.codigo).toBe(c.estado);
  });

  it('RN-CER-02: vence 12 meses después de la fecha de evaluación, como «Vence recertificación»', () => {
    // Filas del Excel: Beatriz Ñahui (RCP) y Javier (RCP, por vencer).
    const beatriz = certificados.find((c) => c.dni === '42810343' && c.curso === 'RCP');
    expect(beatriz).toMatchObject({
      emitido_en: '2025-11-13',
      vence_en: '2026-11-13',
      estado: 'vencido',
      nota: 19,
    });
    expect(certificados.find((c) => c.dni === '43097281' && c.curso === 'RCP')).toMatchObject({
      emitido_en: '2025-12-11',
      vence_en: '2026-12-11',
      estado: 'por_vencer',
    });
    expect(sumarMeses('2024-02-29', 12)).toBe('2025-02-28');
  });

  it('CP-CER-04: códigos con el formato de #27, únicos y fijos entre cargas', () => {
    for (const c of certificados) {
      expect(c.codigo).toMatch(PATRON);
      expect(c.codigo.length).toBeLessThanOrEqual(32);
      expect(c.codigo.startsWith(`FS-${c.curso}-${c.emitido_en.slice(0, 4)}-`)).toBe(true);
      expect(c.hash_verificacion).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(new Set(certificados.map((c) => c.codigo)).size).toBe(168);
    expect(codigoSemilla('42810343', 'RCP', '2025')).toBe(
      certificadosDelExcel().find((c) => c.dni === '42810343' && c.curso === 'RCP')?.codigo,
    );
  });

  it('RN-CER-05: la recertificación se generó al entrar en por vencer (00:05 de Lima)', () => {
    expect(generadaEn('2026-12-11')).toEqual(new Date('2026-11-11T05:05:00Z'));
    // 28 recertificaciones: las 14 por vencer y las 14 vencidas.
    expect(certificados.filter((c) => c.estado !== 'vigente')).toHaveLength(28);
  });
});

describe('Plantillas e integraciones de la semilla (#192)', () => {
  it('una plantilla por aviso de la etapa 2 en correo y las de la etapa 0', () => {
    const correo = PLANTILLAS.filter((p) => p.canal === 'correo').map((p) => p.clave);
    expect(correo).toEqual([
      'certificado_por_vencer',
      'certificados_por_vencer_resumen',
      'certificado_reenvio',
      'exportacion_lista',
      'reporte_programado',
      'invitacion',
      'codigo_2fa',
      'recuperacion_password',
    ]);
    for (const p of PLANTILLAS) {
      expect(p.clave.length).toBeLessThanOrEqual(50);
      if (p.canal === 'correo') {
        expect(p.asunto?.length ?? 0).toBeGreaterThan(0);
        expect(p.asunto?.length ?? 0).toBeLessThanOrEqual(150);
        expect(p.activa).toBe(true);
      }
    }
    // P-113 (#212): una por clave y canal.
    expect(new Set(PLANTILLAS.map((p) => `${p.clave}|${p.canal}`)).size).toBe(PLANTILLAS.length);
  });

  it('RN-NOT-04 (#31): las de WhatsApp quedan inactivas y sin asunto hasta que Meta las apruebe', () => {
    const whatsapp = PLANTILLAS.filter((p) => p.canal === 'whatsapp');
    expect(whatsapp.length).toBeGreaterThan(0);
    for (const p of whatsapp) {
      expect(p).toMatchObject({ activa: false, asunto: null });
      // P-113 (#212): la variante de WhatsApp lleva la clave de su correo, sin sufijo.
      expect(PLANTILLAS.some((c) => c.canal === 'correo' && c.clave === p.clave)).toBe(true);
    }
  });

  it('decisión #133: correo, WhatsApp y token de plataforma y Emifast de FeSeguros, sin secretos', () => {
    expect(INTEGRACIONES.map((i) => [i.tipo, i.de_aseguradora])).toEqual([
      ['correo', false],
      ['whatsapp', false],
      ['token_2fa', false],
      ['emifast', true],
    ]);
    // RN-NOT-06 y RN-INT-07.
    expect(INTEGRACIONES[0]?.config).toMatchObject({
      remitente_administrador: REMITENTE_ADMINISTRADOR,
    });
    expect(INTEGRACIONES[2]?.config).toEqual({
      vigencia_min: 5,
      digitos: 6,
      intentos: 3,
      recordar_dispositivo_dias: 30,
    });
    expect(JSON.stringify(INTEGRACIONES)).not.toMatch(/secret|clave|token"|password|api_key/i);
  });
});
