import { tipoImagen } from '../comunidades/publicaciones.js';
import { exito, fallo, type Resultado } from '../resultado.js';

/** Foto de perfil (P-185 #464): JPG o PNG de hasta 5 MB, como las fotos de Comunidades (P-132). */
export const LIMITE_FOTO_PERFIL_BYTES = 5 * 1024 * 1024;

export const MENSAJE_FOTO_INVALIDA = 'La foto debe ser JPG o PNG de hasta 5 MB.';

/** P-185: tipo real de la foto por sus primeros bytes (no la extensión) y tamaño. */
export function validarFotoPerfil(bytes: Uint8Array): Resultado<'image/jpeg' | 'image/png'> {
  const tipo = tipoImagen(bytes);
  if (tipo === null || bytes.length === 0 || bytes.length > LIMITE_FOTO_PERFIL_BYTES) {
    return fallo({ regla: 'P-185', codigo: 'VALIDACION', mensaje: MENSAJE_FOTO_INVALIDA });
  }
  return exito(tipo);
}
