import { describe, expect, it } from 'vitest';
import {
  corregirValor,
  ENUMS_CORREGIDOS,
  ENUMS_PENDIENTES_DE_MIGRACION,
  enumsDelDocumento,
  esquemaPrisma,
  TABLAS_MIGRADAS,
  tablasDelModelo,
} from './pruebas/especificacion.js';

// Conformidad del esquema Prisma con 03-modelo-de-datos.md y 05-enums-y-catalogos.md (#51, #164).
// Si la especificación cambia una tabla de las etapas 0 o 1, esta prueba falla hasta que el esquema
// y una migración nueva la sigan.

const modelo = tablasDelModelo();
const documento = enumsDelDocumento();
const esquema = esquemaPrisma();

/** Campos que el esquema tiene y la tabla de la especificación no lista. */
const CAMPOS_ADICIONALES: Readonly<Record<string, readonly string[]>> = {
  // «Logo a color; también logo_blanco_url» (notas de aseguradora.logo_url).
  aseguradora: ['logo_blanco_url'],
  // Familia del inicio de sesión: el token de acceso deja de valer al cerrar sesión (#143, B1 y B3).
  sesion_acceso: ['familia_id'],
};

/** rol_permiso tiene PK compuesta (rol_id, permiso_id) y no lleva id. */
const SIN_ID = new Set(['rol_permiso']);

describe('Esquema de las etapas 0 y 1 frente a 03-modelo-de-datos.md (#51, #164)', () => {
  it('el esquema tiene exactamente las tablas de las etapas 0 y 1', () => {
    expect([...esquema.tablas.keys()].sort()).toEqual([...TABLAS_MIGRADAS].sort());
  });

  it.each(TABLAS_MIGRADAS)('%s tiene los campos, tipos y nulos de la especificación', (tabla) => {
    const especificada = modelo.get(tabla);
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
      const delDocumento = documento.get(nombre);
      expect(delDocumento, `${nombre} no está en 05-enums-y-catalogos.md`).toBeDefined();
      // Solo se descuentan los valores que llegan con una migración posterior (decisión #111).
      const pendientes = ENUMS_PENDIENTES_DE_MIGRACION[nombre] ?? [];
      expect(valores, nombre).toEqual(
        (delDocumento ?? []).map(corregirValor).filter((v) => !pendientes.includes(v)),
      );
    }
  });

  it('el esquema crea los enums que usan sus tablas, y ninguno más', () => {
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

  it('después de corregir, ningún valor de los 66 enums lleva espacios ni paréntesis', () => {
    // 64 de #51, más token_acceso_tipo (decisión #115) y comunidad_estado (decisión #112).
    expect(documento.size).toBe(66);
    for (const [nombre, valores] of documento) {
      for (const valor of valores.map(corregirValor)) {
        expect(valor, nombre).toMatch(/^[a-z0-9_.]+$/);
      }
    }
  });
});
