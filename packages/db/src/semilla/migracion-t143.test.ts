import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANTILLAS_T143 } from './datos-etapa-4.js';

const SQL = readFileSync(
  new URL(
    '../../prisma/migrations/20270103000000_t143_importacion_fallida/migration.sql',
    import.meta.url,
  ),
  'utf8',
);

describe('migración de T-143 (#575)', () => {
  it('RN-NOT-08: importacion_fallida lleva el mismo texto que la semilla', () => {
    expect(PLANTILLAS_T143).toHaveLength(1);
    for (const p of PLANTILLAS_T143) {
      expect(SQL).toContain(
        `('${p.clave}', 'correo'::"canal_envio", '${p.asunto}', '${p.cuerpo}', true)`,
      );
    }
  });
});
