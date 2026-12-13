import { describe, expect, it } from 'vitest';
import {
  estadoTrasAvance,
  fusionarProgreso,
  MENSAJES_PROGRESO,
  porcentajeVisto,
  posicionPermitida,
  type ProgresoGuardado,
  progresoCambio,
  reloj,
  scormCompleta,
  transicionMatricula,
  unirAvances,
  validarNota,
  velocidadPermitida,
  VELOCIDADES,
} from './progreso.js';

const ahora = new Date('2026-12-13T15:00:00Z');
const despues = new Date('2026-12-13T15:05:00Z');

const guardado = (p: Partial<ProgresoGuardado> = {}): ProgresoGuardado => ({
  estado: 'en_curso',
  posicion_seg: 0,
  pct_visto: 0,
  completada_en: null,
  ...p,
});

const valor = <T>(r: { ok: true; valor: T } | { ok: false }): T => {
  if (!r.ok) throw new Error('Se esperaba éxito.');
  return r.valor;
};

describe('RN-PRO-02 · completado por tipo', () => {
  it('CP-PRO-01: el video se completa al 90 % y no antes', () => {
    expect(
      valor(fusionarProgreso('video', null, { posicion_seg: 53, pct_visto: 89.99 }, ahora)),
    ).toEqual({
      estado: 'en_curso',
      posicion_seg: 53,
      pct_visto: 89.99,
      completada_en: null,
    });
    expect(
      valor(fusionarProgreso('video', guardado({ pct_visto: 89 }), { pct_visto: 90 }, ahora)),
    ).toMatchObject({ estado: 'completada', pct_visto: 90, completada_en: ahora });
  });

  it('CP-PRO-19: PDF y texto se completan solo al llegar al final', () => {
    for (const tipo of ['pdf', 'texto', 'presentacion'] as const) {
      expect(valor(fusionarProgreso(tipo, null, {}, ahora)).estado).toBe('en_curso');
      expect(valor(fusionarProgreso(tipo, null, { al_final: false }, ahora)).estado).toBe(
        'en_curso',
      );
      expect(valor(fusionarProgreso(tipo, null, { al_final: true }, ahora))).toEqual({
        estado: 'completada',
        posicion_seg: 0,
        pct_visto: 100,
        completada_en: ahora,
      });
    }
  });

  it('CP-PRO-09: el enlace registra cuándo se abrió y se completa al marcarlo después', () => {
    const sinAbrir = fusionarProgreso('enlace', null, { marcar_completada: true }, ahora);
    expect(sinAbrir).toEqual({
      ok: false,
      error: { regla: 'RN-PRO-02', codigo: 'CONFLICTO', mensaje: MENSAJES_PROGRESO.enlaceSinAbrir },
    });
    const abierto = valor(fusionarProgreso('enlace', null, { enlace_abierto: true }, ahora));
    expect(abierto).toEqual({
      estado: 'en_curso',
      posicion_seg: 0,
      pct_visto: 100,
      completada_en: ahora,
    });
    // Abrirlo otra vez no cambia la fecha de apertura.
    expect(valor(fusionarProgreso('enlace', abierto, { enlace_abierto: true }, despues))).toEqual(
      abierto,
    );
    expect(
      valor(fusionarProgreso('enlace', abierto, { marcar_completada: true }, despues)),
    ).toEqual({ ...abierto, estado: 'completada' });
  });

  it('decisión #18: «Marcar como completada» solo en lecciones de enlace (409)', () => {
    for (const tipo of ['video', 'pdf', 'presentacion', 'texto', 'scorm'] as const) {
      const r = fusionarProgreso(tipo, null, { marcar_completada: true }, ahora);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.codigo).toBe('CONFLICTO');
    }
  });

  it('CP-PRO-10: el SCORM se completa según cmi.completion_status (1.2: lesson_status)', () => {
    expect(scormCompleta('completed')).toBe(true);
    expect(scormCompleta('passed')).toBe(true);
    for (const e of [
      'incomplete',
      'failed',
      'browsed',
      'not attempted',
      'unknown',
      null,
      undefined,
    ]) {
      expect(scormCompleta(e)).toBe(false);
    }
    expect(valor(fusionarProgreso('scorm', null, {}, ahora, true))).toMatchObject({
      estado: 'completada',
      completada_en: ahora,
    });
    expect(valor(fusionarProgreso('scorm', null, {}, ahora, false)).estado).toBe('en_curso');
  });
});

describe('RN-PRO-06 · gana el valor mayor (CP-PRO-18, propuesto)', () => {
  it('un guardado tardío no baja la posición ni el % visto', () => {
    const previo = guardado({ posicion_seg: 360, pct_visto: 60 });
    expect(
      valor(fusionarProgreso('video', previo, { posicion_seg: 120, pct_visto: 20 }, ahora)),
    ).toEqual(previo);
  });

  it('el guardado repetido no cambia nada', () => {
    const previo = guardado({ posicion_seg: 360, pct_visto: 60 });
    const nuevo = valor(
      fusionarProgreso('video', previo, { posicion_seg: 360, pct_visto: 60 }, ahora),
    );
    expect(progresoCambio(previo, nuevo)).toBe(false);
    expect(progresoCambio(null, nuevo)).toBe(true);
  });

  it('una lección completada no vuelve atrás ni cambia su fecha', () => {
    const previo = guardado({ estado: 'completada', pct_visto: 95, completada_en: ahora });
    expect(valor(fusionarProgreso('video', previo, { pct_visto: 10 }, despues))).toEqual(previo);
    const texto = guardado({ estado: 'completada', pct_visto: 100, completada_en: ahora });
    expect(valor(fusionarProgreso('texto', texto, { al_final: true }, despues))).toEqual(texto);
  });

  it('acota el % visto a 0–100', () => {
    expect(valor(fusionarProgreso('video', null, { pct_visto: 250 }, ahora)).pct_visto).toBe(100);
    expect(valor(fusionarProgreso('video', null, { pct_visto: -5 }, ahora)).pct_visto).toBe(0);
  });

  it('une avances pendientes sin conexión: gana el mayor y conserva las marcas', () => {
    expect(
      unirAvances({ posicion_seg: 400, pct_visto: 66 }, { posicion_seg: 420, pct_visto: 70 }),
    ).toEqual({ posicion_seg: 420, pct_visto: 70 });
    expect(unirAvances({ posicion_seg: 420 }, { posicion_seg: 60 })).toEqual({ posicion_seg: 420 });
    expect(unirAvances({ enlace_abierto: true }, { marcar_completada: true })).toEqual({
      enlace_abierto: true,
      marcar_completada: true,
    });
    expect(unirAvances({ al_final: true }, {})).toEqual({ al_final: true });
  });
});

describe('RN-PRO-04 · no adelantar la primera vez y velocidades', () => {
  it('CP-PRO-02: no pasa del máximo visto; sí retrocede', () => {
    expect(posicionPermitida(600, 42, false)).toBe(42);
    expect(posicionPermitida(10, 42, false)).toBe(10);
    expect(posicionPermitida(-3, 42, false)).toBe(0);
  });

  it('con la lección completada puede ir a cualquier punto', () => {
    expect(posicionPermitida(600, 42, true)).toBe(600);
  });

  it('velocidades de 0.75× a 2× y nada fuera de ese rango', () => {
    expect(Math.min(...VELOCIDADES)).toBe(0.75);
    expect(Math.max(...VELOCIDADES)).toBe(2);
    expect(velocidadPermitida(0.5)).toBe(0.75);
    expect(velocidadPermitida(3)).toBe(2);
    expect(velocidadPermitida(1.5)).toBe(1.5);
    expect(velocidadPermitida(Number.NaN)).toBe(1);
  });

  it('% visto con dos decimales a partir del máximo visto', () => {
    expect(porcentajeVisto(54, 60)).toBe(90);
    expect(porcentajeVisto(1, 3)).toBe(33.33);
    expect(porcentajeVisto(70, 60)).toBe(100);
    expect(porcentajeVisto(10, 0)).toBe(0);
  });
});

describe('08 · matrícula al guardar avance', () => {
  it('no_iniciado → en_curso al abrir la 1.ª lección; en_curso → completado con 100 %', () => {
    expect(estadoTrasAvance('no_iniciado', 0)).toEqual(['en_curso']);
    expect(estadoTrasAvance('no_iniciado', 100)).toEqual(['en_curso', 'completado']);
    expect(estadoTrasAvance('en_curso', 90)).toEqual([]);
    expect(estadoTrasAvance('en_curso', 100)).toEqual(['completado']);
    for (const e of ['completado', 'aprobado', 'desaprobado', 'vencido'] as const) {
      expect(estadoTrasAvance(e, 100)).toEqual([]);
    }
  });

  it('una transición no listada responde 409 TRANSICION_INVALIDA', () => {
    expect(transicionMatricula('no_iniciado', 'en_curso').ok).toBe(true);
    expect(transicionMatricula('en_curso', 'completado').ok).toBe(true);
    const r = transicionMatricula('no_iniciado', 'completado');
    expect(r).toEqual({
      ok: false,
      error: {
        regla: '08',
        codigo: 'TRANSICION_INVALIDA',
        mensaje: 'La matrícula no puede pasar a ese estado.',
      },
    });
    expect(transicionMatricula('cerrado', 'en_curso').ok).toBe(false);
  });
});

describe('RN-PRO-08 · notas personales (422)', () => {
  it('CP-PRO-08: hasta 1,000 caracteres; 1,001 se rechaza', () => {
    expect(validarNota('a'.repeat(1000), null)).toEqual({
      ok: true,
      valor: { texto: 'a'.repeat(1000), segundo: null },
    });
    expect(validarNota('a'.repeat(1001), null)).toEqual({
      ok: false,
      error: { regla: 'RN-PRO-08', codigo: 'VALIDACION', mensaje: MENSAJES_PROGRESO.notaLarga },
    });
    // Caracteres, no unidades UTF-16.
    expect(validarNota('ñ'.repeat(1000), 12).ok).toBe(true);
    expect(validarNota('😀'.repeat(1000), 12).ok).toBe(true);
  });

  it('pide texto y un segundo entero no negativo', () => {
    expect(validarNota('   ', null)).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_PROGRESO.notaVacia },
    });
    expect(validarNota('Revisar', -1).ok).toBe(false);
    expect(validarNota('Revisar', 1.5).ok).toBe(false);
    expect(validarNota('  Revisar arnés  ', 75)).toEqual({
      ok: true,
      valor: { texto: 'Revisar arnés', segundo: 75 },
    });
  });

  it('muestra el minuto de la nota', () => {
    expect(reloj(0)).toBe('0:00');
    expect(reloj(75)).toBe('1:15');
    expect(reloj(3725)).toBe('1:02:05');
  });
});
