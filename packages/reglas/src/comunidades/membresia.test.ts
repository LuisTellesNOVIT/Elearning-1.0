import { describe, expect, it } from 'vitest';
import {
  cambiosDeMiembros,
  type ComunidadParaMiembros,
  correspondeMiembro,
  miembrosEsperados,
  type PersonaParaMiembros,
  sincronizaMiembros,
} from '../index.js';

const persona = (
  id: string,
  sede: string | null,
  extra: Partial<PersonaParaMiembros> = {},
): PersonaParaMiembros => ({
  id,
  estado: 'activo',
  sede_id: sede,
  es_admin_empresa: false,
  cursos: [],
  ...extra,
});

const personas: PersonaParaMiembros[] = [
  persona('juan', 'lima', { cursos: ['ALT'] }),
  persona('rosa', 'lima'), // supervisora: cualquier rol
  persona('pedro', 'sur', { estado: 'bloqueado' }),
  persona('elsa', 'lima', { estado: 'pre_matriculado', cursos: ['ALT'] }),
  persona('ana', 'lima', { estado: 'inactivo' }),
  persona('maria', 'lima', { es_admin_empresa: true, cursos: ['ALT'] }),
];

const comunidad = (c: Partial<ComunidadParaMiembros>): ComunidadParaMiembros => ({
  tipo: 'tema',
  abierta: true,
  estado: 'activa',
  sede_id: null,
  curso_id: null,
  ...c,
});

describe('RN-COM-09 · membresía de las comunidades (P-132 #253, T-33 #262)', () => {
  it('RN-COM-09: la abierta de tema incluye a todos los activos o bloqueados, sin el admin', () => {
    expect(miembrosEsperados(comunidad({}), personas)).toEqual(['juan', 'rosa', 'pedro']);
  });

  it('RN-COM-09: la de sede, a los de esa sede de cualquier rol (incluida la supervisora)', () => {
    expect(miembrosEsperados(comunidad({ tipo: 'sede', sede_id: 'lima' }), personas)).toEqual([
      'juan',
      'rosa',
    ]);
  });

  it('RN-COM-09: la de curso, a quienes tienen una matrícula no cerrada de ese curso', () => {
    expect(miembrosEsperados(comunidad({ tipo: 'curso', curso_id: 'ALT' }), personas)).toEqual([
      'juan',
    ]);
  });

  it('RN-COM-09: la cerrada de tema la asigna el admin y la archivada no sincroniza (decisión #112)', () => {
    expect(miembrosEsperados(comunidad({ abierta: false }), personas)).toBeNull();
    expect(miembrosEsperados(comunidad({ estado: 'archivada' }), personas)).toBeNull();
    expect(sincronizaMiembros(comunidad({ tipo: 'sede', sede_id: 'lima', abierta: false }))).toBe(
      true,
    );
    expect(
      correspondeMiembro(comunidad({ abierta: false }), personas[0] as PersonaParaMiembros),
    ).toBe(false);
  });

  it('RN-COM-09: agrega a quien falta y quita a quien dejó de corresponder, también si moderaba', () => {
    expect(cambiosDeMiembros(['rosa', 'ana', 'luis'], ['juan', 'rosa'])).toEqual({
      agregar: ['juan'],
      quitar: ['ana', 'luis'],
    });
    expect(cambiosDeMiembros(['juan'], ['juan'])).toEqual({ agregar: [], quitar: [] });
  });
});
