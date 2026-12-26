import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANTILLAS_T170 } from './datos-etapa-4.js';

const SQL = readFileSync(
  new URL('../../prisma/migrations/20270105000000_t170_practicas/migration.sql', import.meta.url),
  'utf8',
);

describe('migración de T-170 (#621)', () => {
  it('RN-NOT-08: supervisor_practicas y empresa_practicas llevan el mismo texto que la semilla', () => {
    expect(PLANTILLAS_T170).toHaveLength(2);
    for (const p of PLANTILLAS_T170) {
      expect(SQL).toContain(
        `('${p.clave}', 'correo'::"canal_envio", '${p.asunto}', '${p.cuerpo}', true)`,
      );
    }
  });
});
