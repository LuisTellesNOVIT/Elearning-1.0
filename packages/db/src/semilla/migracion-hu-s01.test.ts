import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANTILLAS_HU_S01 } from './datos-etapa-4.js';

/**
 * HU-S01 (#90, P-160 #330): la migración 20261230100000_hu_s01_consola_clientes carga en todo
 * ambiente la plantilla del aviso «admin_nombrado» (la semilla no corre en los despliegues). Debe ser
 * la misma de la semilla.
 */
const SQL = readFileSync(
  new URL(
    '../../prisma/migrations/20261230100000_hu_s01_consola_clientes/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const cadena = "'((?:[^']|'')*)'";
const texto = (s: string) => s.replace(/''/g, "'");

describe('migración de HU-S01 (#90)', () => {
  it('P-160 (#330): la plantilla admin_nombrado de la migración es la de la semilla, solo por correo', () => {
    const fila = new RegExp(
      `\\(${cadena}, ${cadena}::"canal_envio", ${cadena}, ${cadena}, (true|false)\\)`,
      'g',
    );
    const filas = [...SQL.matchAll(fila)].map((m) => ({
      clave: texto(m[1] ?? ''),
      canal: texto(m[2] ?? ''),
      asunto: texto(m[3] ?? ''),
      cuerpo: texto(m[4] ?? ''),
      activa: m[5] === 'true',
    }));
    expect(filas).toEqual(PLANTILLAS_HU_S01.map((p) => ({ ...p })));
    expect(filas.map((f) => f.canal)).toEqual(['correo']);
  });
});
