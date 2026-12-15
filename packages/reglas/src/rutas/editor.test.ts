import { describe, expect, it } from 'vitest';
import {
  asignacionAlcanza,
  type CursoDeRuta,
  fechaLimiteRuta,
  MENSAJE_PRERREQUISITO_INVALIDO,
  MENSAJES_RUTA,
  mensajePrimeroApruebaVarios,
  transicionRuta,
  validarCursosRuta,
  validarRutaAsignable,
} from '../index.js';

const cursos = (n: number): CursoDeRuta[] =>
  Array.from({ length: n }, (_, i) => ({
    curso_id: `C${String(i + 1)}`,
    orden: i + 1,
    prerrequisito_curso_id: null,
  }));

const validacion = (mensaje: string, regla = 'RN-RUT-01') => ({
  ok: false,
  error: { regla, codigo: 'VALIDACION', mensaje },
});

describe('RN-RUT-01 · cantidad de cursos de una ruta (HU-A07 #80, P-143 #276)', () => {
  it('CP-RUT-01: sin cursos, con 31 o con un curso repetido responde 422', () => {
    expect(validarCursosRuta([])).toEqual(validacion(MENSAJES_RUTA.sinCursos));
    expect(validarCursosRuta(cursos(31))).toEqual(validacion(MENSAJES_RUTA.maximoCursos));
    const repetido = [...cursos(2), { curso_id: 'C1', orden: 3, prerrequisito_curso_id: null }];
    expect(validarCursosRuta(repetido)).toEqual(validacion(MENSAJES_RUTA.cursoRepetido));
  });

  it('CP-RUT-01: con 1 curso y con 30 se guarda', () => {
    expect(validarCursosRuta(cursos(1)).ok).toBe(true);
    expect(validarCursosRuta(cursos(30)).ok).toBe(true);
  });

  it('CP-RUT-08: también valida el prerrequisito (RN-RUT-04)', () => {
    const sst = { curso_id: 'SST', orden: 1, prerrequisito_curso_id: null };
    expect(
      validarCursosRuta([
        { ...sst, prerrequisito_curso_id: 'ALT' },
        { curso_id: 'ALT', orden: 2, prerrequisito_curso_id: null },
      ]),
    ).toEqual(validacion(MENSAJE_PRERREQUISITO_INVALIDO, 'RN-RUT-04'));
    expect(
      validarCursosRuta([sst, { curso_id: 'ALT', orden: 2, prerrequisito_curso_id: 'LOTO' }]),
    ).toEqual(validacion(MENSAJE_PRERREQUISITO_INVALIDO, 'RN-RUT-04'));
    expect(
      validarCursosRuta([sst, { curso_id: 'ALT', orden: 2, prerrequisito_curso_id: 'SST' }]).ok,
    ).toBe(true);
  });
});

describe('08 · máquina de ruta.estado (P-111 #210)', () => {
  it('borrador → activa, activa → archivada y archivada → activa', () => {
    expect(transicionRuta('borrador', 'activa', 2)).toEqual({ ok: true, valor: 'activa' });
    expect(transicionRuta('activa', 'archivada', 2)).toEqual({ ok: true, valor: 'archivada' });
    expect(transicionRuta('archivada', 'activa', 2)).toEqual({ ok: true, valor: 'activa' });
    expect(transicionRuta('activa', 'activa', 2).ok).toBe(true);
  });

  it('cualquier otra transición responde 409 TRANSICION_INVALIDA', () => {
    for (const [de, a] of [
      ['activa', 'borrador'],
      ['archivada', 'borrador'],
      ['borrador', 'archivada'],
    ] as const) {
      expect(transicionRuta(de, a, 2)).toEqual({
        ok: false,
        error: {
          regla: 'RN-RUT-01',
          codigo: 'TRANSICION_INVALIDA',
          mensaje: MENSAJES_RUTA.transicionInvalida,
        },
      });
    }
  });

  it('RN-RUT-01: no se activa sin cursos', () => {
    expect(transicionRuta('borrador', 'activa', 0)).toEqual(validacion(MENSAJES_RUTA.sinCursos));
  });

  it('CP-RUT-09: solo una ruta activa se asigna (409 «Activa la ruta antes de asignarla.»)', () => {
    expect(validarRutaAsignable('activa').ok).toBe(true);
    for (const estado of ['borrador', 'archivada'] as const) {
      expect(validarRutaAsignable(estado)).toEqual({
        ok: false,
        error: {
          regla: 'RN-RUT-01',
          codigo: 'CONFLICTO',
          mensaje: 'Activa la ruta antes de asignarla.',
        },
      });
    }
  });
});

describe('RN-RUT-02 · fecha límite y a quién alcanza la asignación (P-110 #209)', () => {
  it('CP-RUT-07: 05/01/2027 con 30 días vence el 04/02/2027; sin plazo, sin fecha límite', () => {
    // 05/01/2027 a las 09:00 de Lima.
    const dia = new Date('2027-01-05T14:00:00Z');
    expect(fechaLimiteRuta(dia, 30)?.toISOString().slice(0, 10)).toBe('2027-02-04');
    expect(fechaLimiteRuta(dia, null)).toBeNull();
  });

  it('P-143: el día de creación se cuenta en Lima (las 23:30 del 05/01 en Lima ya es 06/01 en UTC)', () => {
    const noche = new Date('2027-01-06T04:30:00Z');
    expect(fechaLimiteRuta(noche, 30)?.toISOString().slice(0, 10)).toBe('2027-02-04');
  });

  it('CP-RUT-05: la asignación alcanza por puesto, área, sede o persona', () => {
    const juan = { id: 'u1', puesto_id: 'p1', area_id: 'a1', sede_id: 's1' };
    expect(asignacionAlcanza({ tipo: 'puesto', objetivo_id: 'p1' }, juan)).toBe(true);
    expect(asignacionAlcanza({ tipo: 'area', objetivo_id: 'a1' }, juan)).toBe(true);
    expect(asignacionAlcanza({ tipo: 'sede', objetivo_id: 's1' }, juan)).toBe(true);
    expect(asignacionAlcanza({ tipo: 'usuario', objetivo_id: 'u1' }, juan)).toBe(true);
    expect(asignacionAlcanza({ tipo: 'puesto', objetivo_id: 'p2' }, juan)).toBe(false);
    expect(asignacionAlcanza({ tipo: 'area', objetivo_id: 'a1' }, { ...juan, area_id: null })).toBe(
      false,
    );
  });
});

describe('RN-RUT-04 · texto del candado con varios prerrequisitos (P-143 #276)', () => {
  it('une los títulos con coma y el último con «y»', () => {
    expect(mensajePrimeroApruebaVarios(['SST'])).toBe('Primero aprueba SST.');
    expect(mensajePrimeroApruebaVarios(['SST', 'EPP'])).toBe('Primero aprueba SST y EPP.');
    expect(mensajePrimeroApruebaVarios(['A', 'B', 'C'])).toBe('Primero aprueba A, B y C.');
  });
});
