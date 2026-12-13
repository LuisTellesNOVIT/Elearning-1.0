import { describe, expect, it } from 'vitest';
import {
  corregirValor,
  ENUMS_CORREGIDOS,
  ENUMS_DE_DECISIONES,
  enumsDelDocumento,
  esquemaPrisma,
  TABLAS_DE_DECISIONES,
  TABLAS_ETAPA_0,
  tablasDelModelo,
} from './pruebas/especificacion.js';

// Conformidad del esquema Prisma con 03-modelo-de-datos.md y 05-enums-y-catalogos.md (#51).
// Si la especificación cambia una tabla de la etapa 0, esta prueba falla hasta que el esquema
// y una migración nueva la sigan.

const modelo = tablasDelModelo();
const documento = enumsDelDocumento();
const esquema = esquemaPrisma();

/** Campos que el esquema tiene y la tabla de la especificación no lista. */
const CAMPOS_ADICIONALES: Readonly<Record<string, readonly string[]>> = {
  // «Logo a color; también logo_blanco_url» (notas de aseguradora.logo_url).
  aseguradora: ['logo_blanco_url'],
};

/** rol_permiso tiene PK compuesta (rol_id, permiso_id) y no lleva id. */
const SIN_ID = new Set(['rol_permiso']);

describe('Esquema de la etapa 0 frente a 03-modelo-de-datos.md (#51)', () => {
  it('el esquema tiene exactamente las tablas de la etapa 0', () => {
    expect([...esquema.tablas.keys()].sort()).toEqual([...TABLAS_ETAPA_0].sort());
  });

  it.each(TABLAS_ETAPA_0)('%s tiene los campos, tipos y nulos de la especificación', (tabla) => {
    // token_acceso (decisión #115) aún no está en 03-modelo-de-datos.md: se compara con la propuesta
    // aprobada en #115 hasta que la especificación la incluya.
    const especificada = modelo.get(tabla) ?? TABLAS_DE_DECISIONES[tabla];
    expect(especificada, `${tabla} no está en 03-modelo-de-datos.md`).toBeDefined();
    if (especificada === undefined) return;

    const esperados = new Map(especificada.campos.map((c) => [c.nombre, c]));
    if (!SIN_ID.has(tabla) && !esperados.has('id'))
      esperados.set('id', { nombre: 'id', tipo: 'UUID', nulo: false });
    esperados.set('creado_en', { nombre: 'creado_en', tipo: 'TIMESTAMPTZ', nulo: false });
    esperados.set('actualizado_en', { nombre: 'actualizado_en', tipo: 'TIMESTAMPTZ', nulo: false });
    if (especificada.borradoLogico)
      esperados.set('eliminado_en', { nombre: 'eliminado_en', tipo: 'TIMESTAMPTZ', nulo: true });

    const reales = esquema.tablas.get(tabla) ?? [];
    const adicionales = new Set(CAMPOS_ADICIONALES[tabla] ?? []);
    expect(
      reales
        .map((c) => c.nombre)
        .filter((n) => !adicionales.has(n))
        .sort(),
    ).toEqual([...esperados.keys()].sort());

    for (const campo of reales) {
      const esperado = esperados.get(campo.nombre);
      if (esperado === undefined) continue;
      expect({ campo: campo.nombre, tipo: campo.tipo, nulo: campo.nulo }).toEqual({
        campo: esperado.nombre,
        tipo: esperado.tipo,
        nulo: esperado.nulo,
      });
    }
  });
});

describe('Enums frente a 05-enums-y-catalogos.md (#51)', () => {
  it('todo enum del esquema existe en el documento con los mismos valores, ya corregidos', () => {
    for (const [nombre, valores] of esquema.enums) {
      // token_acceso_tipo (decisión #115) aún no está en 05-enums-y-catalogos.md.
      const delDocumento = documento.get(nombre) ?? ENUMS_DE_DECISIONES[nombre]?.slice();
      expect(delDocumento, `${nombre} no está en 05-enums-y-catalogos.md`).toBeDefined();
      expect(valores, nombre).toEqual((delDocumento ?? []).map(corregirValor));
    }
  });

  it('el esquema crea los enums que usan las tablas de la etapa 0, y ninguno más', () => {
    const usados = new Set(
      [...esquema.tablas.values()]
        .flat()
        .filter((c) => c.tipo.startsWith('enum '))
        .map((c) => c.tipo.slice(5)),
    );
    expect([...esquema.enums.keys()].sort()).toEqual([...usados].sort());
  });

  it.each(Object.entries(ENUMS_CORREGIDOS))(
    '%s queda sin notas en sus valores',
    (nombre, corregidos) => {
      const delDocumento = documento.get(nombre) ?? [];
      expect(delDocumento.map(corregirValor)).toEqual(corregidos);
      const enEsquema = esquema.enums.get(nombre);
      if (enEsquema !== undefined) expect(enEsquema).toEqual(corregidos);
    },
  );

  it('después de corregir, ningún valor de los 64 enums lleva espacios ni paréntesis', () => {
    expect(documento.size).toBe(64);
    for (const [nombre, valores] of documento) {
      for (const valor of valores.map(corregirValor)) {
        expect(valor, nombre).toMatch(/^[a-z0-9_.]+$/);
      }
    }
  });
});
