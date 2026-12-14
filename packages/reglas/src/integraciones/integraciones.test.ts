import { describe, expect, it } from 'vitest';
import {
  celularNacional,
  celularParaMeta,
  claveFlujoMensaje,
  claveVarianteWhatsapp,
  dominioDeRemitente,
  elegirCanal,
  enmascararCelular,
  esRespuestaBaja,
  estadoTrasPrueba,
  faltantesDns,
  FLUJOS_EMIFAST,
  MENSAJES_INTEGRACION,
  parametrosTokenDe,
  secretoVigente,
  transicionIntegracionValida,
  validarParametrosToken,
  VIGENCIA_SECRETO_ANTERIOR_MS,
} from './integraciones.js';

const iguales = (a: string, b: string) => a === b;

describe('08 · Integración', () => {
  it('solo las transiciones listadas (TRANSICION_INVALIDA para las demás)', () => {
    expect(transicionIntegracionValida('desactivada', 'conectada')).toBe(true);
    expect(transicionIntegracionValida('conectada', 'requiere_revision')).toBe(true);
    expect(transicionIntegracionValida('requiere_revision', 'conectada')).toBe(true);
    expect(transicionIntegracionValida('conectada', 'desactivada')).toBe(true);
    expect(transicionIntegracionValida('requiere_revision', 'desactivada')).toBe(false);
    expect(transicionIntegracionValida('desactivada', 'requiere_revision')).toBe(false);
  });

  it('RN-INT-03: la prueba fallida deja en revisión y la correcta la resuelve', () => {
    expect(estadoTrasPrueba('conectada', false)).toBe('requiere_revision');
    expect(estadoTrasPrueba('requiere_revision', true)).toBe('conectada');
    expect(estadoTrasPrueba('conectada', true)).toBe('conectada');
    expect(estadoTrasPrueba('desactivada', true)).toBe('desactivada');
    expect(estadoTrasPrueba('desactivada', false)).toBe('desactivada');
  });
});

describe('RN-INT-07 · CP-INT-08 · parámetros del token', () => {
  it('fuera de rango es 422 con su mensaje', () => {
    for (const v of [2, 11, 4.5, '5']) {
      const r = validarParametrosToken({ vigencia_min: v });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.mensaje).toBe(MENSAJES_INTEGRACION.vigenciaToken);
    }
    for (const d of [5, 9]) {
      const r = validarParametrosToken({ digitos: d });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatchObject({ codigo: 'VALIDACION', regla: 'RN-INT-07' });
    }
  });

  it('los valores límite se aceptan', () => {
    expect(validarParametrosToken({ vigencia_min: 3, digitos: 6 })).toEqual({
      ok: true,
      valor: { vigencia_min: 3, digitos: 6 },
    });
    expect(validarParametrosToken({ vigencia_min: 10, digitos: 8 }).ok).toBe(true);
  });

  it('CP-INT-13: los valores de la fila mandan; sin ellos, 5 minutos y 6 dígitos', () => {
    expect(parametrosTokenDe({ vigencia_min: 3, digitos: 8 })).toEqual({
      vigencia_min: 3,
      digitos: 8,
    });
    expect(parametrosTokenDe(null)).toEqual({ vigencia_min: 5, digitos: 6 });
    expect(parametrosTokenDe({ vigencia_min: 99, digitos: 2 })).toEqual({
      vigencia_min: 5,
      digitos: 6,
    });
  });
});

describe('RN-INT-02 · CP-INT-04 · secreto anterior de Emifast', () => {
  const rotado = new Date('2026-12-14T10:00:00Z');
  const anteriores = [
    {
      valor: 'viejo',
      vence_en: new Date(rotado.getTime() + VIGENCIA_SECRETO_ANTERIOR_MS).toISOString(),
    },
  ];
  const a = (horas: number) => new Date(rotado.getTime() + horas * 3_600_000);

  it('el anterior vale a las 23 horas y no a las 25; el nuevo desde el inicio', () => {
    expect(secretoVigente('viejo', 'nuevo', anteriores, a(23), iguales)).toBe(true);
    expect(secretoVigente('viejo', 'nuevo', anteriores, a(25), iguales)).toBe(false);
    expect(secretoVigente('nuevo', 'nuevo', anteriores, a(0), iguales)).toBe(true);
    expect(secretoVigente('otro', 'nuevo', anteriores, a(1), iguales)).toBe(false);
  });
});

describe('RN-INT-05 · SPF, DKIM y DMARC', () => {
  it('lista lo que falta y lee el dominio del remitente', () => {
    expect(faltantesDns({ dominio: 'x.pe', spf: true, dkim: true, dmarc: false })).toEqual([
      'DMARC',
    ]);
    expect(dominioDeRemitente('NOVIT Learning <notificaciones@novitlearning.pe>')).toBe(
      'novitlearning.pe',
    );
    expect(dominioDeRemitente('no-responder@{dominio_portal}')).toBeNull();
    expect(dominioDeRemitente('sin-arroba')).toBeNull();
  });
});

describe('RN-NOT-05 · «BAJA» y celulares', () => {
  it('reconoce BAJA sin importar mayúsculas, tildes ni signos', () => {
    for (const t of ['BAJA', 'baja', ' Baja. ', 'BAJÁ']) expect(esRespuestaBaja(t)).toBe(true);
    for (const t of ['bajar', 'hola', '']) expect(esRespuestaBaja(t)).toBe(false);
  });

  it('normaliza el celular de Meta y lo enmascara', () => {
    expect(celularNacional('51987654321')).toBe('987654321');
    expect(celularNacional('+51 987 654 321')).toBe('987654321');
    expect(celularNacional('12345')).toBeNull();
    expect(celularParaMeta('987654321')).toBe('51987654321');
    expect(enmascararCelular('987654321')).toBe('+51 987 *** 321');
  });
});

describe('RN-NOT-01 y P-105 · canal', () => {
  const base = { acepta_whatsapp: true, celular: '987654321', whatsapp: null, correo: true };

  it('WhatsApp si lo aceptó y puede salir', () => {
    expect(elegirCanal(base)).toEqual({ canal: 'whatsapp' });
  });

  it('CP-NOT-09: si el WhatsApp no puede salir, va por correo con el motivo', () => {
    expect(elegirCanal({ ...base, whatsapp: 'plantilla_sin_aprobar' })).toEqual({
      canal: 'correo',
      respaldo: 'plantilla_sin_aprobar',
    });
    expect(elegirCanal({ ...base, celular: null })).toEqual({
      canal: 'correo',
      respaldo: 'sin_celular',
    });
  });

  it('CP-NOT-08: sin correo ni WhatsApp, solo la app', () => {
    expect(elegirCanal({ ...base, acepta_whatsapp: false, correo: false })).toEqual({
      canal: 'app',
    });
    expect(elegirCanal({ ...base, whatsapp: 'integracion_desactivada', correo: false })).toEqual({
      canal: 'app',
      respaldo: 'integracion_desactivada',
    });
  });

  it('CP-NOT-05: sin consentimiento, correo', () => {
    expect(elegirCanal({ ...base, acepta_whatsapp: false })).toEqual({ canal: 'correo' });
  });
});

describe('Flujos', () => {
  it('RN-INT-16 · CP-INT-09: «Leads → cotización SCTR» empieza desactivado', () => {
    const leads = FLUJOS_EMIFAST.find((f) => f.clave === 'emifast.leads_cotizacion');
    expect(leads?.defecto).toBe(false);
    expect(FLUJOS_EMIFAST.filter((f) => f.defecto)).toHaveLength(5);
  });

  it('P-113 (#212): la variante de WhatsApp lleva la misma clave y su flujo cambia solo el canal', () => {
    expect(claveVarianteWhatsapp('certificado_por_vencer')).toBe('certificado_por_vencer');
    expect(claveFlujoMensaje('whatsapp', 'certificado_por_vencer')).toBe(
      'whatsapp.certificado_por_vencer',
    );
    expect(claveFlujoMensaje('correo', 'certificado_por_vencer')).toBe(
      'correo.certificado_por_vencer',
    );
  });
});
