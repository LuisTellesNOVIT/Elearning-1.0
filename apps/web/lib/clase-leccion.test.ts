import { afterEach, describe, expect, it } from 'vitest';
import {
  claseLeccion,
  esMuestra,
  pasosDelCurso,
  textoDeRuta,
  tituloEjercicio,
  tituloLimpio,
} from './clase-leccion';
import { ponerMarca } from './marca';

afterEach(() => {
  ponerMarca(null);
});

describe('T-125 · clase de cada lección', () => {
  it('sale del tipo; el caso práctico, del título', () => {
    const clase = (tipo: string, titulo = 'Tema') => claseLeccion({ tipo, titulo });
    expect(clase('video')).toBe('video');
    expect(clase('pdf')).toBe('lectura');
    expect(clase('texto', '[MUESTRA] Puntos clave: RCP')).toBe('lectura');
    expect(clase('texto', '[MUESTRA] Caso práctico: RCP')).toBe('caso');
    expect(clase('scorm')).toBe('interactivo');
    expect(clase('enlace', 'Caso práctico externo')).toBe('enlace');
  });

  it('quita «[MUESTRA]» y el tipo repetido, y conserva el resto', () => {
    expect(tituloLimpio('[MUESTRA] Video: Reanimación')).toBe('Reanimación');
    expect(tituloLimpio('Caso práctico: un corte en el taller')).toBe('Un corte en el taller');
    expect(tituloLimpio('[MUESTRA] Puntos clave: RCP')).toBe('Puntos clave: RCP');
    expect(esMuestra('[MUESTRA] X')).toBe(true);
    expect(esMuestra('X')).toBe(false);
  });
});

describe('T-173 · textos en la marca de salud', () => {
  it('la ruta va sin «[MUESTRA]» y el ejercicio busca un riesgo; en FeSeguros no cambian', () => {
    const [ruta, puntos] = [
      '[MUESTRA] Cuida tu ánimo',
      'Lección «Ejercicio: Encuentra el peligro»',
    ];
    expect([textoDeRuta(ruta), tituloEjercicio(puntos)]).toEqual([ruta, puntos]);
    ponerMarca('sanna');
    expect(textoDeRuta(ruta)).toBe('Cuida tu ánimo');
    expect(tituloEjercicio(puntos)).toBe('Lección «Ejercicio: Encuentra el riesgo»');
  });
});

describe('T-127 · pasos numerados', () => {
  it('sigue la cuenta entre partes y la evaluación es el último paso', () => {
    const pasos = pasosDelCurso([
      { lecciones: [{ id: 'a' }, { id: 'b' }] },
      { lecciones: [{ id: 'c' }] },
    ]);
    expect([...pasos.numero]).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);
    expect(pasos.evaluacion).toBe(4);
  });
});
