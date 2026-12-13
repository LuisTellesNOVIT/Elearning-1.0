import { exito, fallo, type Resultado } from '../resultado.js';

export const MENSAJE_CELULAR_INVALIDO = 'Ingresa un celular de 9 dígitos que empiece con 9.';

/**
 * RN-USR-04 · Formato del celular peruano: 9 dígitos que empiezan con 9.
 * Devuelve el número normalizado como se guarda: `+519XXXXXXXX`.
 *
 * La obligatoriedad (cuando el usuario no tiene correo) se evalúa en `validarContacto`.
 */
export function normalizarCelular(celular: string): Resultado<string> {
  if (!/^9\d{8}$/.test(celular)) {
    return fallo({ regla: 'RN-USR-04', codigo: 'VALIDACION', mensaje: MENSAJE_CELULAR_INVALIDO });
  }
  return exito(`+51${celular}`);
}

/** Muestra el celular guardado (`+519XXXXXXXX`) como lo escribe la persona (`9XXXXXXXX`). */
export function celularLocal(guardado: string | null): string | null {
  if (guardado === null) return null;
  return guardado.startsWith('+51') ? guardado.slice(3) : guardado;
}
