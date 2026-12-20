import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANTILLAS_T79 } from './datos-etapa-4.js';

/**
 * T-79 (#434; P-178 #433, P-180 #443): la migración 20261231000000_t79_recordatorios carga en todo
 * ambiente la plantilla del recordatorio manual (la semilla no corre en los despliegues). Debe ser la
 * misma de la semilla, con la variante de WhatsApp inactiva (RN-NOT-04).
 */
const SQL = readFileSync(
  new URL(
    '../../prisma/migrations/20261231000000_t79_recordatorios/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const cadena = "'((?:[^']|'')*)'";
const texto = (s: string) => s.replace(/''/g, "'");

describe('migración de T-79 (#434)', () => {
  it('RN-NOT-07: la plantilla recordatorio_manual de la migración es la de la semilla', () => {
    const fila = new RegExp(
      `\\(${cadena}, ${cadena}::"canal_envio", (?:${cadena}|NULL), ${cadena}, (true|false)\\)`,
      'g',
    );
    const filas = [...SQL.matchAll(fila)].map((m) => ({
      clave: texto(m[1] ?? ''),
      canal: texto(m[2] ?? ''),
      asunto: m[3] === undefined ? null : texto(m[3]),
      cuerpo: texto(m[4] ?? ''),
      activa: m[5] === 'true',
    }));
    expect(filas).toEqual(PLANTILLAS_T79.map((p) => ({ ...p })));
    expect(filas.map((f) => [f.canal, f.activa])).toEqual([
      ['correo', true],
      ['whatsapp', false],
    ]);
  });
});
