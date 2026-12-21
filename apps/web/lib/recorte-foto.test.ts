import { describe, expect, it } from 'vitest';
import { errorDeFoto, MENSAJE_FOTO_INVALIDA, recorteCentrado } from './recorte-foto';

describe('P-185 · foto de perfil en el navegador (CP-USR-28, CP-USR-29)', () => {
  it('CP-USR-29: solo JPG o PNG de hasta 5 MB', () => {
    expect(errorDeFoto({ type: 'image/jpeg', size: 1024 })).toBeNull();
    expect(errorDeFoto({ type: 'image/png', size: 5 * 1024 * 1024 })).toBeNull();
    expect(errorDeFoto({ type: 'image/gif', size: 1024 })).toBe(MENSAJE_FOTO_INVALIDA);
    expect(errorDeFoto({ type: 'image/png', size: 5 * 1024 * 1024 + 1 })).toBe(
      MENSAJE_FOTO_INVALIDA,
    );
    expect(errorDeFoto({ type: 'image/jpeg', size: 0 })).toBe(MENSAJE_FOTO_INVALIDA);
    expect(MENSAJE_FOTO_INVALIDA).toBe('La foto debe ser JPG o PNG de hasta 5 MB.');
  });

  it('CP-USR-28: recorta un cuadrado centrado del lado más corto, de hasta 512 px', () => {
    expect(recorteCentrado(1200, 800)).toEqual({ x: 200, y: 0, lado: 800, salida: 512 });
    expect(recorteCentrado(300, 500)).toEqual({ x: 0, y: 100, lado: 300, salida: 300 });
    expect(recorteCentrado(512, 512)).toEqual({ x: 0, y: 0, lado: 512, salida: 512 });
  });
});
