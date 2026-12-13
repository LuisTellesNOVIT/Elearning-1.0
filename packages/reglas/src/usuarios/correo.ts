import { exito, fallo, type Resultado } from '../resultado.js';
import { MENSAJE_CELULAR_INVALIDO, normalizarCelular } from './celular.js';

export const MENSAJE_CORREO_INVALIDO = 'Ingresa un correo válido.';
/** RN-USR-03, RN-ACT-05 (decisión #117): alta de una cuenta con contraseña. */
export const MENSAJE_CORREO_LIMITE = 'Este correo ya está en 2 cuentas. Usa otro correo.';
/**
 * Correo repetido dentro de la empresa entre cuentas con contraseña (decisión #116). La especificación
 * no fija el mensaje: propuesto en la pregunta funcional de HU-A02 (#60).
 */
export const MENSAJE_CORREO_DUPLICADO = 'Ya existe un usuario con ese correo en la empresa.';

/** RN-ACT-05, decisión #117: un correo puede estar como máximo en 2 cuentas de la plataforma. */
export const MAXIMO_CUENTAS_POR_CORREO = 2;

/** Largo de la columna usuario.email (VARCHAR(120)). */
export const LARGO_MAXIMO_CORREO = 120;

/**
 * Forma práctica de RFC 5322 (dirección «addr-spec» sin comentarios ni comillas): parte local con
 * los caracteres permitidos sin puntos al inicio, al final ni seguidos, y un dominio con al menos
 * un punto y etiquetas de letras, números y guiones.
 */
const PATRON_CORREO =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/;

/** RN-USR-03 · Formato del correo; se guarda en minúscula. */
export function normalizarCorreo(correo: string): Resultado<string> {
  const limpio = correo.trim().toLowerCase();
  if (limpio.length > LARGO_MAXIMO_CORREO || !PATRON_CORREO.test(limpio)) {
    return fallo({ regla: 'RN-USR-03', codigo: 'VALIDACION', mensaje: MENSAJE_CORREO_INVALIDO });
  }
  return exito(limpio);
}

/** Niveles de puesto (05, enum `puesto_nivel`). */
export const NIVELES_PUESTO = ['operativo', 'supervision', 'jefatura', 'gerencia'] as const;
export type NivelPuesto = (typeof NIVELES_PUESTO)[number];

/** Roles que se asignan dentro de una empresa (decisión #100). */
export const ROLES_DE_EMPRESA = ['trabajador', 'supervisor', 'admin_empresa'] as const;
export type RolDeEmpresa = (typeof ROLES_DE_EMPRESA)[number];

/**
 * RN-USR-03 · El correo es obligatorio para supervisión, jefatura, gerencia y administradores; el
 * nivel lo da el puesto y el rol supervisor o admin_empresa también lo exige.
 */
export function correoObligatorio(nivel: NivelPuesto, roles: readonly string[]): boolean {
  return nivel !== 'operativo' || roles.includes('supervisor') || roles.includes('admin_empresa');
}

export interface ContactoValidado {
  email: string | null;
  celular: string | null;
}

export interface ErrorDeContacto {
  campo: 'email' | 'celular';
  regla: string;
  mensaje: string;
}

/**
 * RN-USR-03 y RN-USR-04 en el alta manual y por Excel: formato del correo y del celular, correo
 * obligatorio según el nivel y los roles, y celular obligatorio si no hay correo. Un valor vacío
 * cuenta como ausente. Devuelve todos los errores a la vez, para mostrarlos por campo.
 */
export function validarContacto(entrada: {
  email: string | null | undefined;
  celular: string | null | undefined;
  nivel: NivelPuesto;
  roles: readonly string[];
}): Resultado<ContactoValidado> & { errores: ErrorDeContacto[] } {
  const errores: ErrorDeContacto[] = [];
  const correoTexto = (entrada.email ?? '').trim();
  const celularTexto = (entrada.celular ?? '').trim();
  let email: string | null = null;
  let celular: string | null = null;

  if (correoTexto !== '') {
    const r = normalizarCorreo(correoTexto);
    if (r.ok) email = r.valor;
    else errores.push({ campo: 'email', regla: 'RN-USR-03', mensaje: r.error.mensaje });
  } else if (correoObligatorio(entrada.nivel, entrada.roles)) {
    errores.push({ campo: 'email', regla: 'RN-USR-03', mensaje: MENSAJE_CORREO_INVALIDO });
  }

  if (celularTexto !== '') {
    const r = normalizarCelular(celularTexto);
    if (r.ok) celular = r.valor;
    else errores.push({ campo: 'celular', regla: 'RN-USR-04', mensaje: r.error.mensaje });
  } else if (correoTexto === '') {
    errores.push({ campo: 'celular', regla: 'RN-USR-04', mensaje: MENSAJE_CELULAR_INVALIDO });
  }

  const [primero] = errores;
  if (primero !== undefined) {
    return {
      ...fallo({ regla: primero.regla, codigo: 'VALIDACION', mensaje: primero.mensaje }),
      errores,
    };
  }
  return { ...exito({ email, celular }), errores };
}
