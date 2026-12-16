import { describe, expect, it } from 'vitest';
import {
  COLUMNAS_CSV_LEADS,
  celularVisible,
  enlaceWhatsappLead,
  generarCsvLeads,
  leadAbierto,
  limpiarUtm,
  MENSAJE_MOTIVO_DESCARTE,
  MENSAJE_PRIVACIDAD_LEAD,
  MENSAJE_RUC_INVALIDO,
  NOTAS_AUTOMATICAS,
  normalizarCelularLead,
  transicionLead,
  validarLeadPublico,
  validarMotivoDescarteLead,
  validarNotaLead,
  type EstadoLead,
  type FilaCsvLead,
} from '../index.js';

const completo = (o: Record<string, unknown> = {}) => ({
  empresa_nombre: '  Minera   Nueva S.A.  ',
  contacto_nombre: 'Rosa Vega',
  cargo: 'Jefa de SST',
  email: 'Rosa.Vega@Example.com',
  celular: '+51 987 654 321',
  rango_trabajadores: '51_200',
  acepta_privacidad: true,
  utm: { utm_source: 'google', utm_medium: 'cpc', otro: 'x' },
  ...o,
});

describe('RN-LEA-01 · formulario público del lead', () => {
  it('CP-LEA-01: sin aceptar la privacidad no pasa', () => {
    const r = validarLeadPublico(completo({ acepta_privacidad: false }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores).toEqual([
        { campo: 'acepta_privacidad', regla: 'RN-LEA-01', mensaje: MENSAJE_PRIVACIDAD_LEAD },
      ]);
    }
    expect(MENSAJE_PRIVACIDAD_LEAD).toBe('Acepta la política de privacidad para continuar.');
  });

  it('RN-LEA-01: normaliza los datos, el correo en minúscula y el celular con 9 dígitos', () => {
    const r = validarLeadPublico(completo());
    expect(r).toEqual({
      ok: true,
      valor: {
        empresa_nombre: 'Minera Nueva S.A.',
        ruc: null,
        contacto_nombre: 'Rosa Vega',
        cargo: 'Jefa de SST',
        email: 'rosa.vega@example.com',
        celular: '987654321',
        rango_trabajadores: '51_200',
        mensaje: null,
        utm: { utm_source: 'google', utm_medium: 'cpc' },
      },
    });
  });

  it('RN-LEA-01: devuelve a la vez todos los campos obligatorios que faltan', () => {
    const r = validarLeadPublico({});
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.map((e) => e.campo)).toEqual([
        'acepta_privacidad',
        'empresa_nombre',
        'contacto_nombre',
        'email',
        'celular',
        'rango_trabajadores',
      ]);
    }
  });

  it('CP-LEA-03: el RUC, si viene, se valida con RN-ORG-01; sin RUC pasa', () => {
    const invalido = validarLeadPublico(completo({ ruc: '20512345678' }));
    expect(invalido.ok).toBe(false);
    if (!invalido.ok) {
      expect(invalido.errores).toEqual([
        { campo: 'ruc', regla: 'RN-ORG-01', mensaje: MENSAJE_RUC_INVALIDO },
      ]);
    }
    expect(MENSAJE_RUC_INVALIDO).toBe('El RUC no es válido.');
    expect(validarLeadPublico(completo({ ruc: '' })).ok).toBe(true);
    const valido = validarLeadPublico(completo({ ruc: '20512345671' }));
    expect(valido.ok && valido.valor.ruc).toBe('20512345671');
  });

  it('RN-LEA-01: largos de cargo (80) y mensaje (1,000)', () => {
    expect(validarLeadPublico(completo({ cargo: 'x'.repeat(81) })).ok).toBe(false);
    expect(validarLeadPublico(completo({ mensaje: 'x'.repeat(1001) })).ok).toBe(false);
    expect(validarLeadPublico(completo({ mensaje: 'x'.repeat(1000) })).ok).toBe(true);
  });

  it('RN-LEA-01: celular con o sin +51; uno que no empieza con 9 no pasa', () => {
    expect(normalizarCelularLead('987654321')).toEqual({ ok: true, valor: '987654321' });
    expect(normalizarCelularLead('51987654321')).toEqual({ ok: true, valor: '987654321' });
    expect(normalizarCelularLead('+51 987-654-321')).toEqual({ ok: true, valor: '987654321' });
    expect(normalizarCelularLead('887654321').ok).toBe(false);
    expect(normalizarCelularLead(987654321).ok).toBe(false);
  });

  it('RN-LEA-01: utm solo con las claves conocidas y en texto', () => {
    expect(limpiarUtm({ utm_campaign: ' sctr ', utm_x: 'a', utm_term: 5 })).toEqual({
      utm_campaign: 'sctr',
    });
    expect(limpiarUtm(null)).toBeNull();
    expect(limpiarUtm(['utm_source'])).toBeNull();
    expect(limpiarUtm({ utm_source: 'x'.repeat(200) })?.utm_source).toHaveLength(150);
  });
});

describe('RN-LEA-03 · transiciones del lead (08 lead.estado)', () => {
  const todos: EstadoLead[] = ['nuevo', 'en_seguimiento', 'convertido', 'descartado'];
  const permitidas = new Set([
    'nuevo>en_seguimiento',
    'nuevo>descartado',
    'en_seguimiento>convertido',
    'en_seguimiento>descartado',
  ]);

  it('CP-LEA-05: solo las 4 transiciones de 08; las demás, 409 TRANSICION_INVALIDA', () => {
    for (const de of todos) {
      for (const a of todos) {
        const r = transicionLead(de, a);
        expect(r.ok, `${de} → ${a}`).toBe(permitidas.has(`${de}>${a}`));
        if (!r.ok) expect(r.error.codigo).toBe('TRANSICION_INVALIDA');
      }
    }
  });

  it('CP-LEA-05: descartar exige motivo, de 1 a 300 caracteres', () => {
    expect(validarMotivoDescarteLead('   ')).toEqual({
      ok: false,
      error: { regla: 'RN-LEA-03', codigo: 'VALIDACION', mensaje: MENSAJE_MOTIVO_DESCARTE },
    });
    expect(MENSAJE_MOTIVO_DESCARTE).toBe('Indica el motivo del descarte.');
    expect(validarMotivoDescarteLead(undefined).ok).toBe(false);
    expect(validarMotivoDescarteLead('x'.repeat(301)).ok).toBe(false);
    expect(validarMotivoDescarteLead(' No califica ')).toEqual({ ok: true, valor: 'No califica' });
  });

  it('RN-LEA-05: el asesor se reasigna solo con el lead abierto', () => {
    expect(leadAbierto('nuevo')).toBe(true);
    expect(leadAbierto('en_seguimiento')).toBe(true);
    expect(leadAbierto('convertido')).toBe(false);
    expect(leadAbierto('descartado')).toBe(false);
  });
});

describe('RN-LEA-05 · notas y WhatsApp', () => {
  it('CP-LEA-10: notas de 1 a 1,000 caracteres', () => {
    expect(validarNotaLead('Llamar el lunes')).toEqual({ ok: true, valor: 'Llamar el lunes' });
    expect(validarNotaLead('').ok).toBe(false);
    expect(validarNotaLead('x'.repeat(1001)).ok).toBe(false);
  });

  it('RN-LEA-05: textos de las notas automáticas', () => {
    expect(NOTAS_AUTOMATICAS.enSeguimiento).toBe('Pasó a en seguimiento');
    expect(NOTAS_AUTOMATICAS.asesor('Carlos Mendoza')).toBe('Asesor: Carlos Mendoza');
    expect(NOTAS_AUTOMATICAS.convertido).toBe('Convertido en empresa');
  });

  it('CP-LEA-06: el botón WhatsApp abre wa.me/51987654321', () => {
    expect(enlaceWhatsappLead('987654321')).toBe('https://wa.me/51987654321');
    expect(enlaceWhatsappLead('+51987654321')).toBe('https://wa.me/51987654321');
    expect(celularVisible('987654321')).toBe('+51 987 654 321');
  });
});

describe('CP-LEA-10 · CSV de la bandeja', () => {
  const fila = (o: Partial<FilaCsvLead> = {}): FilaCsvLead => ({
    recibido_en: new Date('2026-12-16T15:05:00Z'),
    empresa_nombre: 'Constructora Los Andes S.A.C.',
    ruc: '20601234565',
    contacto_nombre: 'Milagros Paredes',
    cargo: null,
    email: 'milagros@losandes.test',
    celular: '987650001',
    rango_trabajadores: '51_200',
    estado: 'nuevo',
    asesor: null,
    ya_es_cliente: false,
    motivo_descarte: null,
    convertido_en: null,
    ...o,
  });

  it('CP-LEA-10: columnas acordadas, BOM, «;» y la hora de Lima', () => {
    const csv = generarCsvLeads([fila()]);
    expect(csv.startsWith('﻿')).toBe(true);
    const [cabecera, primera] = csv.slice(1).split('\r\n');
    expect(cabecera).toBe(COLUMNAS_CSV_LEADS.map((c) => `"${c}"`).join(';'));
    expect(primera).toBe(
      '"2026-12-16 10:05";"Constructora Los Andes S.A.C.";"20601234565";"Milagros Paredes";"";"milagros@losandes.test";"987650001";"51 a 200";"Nuevo";"";"No";"";""',
    );
  });

  it('CP-LEA-10: protegido contra fórmulas (=, +, -, @)', () => {
    const csv = generarCsvLeads([
      fila({ empresa_nombre: '=HYPERLINK("http://x")', contacto_nombre: '@SUM(A1)', cargo: '+1' }),
    ]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain(`"'@SUM(A1)"`);
    expect(csv).toContain(`"'+1"`);
  });
});
