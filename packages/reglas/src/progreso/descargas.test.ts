import { describe, expect, it } from 'vitest';
import {
  cursosObligatoriosPorDescargar,
  leccionDescargable,
  hayEspacio,
  MENSAJES_DESCARGA,
  motivoVencimiento,
  tamanoLegible,
  textoLeccionesDisponibles,
  textoUltimaSincronizacion,
} from './descargas.js';

// HU-T13 (#86): descargas para ver sin conexión (RN-PRO-07, P-118 #217).

describe('RN-PRO-07 · Qué lecciones se descargan', () => {
  it('RN-PRO-07: video, PDF, presentación y texto con permite_offline se descargan', () => {
    for (const tipo of ['video', 'pdf', 'presentacion', 'texto']) {
      expect(leccionDescargable({ tipo, permite_offline: true })).toBe(true);
    }
  });

  it('RN-PRO-07: SCORM y enlace no se descargan aunque tengan permite_offline', () => {
    expect(leccionDescargable({ tipo: 'scorm', permite_offline: true })).toBe(false);
    expect(leccionDescargable({ tipo: 'enlace', permite_offline: true })).toBe(false);
  });

  it('RN-PRO-07: sin permite_offline no se descarga', () => {
    expect(leccionDescargable({ tipo: 'video', permite_offline: false })).toBe(false);
  });

  it('CP-PRO-22: la tarjeta dice «3 de 5 lecciones disponibles sin conexión»', () => {
    expect(textoLeccionesDisponibles(3, 5)).toBe('3 de 5 lecciones disponibles sin conexión');
    expect(textoLeccionesDisponibles(1, 1)).toBe('1 de 1 lección disponible sin conexión');
  });
});

describe('RN-PRO-07 · Vencimiento de la descarga', () => {
  const ahora = new Date('2027-01-31T12:00:00Z');

  it('CP-PRO-23: vence a los 30 días de descargada', () => {
    expect(motivoVencimiento({ descargada_en: '2027-01-01T12:00:00Z' }, 'en_curso', ahora)).toBe(
      'dias',
    );
    expect(
      motivoVencimiento({ descargada_en: '2027-01-01T12:00:01Z' }, 'en_curso', ahora),
    ).toBeNull();
  });

  it('CP-PRO-23: se borra si la matrícula está vencida o cerrada, o ya no aparece', () => {
    const d = { descargada_en: '2027-01-30T12:00:00Z' };
    expect(motivoVencimiento(d, 'vencido', ahora)).toBe('matricula');
    expect(motivoVencimiento(d, 'cerrado', ahora)).toBe('matricula');
    expect(motivoVencimiento(d, null, ahora)).toBe('matricula');
    expect(motivoVencimiento(d, 'aprobado', ahora)).toBeNull();
  });

  it('RN-PRO-07: sin saber la matrícula (sin conexión) solo cuentan los días', () => {
    expect(
      motivoVencimiento({ descargada_en: '2027-01-30T12:00:00Z' }, undefined, ahora),
    ).toBeNull();
  });

  it('RN-PRO-07: una fecha de descarga ilegible se trata como vencida', () => {
    expect(motivoVencimiento({ descargada_en: 'x' }, 'en_curso', ahora)).toBe('dias');
  });
});

describe('P-118 · Espacio, tamaño y sincronización', () => {
  it('P-118: sin espacio suficiente no se descarga', () => {
    expect(hayEspacio(100, { quota: 1000, usage: 950 })).toBe(false);
    expect(hayEspacio(50, { quota: 1000, usage: 950 })).toBe(true);
    expect(hayEspacio(50, null)).toBe(true);
    expect(MENSAJES_DESCARGA.sinEspacio).toBe(
      'No hay espacio suficiente en tu celular para este curso.',
    );
  });

  it('P-118: el tamaño se muestra antes de confirmar', () => {
    expect(tamanoLegible(500)).toBe('1 KB');
    expect(tamanoLegible(850 * 1024)).toBe('850 KB');
    expect(tamanoLegible(13_002_342)).toBe('12.4 MB');
    expect(tamanoLegible(1.25 * 1024 ** 3)).toBe('1.3 GB');
  });

  it('RN-PRO-06: «Última sincronización hh:mm» en la hora de Lima', () => {
    expect(textoUltimaSincronizacion('2026-12-13T14:38:00Z')).toBe('Última sincronización 9:38');
  });
});

describe('RN-PRO-07 · «Descargar obligatorios» (T-85 #440, P-178 #433)', () => {
  const m = (id: string, cambios: object = {}) => ({
    obligatorio: true,
    estado: 'en_curso',
    bloqueo: { bloqueado: false },
    curso: { id, lecciones_descargables: 2 },
    ...cambios,
  });
  const ids = (lista: { curso: { id: string } }[]) => lista.map((x) => x.curso.id);

  it('CP-PRO-25: entran los obligatorios con lecciones descargables que no están en el celular', () => {
    const lista = [
      m('sst'),
      m('epp'),
      m('alt', { obligatorio: false }),
      m('scorm', { curso: { id: 'scorm', lecciones_descargables: 0 } }),
    ];
    expect(ids(cursosObligatoriosPorDescargar(lista, ['epp']))).toEqual(['sst']);
  });

  it('CP-PRO-25: no entran los vencidos ni los bloqueados por un prerrequisito (RN-RUT-04)', () => {
    const lista = [
      m('vencido', { estado: 'vencido' }),
      m('bloqueado', { bloqueo: { bloqueado: true } }),
      m('aprobado', { estado: 'aprobado' }),
    ];
    expect(ids(cursosObligatoriosPorDescargar(lista, []))).toEqual(['aprobado']);
  });
});
