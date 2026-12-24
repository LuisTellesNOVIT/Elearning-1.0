import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUTOMATIZACIONES_BASE } from '../automatizaciones-base.js';
import { PLANTILLAS_ETAPA_3 } from './datos-etapa-3.js';
import { PLANTILLAS_T135 } from './datos-etapa-4.js';

/**
 * T-135 (#562): la migración 20270102000000_t135_plantillas_correo carga en todo ambiente los 20
 * correos nuevos y las automatizaciones de base (la semilla no corre en los despliegues).
 */
const SQL = readFileSync(
  new URL(
    '../../prisma/migrations/20270102000000_t135_plantillas_correo/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const cadena = "'((?:[^']|'')*)'";
const texto = (s: string | undefined) => (s ?? '').replace(/''/g, "'");

describe('migración de T-135 (#562)', () => {
  it('RN-NOT-08: los 5 de automatización y los 20 nuevos de la migración son los de la semilla', () => {
    const fila = new RegExp(
      `\\(${cadena}, ${cadena}::"canal_envio", ${cadena}, ${cadena}, (true|false)\\)`,
      'g',
    );
    const filas = [...SQL.matchAll(fila)].map((m) => ({
      clave: texto(m[1]),
      canal: texto(m[2]),
      asunto: texto(m[3]),
      cuerpo: texto(m[4]),
      activa: m[5] === 'true',
    }));
    expect(filas).toHaveLength(25);
    const automatizacion = PLANTILLAS_ETAPA_3.filter(
      (p) => p.canal === 'correo' && p.clave.startsWith('automatizacion_'),
    );
    expect(filas).toEqual([...automatizacion, ...PLANTILLAS_T135].map((p) => ({ ...p })));
  });

  it('RN-NOT-09: las automatizaciones de base son las del catálogo, menos inactividad', () => {
    const fila = new RegExp(
      `\\(${cadena}, ${cadena}::"evento_automatizacion", ${cadena}, (\\d+), (true|false)\\)`,
      'g',
    );
    const filas = [...SQL.matchAll(fila)].map((m) => ({
      clave: texto(m[1]),
      evento: texto(m[2]),
      nombre: texto(m[3]),
      dias: Number(m[4]),
      activa: m[5] === 'true',
    }));
    expect(filas).toEqual(AUTOMATIZACIONES_BASE.filter((b) => b.evento !== 'inactividad'));
    expect(AUTOMATIZACIONES_BASE.map((b) => [b.evento, b.dias, b.activa])).toEqual(
      expect.arrayContaining([
        ['matricula_creada', 0, true],
        ['curso_por_vencer', 3, true],
        ['inactividad', 7, true],
        ['curso_desaprobado', 0, true],
        ['certificado_por_vencer', 7, false],
      ]),
    );
  });
});
