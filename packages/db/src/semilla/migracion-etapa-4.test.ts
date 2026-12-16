import { readFileSync } from 'node:fs';
import { INSIGNIAS } from '@novit/reglas';
import { describe, expect, it } from 'vitest';
import { PLANTILLAS_ETAPA_4 } from './datos-etapa-4.js';

/**
 * T-33 (#262): la migración 20261228000000_etapa_4_comunidad carga en todo ambiente el catálogo de
 * insignias y las plantillas de la etapa 4 (la semilla no corre en los despliegues). Deben ser los
 * mismos datos de @novit/reglas y de la semilla.
 */
const SQL = readFileSync(
  new URL(
    '../../prisma/migrations/20261228000000_etapa_4_comunidad/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const cadena = "'((?:[^']|'')*)'";
const texto = (s: string) => s.replace(/''/g, "'");

function bloque(tabla: string): string {
  const inicio = SQL.indexOf(`INSERT INTO "${tabla}"`);
  return SQL.slice(inicio, SQL.indexOf('ON CONFLICT', inicio));
}

describe('migración de la etapa 4 (T-33, #262)', () => {
  it('RN-LOG-06 (P-133 #254, P-159 #323): las 9 insignias de la migración son las de @novit/reglas', () => {
    const fila = new RegExp(`\\(${cadena}, ${cadena}, ${cadena}, ${cadena}\\)`, 'g');
    const filas = [...bloque('insignia').matchAll(fila)].map((m) => ({
      clave: texto(m[1] ?? ''),
      nombre: texto(m[2] ?? ''),
      descripcion: texto(m[3] ?? ''),
      regla: JSON.parse(texto(m[4] ?? '')) as unknown,
    }));
    expect(filas).toEqual(INSIGNIAS.map((i) => ({ ...i, regla: { ...i.regla } })));
  });

  it('P-155 (#319) y RN-LEA-03: las plantillas de la migración son las de la semilla; WhatsApp inactivo', () => {
    const fila = new RegExp(
      `\\(${cadena}, ${cadena}::"canal_envio", (NULL|${cadena}), ${cadena}, (true|false)\\)`,
      'g',
    );
    const filas = [...bloque('plantilla_mensaje').matchAll(fila)].map((m) => ({
      clave: texto(m[1] ?? ''),
      canal: texto(m[2] ?? ''),
      asunto: m[3] === 'NULL' ? null : texto(m[4] ?? ''),
      cuerpo: texto(m[5] ?? ''),
      activa: m[6] === 'true',
    }));
    expect(filas).toEqual(PLANTILLAS_ETAPA_4.map((p) => ({ ...p })));
    for (const p of filas.filter((f) => f.canal === 'whatsapp')) expect(p.activa).toBe(false);
    // El cambio de correo sale solo por correo.
    expect(filas.filter((f) => f.clave.startsWith('correo_cambio')).map((f) => f.canal)).toEqual([
      'correo',
      'correo',
    ]);
  });

  it('RN-LOG-07: el proceso retroactivo corre al desplegar la migración', () => {
    expect(SQL.trimEnd().endsWith('SELECT "public"."logros_retroactivo"();')).toBe(true);
  });
});
