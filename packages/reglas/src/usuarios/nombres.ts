import { exito, fallo, type Resultado } from '../resultado.js';

/** RN-USR-02 · Regex de `06-reglas-de-negocio-y-validacion.md`. */
export const PATRON_NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]{2,80}$/;

/**
 * Los apellidos se guardan en VARCHAR(40) (03, tabla `usuario`): el largo máximo es 40 aunque la
 * regla diga 80. Anotado en la pregunta funcional de HU-A02 (#60).
 */
export const LARGO_MAXIMO_APELLIDO = 40;

/** No está en la especificación: propuesto en la pregunta funcional de HU-A02 (#60). */
export const MENSAJE_NOMBRE_INVALIDO =
  'Usa de 2 a 80 caracteres: solo letras, espacios, apóstrofe y guion.';
export const MENSAJE_APELLIDO_INVALIDO =
  'Usa de 2 a 40 caracteres: solo letras, espacios, apóstrofe y guion.';

/** Quita espacios de los extremos y deja un solo espacio entre palabras. */
const limpiar = (texto: string): string => texto.trim().replace(/\s+/g, ' ');

/** RN-USR-02 · Nombres: 2 a 80 caracteres, solo letras (con tildes y ñ), espacios, apóstrofe y guion. */
export function normalizarNombres(nombres: string): Resultado<string> {
  const limpio = limpiar(nombres);
  if (!PATRON_NOMBRE.test(limpio)) {
    return fallo({ regla: 'RN-USR-02', codigo: 'VALIDACION', mensaje: MENSAJE_NOMBRE_INVALIDO });
  }
  return exito(limpio);
}

/** RN-USR-02 · Apellido con el mismo patrón y largo máximo 40 (columna VARCHAR(40)). */
export function normalizarApellido(apellido: string): Resultado<string> {
  const limpio = limpiar(apellido);
  if (!PATRON_NOMBRE.test(limpio) || limpio.length > LARGO_MAXIMO_APELLIDO) {
    return fallo({ regla: 'RN-USR-02', codigo: 'VALIDACION', mensaje: MENSAJE_APELLIDO_INVALIDO });
  }
  return exito(limpio);
}
