import { describe, expect, it } from 'vitest';
import { claseLeccion, esMuestra, tituloLimpio } from './clase-leccion';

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
