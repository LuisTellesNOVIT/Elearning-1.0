import { describe, expect, it } from 'vitest';
import {
  MENSAJE_PRERREQUISITO_INVALIDO,
  mensajePrimeroAprueba,
  prerrequisitosPendientes,
  validarPrerrequisitos,
  type RutaAsignada,
} from '../index.js';

const induccion: RutaAsignada = {
  estado: 'activa',
  cursos: [
    { curso_id: 'SST', orden: 1, prerrequisito_curso_id: null },
    { curso_id: 'ALT', orden: 2, prerrequisito_curso_id: 'SST' },
  ],
};

describe('RN-RUT-04 · bloqueo por prerrequisito (P-109, #208)', () => {
  it('CP-RUT-04: ALT queda bloqueado hasta aprobar SST y se abre al aprobarlo', () => {
    expect(prerrequisitosPendientes('ALT', [induccion], new Set())).toEqual(['SST']);
    expect(prerrequisitosPendientes('ALT', [induccion], new Set(['SST']))).toEqual([]);
    expect(prerrequisitosPendientes('SST', [induccion], new Set())).toEqual([]);
    expect(mensajePrimeroAprueba('Seguridad y Salud en el Trabajo (SST)')).toBe(
      'Primero aprueba Seguridad y Salud en el Trabajo (SST).',
    );
  });

  it('RN-RUT-04: con dos rutas activas se exigen todos los prerrequisitos, sin repetir', () => {
    const otra: RutaAsignada = {
      estado: 'activa',
      cursos: [
        { curso_id: 'EPP', orden: 1, prerrequisito_curso_id: null },
        { curso_id: 'ALT', orden: 2, prerrequisito_curso_id: 'EPP' },
      ],
    };
    expect(prerrequisitosPendientes('ALT', [induccion, otra, induccion], new Set())).toEqual([
      'SST',
      'EPP',
    ]);
    expect(prerrequisitosPendientes('ALT', [induccion, otra], new Set(['EPP']))).toEqual(['SST']);
  });

  it('RN-RUT-04: sin ruta activa con ese prerrequisito no se bloquea (borrador y archivada no cuentan)', () => {
    expect(prerrequisitosPendientes('ALT', [], new Set())).toEqual([]);
    expect(
      prerrequisitosPendientes('ALT', [{ ...induccion, estado: 'archivada' }], new Set()),
    ).toEqual([]);
    expect(
      prerrequisitosPendientes('ALT', [{ ...induccion, estado: 'borrador' }], new Set()),
    ).toEqual([]);
  });

  it('CP-RUT-08: al guardar, el prerrequisito debe ser un curso anterior de la ruta (422)', () => {
    expect(validarPrerrequisitos(induccion.cursos)).toEqual({ ok: true, valor: true });
    const error = {
      ok: false,
      error: { regla: 'RN-RUT-04', codigo: 'VALIDACION', mensaje: MENSAJE_PRERREQUISITO_INVALIDO },
    };
    expect(
      validarPrerrequisitos([
        { curso_id: 'SST', orden: 1, prerrequisito_curso_id: 'ALT' },
        { curso_id: 'ALT', orden: 2, prerrequisito_curso_id: null },
      ]),
    ).toEqual(error);
    expect(
      validarPrerrequisitos([{ curso_id: 'ALT', orden: 1, prerrequisito_curso_id: 'EPP' }]),
    ).toEqual(error);
    expect(
      validarPrerrequisitos([{ curso_id: 'ALT', orden: 1, prerrequisito_curso_id: 'ALT' }]),
    ).toEqual(error);
  });
});
