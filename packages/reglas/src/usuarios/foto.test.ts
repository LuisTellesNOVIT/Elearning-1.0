import { describe, expect, it } from 'vitest';
import { LIMITE_FOTO_PERFIL_BYTES, MENSAJE_FOTO_INVALIDA, validarFotoPerfil } from './foto.js';

const png = (largo: number) => {
  const b = new Uint8Array(largo);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return b;
};
const jpg = (largo: number) => {
  const b = new Uint8Array(largo);
  b.set([0xff, 0xd8, 0xff]);
  return b;
};

describe('P-185 · foto de perfil (CP-USR-28, CP-USR-29)', () => {
  it('CP-USR-28: acepta JPG y PNG de hasta 5 MB por su contenido real', () => {
    expect(validarFotoPerfil(jpg(1024))).toEqual({ ok: true, valor: 'image/jpeg' });
    expect(validarFotoPerfil(png(LIMITE_FOTO_PERFIL_BYTES))).toEqual({
      ok: true,
      valor: 'image/png',
    });
  });

  it('CP-USR-29: otro tipo, vacía o de más de 5 MB → VALIDACION con el mensaje de P-185', () => {
    const error = {
      ok: false,
      error: { regla: 'P-185', codigo: 'VALIDACION', mensaje: MENSAJE_FOTO_INVALIDA },
    };
    expect(validarFotoPerfil(new TextEncoder().encode('GIF89a…'))).toEqual(error);
    expect(validarFotoPerfil(new Uint8Array())).toEqual(error);
    expect(validarFotoPerfil(jpg(LIMITE_FOTO_PERFIL_BYTES + 1))).toEqual(error);
    expect(MENSAJE_FOTO_INVALIDA).toBe('La foto debe ser JPG o PNG de hasta 5 MB.');
  });
});
