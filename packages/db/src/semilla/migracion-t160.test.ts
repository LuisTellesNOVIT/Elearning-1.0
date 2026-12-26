import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANTILLAS_T160 } from './datos-etapa-4.js';

const SQL = readFileSync(
  new URL('../../prisma/migrations/20270104000000_t160_repasos/migration.sql', import.meta.url),
  'utf8',
);

describe('migración de T-160 (#601)', () => {
  it('RN-NOT-08: repaso_disponible lleva el mismo texto que la semilla', () => {
    expect(PLANTILLAS_T160).toHaveLength(1);
    for (const p of PLANTILLAS_T160) {
      expect(SQL).toContain(
        `('${p.clave}', 'correo'::"canal_envio", '${p.asunto}', '${p.cuerpo}', true)`,
      );
    }
  });
});
