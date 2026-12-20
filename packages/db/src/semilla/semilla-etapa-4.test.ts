import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { rucValido, tipoImagen } from '@novit/reglas';
import { describe, expect, it } from 'vitest';
import { CUENTAS, EMPRESA, TRABAJADORES } from './datos-etapa-0.js';
import { PLANTILLAS } from './datos-etapa-2.js';
import { PLANTILLAS_ETAPA_3 } from './datos-etapa-3.js';
import {
  CARLOS_ASEGURADORA,
  COMUNIDADES,
  DNI,
  EMPRESA_CONVERTIDA,
  LEADS,
  PLANTILLAS_ETAPA_4,
  PLANTILLAS_HU_S01,
  PLANTILLAS_T79,
  PUBLICACIONES,
} from './datos-etapa-4.js';
import { inicioDiaLima } from './semilla-etapa-4.js';

// Datos de la semilla de la etapa 4 (#262), sin base de datos.

describe('Semilla de la etapa 4 · comunidades (#262)', () => {
  it('RN-COM-09: las 5 comunidades de Empresa Andina, una de cada tipo y una cerrada con 3 miembros', () => {
    expect(COMUNIDADES.map((c) => [c.nombre, c.tipo, c.abierta])).toEqual([
      ['Seguridad en planta', 'tema', true],
      ['Planta Lima', 'sede', false],
      ['Unidad Minera Sur', 'sede', false],
      ['Trabajos en altura', 'curso', false],
      ['Brigada de emergencias', 'tema', false],
    ]);
    expect(COMUNIDADES.find((c) => !c.abierta && c.tipo === 'tema')?.miembros).toHaveLength(3);
  });

  it('las personas son de la semilla de la etapa 0', () => {
    const documentos = new Set([
      ...TRABAJADORES.map((t) => t.nro_documento),
      ...CUENTAS.map((c) => c.nro_documento),
    ]);
    for (const [quien, dni] of Object.entries(DNI)) expect(documentos.has(dni), quien).toBe(true);
    expect(documentos.has(CARLOS_ASEGURADORA.nro_documento)).toBe(false);
  });

  it('publicaciones de los 5 tipos con una resuelta, anuncio con lecturas, encuesta con votos, evento con cupos y práctica con foto', () => {
    expect(new Set(PUBLICACIONES.map((p) => p.tipo))).toEqual(
      new Set(['pregunta', 'anuncio', 'encuesta', 'evento', 'practica']),
    );
    expect(PUBLICACIONES.some((p) => p.mejor_respuesta !== undefined)).toBe(true);
    expect(
      PUBLICACIONES.some((p) => p.requiere_confirmacion && (p.lecturas ?? []).length > 0),
    ).toBe(true);
    const encuesta = PUBLICACIONES.find((p) => p.tipo === 'encuesta');
    expect(encuesta?.opciones?.length).toBeGreaterThanOrEqual(2);
    expect(encuesta?.opciones?.length).toBeLessThanOrEqual(4);
    for (const [, opcion] of encuesta?.votos ?? [])
      expect(opcion).toBeLessThan(encuesta?.opciones?.length ?? 0);
    expect(PUBLICACIONES.find((p) => p.tipo === 'evento')?.evento_cupos).toBeGreaterThan(0);
    expect(PUBLICACIONES.find((p) => p.tipo === 'practica')?.imagen_key).toBeTruthy();
    // HU-T09 (#87): la foto de la práctica es un JPG real de packages/db/muestras/ con clave muestra/.
    for (const p of PUBLICACIONES.filter((x) => x.imagen_key !== undefined)) {
      const clave = p.imagen_key ?? '';
      expect(clave.startsWith('muestra/'), clave).toBe(true);
      const archivo = resolve(import.meta.dirname, '../../muestras', basename(clave));
      expect(existsSync(archivo), archivo).toBe(true);
      expect(tipoImagen(readFileSync(archivo))).toBe('image/jpeg');
    }
    for (const p of PUBLICACIONES) {
      expect(p.texto.length, p.clave).toBeLessThanOrEqual(2000);
      for (const c of p.comentarios ?? []) expect(c.texto.length).toBeLessThanOrEqual(1000);
    }
  });

  it('CP-COM-15: en la comunidad que modera Norma, una de otro trabajador y una suya ocultas; otra oculta fuera', () => {
    const modera = COMUNIDADES.find((c) => c.moderadores?.includes('norma'))?.nombre;
    const ocultas = PUBLICACIONES.filter((p) => (p.reportes ?? []).length === 3);
    expect(ocultas.filter((p) => p.comunidad === modera).map((p) => p.autor === 'norma')).toEqual([
      false,
      true,
    ]);
    expect(ocultas.filter((p) => p.comunidad !== modera)).toHaveLength(1);
    for (const p of ocultas) {
      const quienes = (p.reportes ?? []).map(([q]) => q);
      expect(new Set(quienes).size).toBe(3);
      expect(quienes).not.toContain(p.autor);
    }
  });
});

describe('Semilla de la etapa 4 · leads (#262)', () => {
  it('7 leads: 3 nuevos, 2 en seguimiento, 1 convertido y 1 descartado con motivo', () => {
    const por = (e: string) => LEADS.filter((l) => l.estado === e);
    expect(
      [por('nuevo'), por('en_seguimiento'), por('convertido'), por('descartado')].map(
        (x) => x.length,
      ),
    ).toEqual([3, 2, 1, 1]);
    expect(por('descartado')[0]?.motivo_descarte).toBeTruthy();
    expect(por('convertido')[0]?.convertido).toBe(true);
    for (const l of LEADS) {
      expect(l.email).toBe(l.email.toLowerCase());
      if (l.ruc !== null) expect(rucValido(l.ruc), l.empresa_nombre).toBe(true);
    }
    expect(rucValido(EMPRESA_CONVERTIDA.ruc)).toBe(true);
  });

  it('CP-LEA-04: uno con el RUC de Empresa Andina, marcado como cliente', () => {
    const cliente = LEADS.filter((l) => l.ya_es_cliente === true);
    expect(cliente.map((l) => l.ruc)).toEqual([EMPRESA.ruc]);
  });

  it('CP-LEA-07: hay leads de los dos admin de FeSeguros', () => {
    expect(new Set(LEADS.map((l) => l.asesor).filter((a) => a !== null))).toEqual(
      new Set(['valeria', 'carlos']),
    );
  });

  it('las plantillas no repiten clave y canal con las de etapas anteriores', () => {
    const claves = [
      ...PLANTILLAS,
      ...PLANTILLAS_ETAPA_3,
      ...PLANTILLAS_ETAPA_4,
      ...PLANTILLAS_HU_S01,
      ...PLANTILLAS_T79,
    ].map((p) => `${p.clave}|${p.canal}`);
    expect(new Set(claves).size).toBe(claves.length);
  });

  it('las fechas se cuentan desde el inicio del día de Lima', () => {
    expect(inicioDiaLima(new Date('2026-12-15T04:59:00Z'))).toEqual(
      new Date('2026-12-14T05:00:00Z'),
    );
    expect(inicioDiaLima(new Date('2026-12-15T05:00:00Z'))).toEqual(
      new Date('2026-12-15T05:00:00Z'),
    );
  });
});
