import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * RN-ACT-03: nombre enmascarado antes de verificar la identidad: el primer nombre en mayúsculas y la
 * inicial de los demás nombres y apellidos («Juan Alberto Quispe Mamani» → «JUAN A. Q. M.»). La
 * función enmascarar_nombre de la migración de la etapa 3 sigue la misma regla.
 */
export function enmascararNombre(
  nombres: string,
  apellidoPaterno: string,
  apellidoMaterno: string | null = null,
): string {
  const partes = [nombres, apellidoPaterno, apellidoMaterno ?? '']
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter((p) => p !== '');
  return partes
    .map((p, i) =>
      i === 0 ? p.toLocaleUpperCase('es-PE') : `${p[0]?.toLocaleUpperCase('es-PE')}.`,
    )
    .join(' ');
}

/**
 * RN-ACT-04: el apellido para comparar, sin tildes, mayúsculas ni espacios dobles. Como el
 * sin_tildes (unaccent) de la base, la ñ queda como n.
 */
export function apellidoComparable(apellido: string): string {
  return apellido
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es-PE');
}

/**
 * RN-ACT-04: ¿el apellido escrito es el segundo apellido del trabajador (o el primero, si no tiene
 * segundo)?
 */
export function apellidoCoincide(
  escrito: string,
  trabajador: { apellido_paterno: string; apellido_materno: string | null },
): boolean {
  const materno = trabajador.apellido_materno?.trim() ?? '';
  const esperado = materno === '' ? trabajador.apellido_paterno : materno;
  return apellidoComparable(escrito) === apellidoComparable(esperado);
}

export const INTENTOS_IDENTIDAD = 3;
export const MINUTOS_BLOQUEO_IDENTIDAD = 30;

/** RN-ACT-04: mensaje con los intentos que quedan. */
export const mensajeApellidoNoCoincide = (quedan: number): string =>
  `El apellido no coincide. Te quedan ${quedan} intentos.`;

/** RN-ACT-07: mensaje del PIN trivial (422 VALIDACION). */
export const MENSAJE_PIN_TRIVIAL = 'Ese PIN es muy fácil de adivinar. Elige otro.';

export type MotivoPinInvalido = 'formato' | 'repetido' | 'secuencia' | 'documento';

const SECUENCIAS = '0123456789';

/**
 * RN-ACT-07: el PIN tiene 6 dígitos, no todos iguales, no es una secuencia (123456, 654321) y no
 * contiene 4 dígitos seguidos del documento (CP-ACT-08: 578123 con el DNI 45781236). El hash
 * argon2id lo hace quien guarda. La especificación da un solo mensaje para todos los casos.
 */
export function validarPin(
  pin: string,
  nroDocumento: string,
): Resultado<string> & { motivo?: MotivoPinInvalido } {
  const error = (motivo: MotivoPinInvalido) => ({
    ...fallo<string>({ regla: 'RN-ACT-07', codigo: 'VALIDACION', mensaje: MENSAJE_PIN_TRIVIAL }),
    motivo,
  });
  if (!/^\d{6}$/.test(pin)) return error('formato');
  if (/^(\d)\1{5}$/.test(pin)) return error('repetido');
  const invertidas = '9876543210';
  if (SECUENCIAS.includes(pin) || invertidas.includes(pin)) return error('secuencia');
  const documento = nroDocumento.replace(/\D/g, '');
  for (let i = 0; i + 4 <= documento.length; i++) {
    if (pin.includes(documento.slice(i, i + 4))) return error('documento');
  }
  return exito(pin);
}
