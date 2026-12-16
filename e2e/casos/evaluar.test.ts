import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type EstadoCaso, evaluarCasos, leerCasos } from './evaluar.js';
import { CARPETA_FEATURES } from './rutas.js';

const casos = [
  { codigo: 'CP-EVA-01', archivo: 'evaluacion-final' },
  { codigo: 'CP-EVA-02', archivo: 'evaluacion-final' },
];
const correr = (activos: string[], resultados: Record<string, EstadoCaso[]>, exigirTodos = true) =>
  evaluarCasos(casos, activos, new Map(Object.entries(resultados)), exigirTodos);

describe('Casos CP', () => {
  it('lee los casos de un .feature y exige una etiqueta CP por escenario', () => {
    const feature =
      '  @CP-EVA-01 @alta\n  Escenario: Uno\n    Dado algo\n  @CP-EVA-02\n  Escenario: Dos';
    expect(leerCasos('evaluacion-final', feature)).toEqual(casos);
    expect(() => leerCasos('x', '@alta\nEscenario: Sin código')).toThrow(/una sola etiqueta/);
    expect(() => leerCasos('x', '@CP-EVA-01 @CP-EVA-02\nEscenario: Dos códigos')).toThrow(
      /una sola etiqueta/,
    );
  });

  it('CP-INT-12 (T-58 #377): un escenario con @reemplazado no se lee ni se cuenta', () => {
    const feature =
      '  @CP-INT-12 @media @reemplazado\n  Escenario: Viejo\n    Dado algo\n' +
      '  @CP-INT-13 @media\n  Escenario: Vigente\n    Dado algo';
    expect(leerCasos('leads-e-integraciones', feature)).toEqual([
      { codigo: 'CP-INT-13', archivo: 'leads-e-integraciones' },
    ]);
    // Aunque Playwright no lo ejecute, un caso reemplazado no exige llegar a Playwright.
    const casosLeidos = leerCasos('leads-e-integraciones', feature);
    const r = evaluarCasos(casosLeidos, [], new Map([['CP-INT-13', ['pendiente']]]), true);
    expect(r.problemas).toEqual([]);
  });

  it('CP-INT-12 (T-58 #377): la especificación lo marca @reemplazado y la e2e no lo cuenta', () => {
    const archivos = readdirSync(CARPETA_FEATURES).filter((f) => f.endsWith('.feature'));
    const codigos = archivos.flatMap((f) =>
      leerCasos(basename(f, '.feature'), readFileSync(join(CARPETA_FEATURES, f), 'utf8')).map(
        (c) => c.codigo,
      ),
    );
    const integraciones = readFileSync(
      join(CARPETA_FEATURES, 'leads-e-integraciones.feature'),
      'utf8',
    );
    expect(integraciones).toMatch(/@CP-INT-12 @media @reemplazado\n/);
    expect(codigos).not.toContain('CP-INT-12');
    expect(codigos).toContain('CP-INT-13');
    expect(new Set(codigos).size).toBe(codigos.length);
  });

  it('un caso sin pasos queda pendiente, sin problemas ni aprobados', () => {
    const r = correr([], { 'CP-EVA-01': ['pendiente'], 'CP-EVA-02': ['pendiente'] });
    expect([...r.estados.values()]).toEqual(['pendiente', 'pendiente']);
    expect(r.problemas).toEqual([]);
  });

  it('un caso activo que pasa cuenta como aprobado', () => {
    const r = correr(['CP-EVA-01'], { 'CP-EVA-01': ['aprobado'], 'CP-EVA-02': ['pendiente'] });
    expect(r.estados.get('CP-EVA-01')).toBe('aprobado');
    expect(r.problemas).toEqual([]);
  });

  it('un caso activo con una prueba fallida cuenta como fallido, aunque otras pasen', () => {
    const r = correr(['CP-EVA-01'], {
      'CP-EVA-01': ['aprobado', 'fallido'],
      'CP-EVA-02': ['pendiente'],
    });
    expect(r.estados.get('CP-EVA-01')).toBe('fallido');
  });

  it('un caso que falla sin estar activo se muestra como fallido, no como pendiente', () => {
    const r = correr([], { 'CP-EVA-01': ['fallido'], 'CP-EVA-02': ['pendiente'] });
    expect(r.estados.get('CP-EVA-01')).toBe('fallido');
  });

  it('un caso activo al que le faltan pasos es un problema', () => {
    const r = correr(['CP-EVA-01'], { 'CP-EVA-01': ['pendiente'], 'CP-EVA-02': ['pendiente'] });
    expect(r.problemas).toEqual([
      expect.stringMatching(/CP-EVA-01 está activo, pero no se ejecutó/),
    ]);
  });

  it('un caso que pasa sin estar activo no cuenta como aprobado', () => {
    const r = correr([], { 'CP-EVA-01': ['aprobado'], 'CP-EVA-02': ['pendiente'] });
    expect(r.estados.get('CP-EVA-01')).toBe('pendiente');
    expect(r.problemas).toEqual([expect.stringMatching(/agrégalo a casos\/activos/)]);
  });

  it('en la CI, un caso que no llega a Playwright es un problema', () => {
    const resultados = { 'CP-EVA-01': ['pendiente' as const] };
    expect(correr([], resultados).problemas).toEqual(['CP-EVA-02 no llegó a Playwright.']);
    expect(correr([], resultados, false).problemas).toEqual([]);
  });

  it('un código activo que no existe es un problema', () => {
    expect(correr(['CP-EVA-99'], {}, false).problemas).toEqual([
      'CP-EVA-99 está activo, pero no existe en los .feature.',
    ]);
  });
});
