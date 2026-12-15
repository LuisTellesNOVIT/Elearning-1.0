import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANTILLAS_ETAPA_3 } from './datos-etapa-3.js';

/**
 * HU-T14 (#77): la migración 20261223000000_activacion_publica carga las plantillas de correo de la
 * activación en todo ambiente (la semilla no corre en los despliegues). Sus textos deben ser los
 * mismos de la semilla, y ninguna tiene variante de WhatsApp (RN-ACT-06, CP-ACT-16).
 */
const SQL = readFileSync(
  new URL(
    '../../prisma/migrations/20261223000000_activacion_publica/migration.sql',
    import.meta.url,
  ),
  'utf8',
);

/** Filas del INSERT de plantilla_mensaje: (clave, canal, asunto, cuerpo, activa). */
function filasDelInsert(): { clave: string; canal: string; asunto: string; cuerpo: string }[] {
  const inicio = SQL.indexOf('INSERT INTO "plantilla_mensaje"');
  const fin = SQL.indexOf('ON CONFLICT', inicio);
  const bloque = SQL.slice(inicio, fin);
  const cadena = "'((?:[^']|'')*)'";
  const fila = new RegExp(
    `\\(${cadena}, ${cadena}::"canal_envio", ${cadena}, ${cadena}, true\\)`,
    'g',
  );
  const texto = (s: string) => s.replace(/''/g, "'");
  return [...bloque.matchAll(fila)].map((m) => ({
    clave: texto(m[1] ?? ''),
    canal: texto(m[2] ?? ''),
    asunto: texto(m[3] ?? ''),
    cuerpo: texto(m[4] ?? ''),
  }));
}

describe('migración de la activación pública (HU-T14, #77)', () => {
  it('RN-ACT-06 · CP-ACT-16: las plantillas de la migración son las de la semilla y solo de correo', () => {
    const filas = filasDelInsert();
    expect(filas.length).toBeGreaterThanOrEqual(7);
    for (const fila of filas) {
      expect(fila.canal).toBe('correo');
      const semilla = PLANTILLAS_ETAPA_3.find(
        (p) => p.clave === fila.clave && p.canal === 'correo',
      );
      expect(semilla, fila.clave).toBeDefined();
      expect({ asunto: fila.asunto, cuerpo: fila.cuerpo }).toEqual({
        asunto: semilla?.asunto,
        cuerpo: semilla?.cuerpo,
      });
    }
  });
});
