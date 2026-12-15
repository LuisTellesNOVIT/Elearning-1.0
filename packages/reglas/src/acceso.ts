/**
 * Reglas de acceso e inicio de sesión (HU-T01, #59). Fuente: `06-reglas-de-negocio-y-validacion.md`,
 * RN-SEG-01 a RN-SEG-09 y RN-SEG-13 a RN-SEG-14. Son funciones puras: las usan la API y la web.
 */
import type { RolSistema } from './permisos.js';
import { exito, fallo, type Resultado } from './resultado.js';

// ── Plazos y límites ─────────────────────────────────────────────────────────

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;

export const LIMITES_ACCESO = Object.freeze({
  /** RN-SEG-03: intentos fallidos seguidos antes del bloqueo. */
  intentosLogin: 5,
  /** RN-SEG-03 y RN-SEG-06: duración del bloqueo. */
  bloqueoMs: 15 * MINUTO,
  /** RN-SEG-05: vigencia del código 2FA. */
  codigo2faMs: 5 * MINUTO,
  /** RN-SEG-06: códigos incorrectos antes del bloqueo. */
  intentosCodigo: 3,
  /** RN-SEG-06: un reenvío cada 60 segundos. */
  reenvioCodigoMs: 60_000,
  /** RN-SEG-07: vigencia del dispositivo recordado. */
  dispositivoMs: 30 * DIA,
  /** RN-SEG-09: vigencia del token de acceso. */
  accesoMs: 15 * MINUTO,
  /** RN-SEG-09: vigencia del refresh rotativo. */
  refreshMs: 30 * DIA,
  /** RN-SEG-14: vigencia del enlace de recuperación (decisión #115). */
  recuperacionMs: 60 * MINUTO,
  /** RN-SEG-14: enlaces de recuperación por hora y cuenta (decisión #115). */
  recuperacionesPorHora: 3,
  /**
   * RN-SEG-09 (#143, B3): durante este tiempo, reusar un refresh recién rotado responde 401 sin
   * revocar las sesiones: son dos pestañas que refrescaron a la vez, no un refresh copiado. Pasado
   * el margen, reusarlo revoca todas las sesiones de la cuenta.
   */
  graciaRefreshMs: 30_000,
});

// ── Mensajes exactos de la especificación ────────────────────────────────────

export const MENSAJES_ACCESO = Object.freeze({
  /** RN-SEG-01 (401). */
  credencialesInvalidas: 'Usuario o contraseña incorrectos.',
  /** CP-SEG-02 y prototipo: validación del identificador en la web. */
  identificadorInvalido: 'Ingresa un correo válido o tu DNI de 8 dígitos.',
  /** RN-SEG-02 (422). */
  passwordDebil: 'La contraseña debe tener al menos 8 caracteres, con letras y números.',
  /** RN-SEG-03 y RN-SEG-06 (423). */
  bloqueado: 'Demasiados intentos. Vuelve a intentar en 15 minutos.',
  /** RN-SEG-05 (401). */
  codigoVencido: 'El código venció. Te enviamos uno nuevo.',
  /** RN-SEG-14 (202). */
  recuperacionEnviada:
    'Si los datos son correctos, te enviamos un enlace a tu correo. Revisa también Spam.',
  /** RN-SEG-13, enlace de recuperación (410). */
  enlaceRecuperacionVencido: 'Este enlace venció. Pide uno nuevo.',
  /** RN-USR-05 y RN-SEG-13, enlace de invitación vencido, usado o anulado (410, decisión #115). */
  enlaceInvitacionVencido: 'Este enlace venció. Pide a tu administrador que te lo reenvíe.',
  /** Pregunta #130, punto 1 (403). */
  debeCambiarPassword: 'Debes cambiar tu contraseña para continuar.',
  /** Pregunta #130, punto 2 (422). */
  passwordActualIncorrecta: 'La contraseña actual no es correcta.',
  /** RN-ORG-03 (403): la empresa de la cuenta está suspendida. */
  empresaSuspendida: 'Tu empresa no tiene acceso activo. Contacta a tu administrador.',
});

/** RN-SEG-06: «Código incorrecto. Te quedan N intentos.», tal cual la especificación. */
export function mensajeCodigoIncorrecto(restantes: number): string {
  return `Código incorrecto. Te quedan ${restantes} intentos.`;
}

// ── RN-SEG-01: identificador del login ───────────────────────────────────────

const PATRON_CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PATRON_DNI = /^\d{8}$/;
/** CE y pasaporte (decisión #39): letras y dígitos, hasta 12 (usuario.nro_documento). */
const PATRON_OTRO_DOCUMENTO = /^[A-Za-z0-9]{6,12}$/;

export type Identificador =
  | { tipo: 'correo'; valor: string }
  | { tipo: 'dni'; valor: string }
  | { tipo: 'documento'; valor: string };

/**
 * RN-SEG-01: el login acepta correo o documento. Solo dígitos y 8 de largo es DNI; con «@» es
 * correo (en minúscula); otro alfanumérico, o de 9 a 12 dígitos, es CE o pasaporte (decisión #39). La web solo ofrece
 * correo o DNI (CP-SEG-02); la API acepta también CE y pasaporte.
 */
export function clasificarIdentificador(entrada: string): Identificador | null {
  const valor = entrada.trim();
  if (valor.includes('@')) {
    return PATRON_CORREO.test(valor) && valor.length <= 120
      ? { tipo: 'correo', valor: valor.toLowerCase() }
      : null;
  }
  if (PATRON_DNI.test(valor)) return { tipo: 'dni', valor };
  // Solo dígitos y menos de 9 es un DNI mal escrito (CP-SEG-02). De 9 a 12 dígitos es un CE: los
  // CE del Perú suelen ser numéricos (CP-ACT-21, HU-T14 #77).
  if (/^\d+$/.test(valor) && valor.length < 9) return null;
  return PATRON_OTRO_DOCUMENTO.test(valor)
    ? { tipo: 'documento', valor: valor.toUpperCase() }
    : null;
}

/** CP-SEG-02: validación de la web antes de llamar a la API (correo o DNI de 8 dígitos). */
export function validarIdentificadorWeb(entrada: string): Resultado<Identificador> {
  const identificador = clasificarIdentificador(entrada);
  if (identificador === null || identificador.tipo === 'documento') {
    return fallo({
      regla: 'RN-SEG-01',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_ACCESO.identificadorInvalido,
    });
  }
  return exito(identificador);
}

// ── RN-SEG-02: contraseña ────────────────────────────────────────────────────

/**
 * RN-SEG-02: mínimo 8 caracteres, al menos una letra y un número, y distinta del documento. El
 * largo máximo (128) evita entradas enormes para argon2id.
 */
export function validarPassword(password: string, nroDocumento?: string | null): Resultado<string> {
  const falla = fallo<string>({
    regla: 'RN-SEG-02',
    codigo: 'VALIDACION',
    mensaje: MENSAJES_ACCESO.passwordDebil,
  });
  if (password.length < 8 || password.length > 128) return falla;
  if (!/\p{L}/u.test(password) || !/\p{Nd}/u.test(password)) return falla;
  if (
    nroDocumento !== undefined &&
    nroDocumento !== null &&
    password.trim().toLowerCase() === nroDocumento.trim().toLowerCase()
  ) {
    return falla;
  }
  return exito(password);
}

// ── RN-SEG-04: 2FA por rol ───────────────────────────────────────────────────

export type Canal2fa = 'correo' | 'whatsapp' | 'app';

/**
 * RN-SEG-04: canal del 2FA que exige la cuenta, o null si no lo exige. Superadmin con app
 * autenticadora (decisión #7); admin_aseguradora, admin_empresa y supervisor por correo (en la
 * etapa 0 solo correo, decisión #3; también el autoactivado con esos roles, decisión #110). El
 * 2FA opcional del trabajador no tiene dónde activarse aún: queda apagado (pregunta #130, punto 7).
 */
export function canal2faRequerido(roles: readonly RolSistema[]): Canal2fa | null {
  if (roles.includes('superadmin')) return 'app';
  if (roles.some((r) => r === 'admin_aseguradora' || r === 'admin_empresa' || r === 'supervisor')) {
    return 'correo';
  }
  return null;
}

// ── RN-SEG-03: bloqueo ───────────────────────────────────────────────────────

/** RN-SEG-03: ¿la cuenta sigue bloqueada en `ahora`? */
export function estaBloqueada(bloqueadoHasta: Date | null, ahora: Date): boolean {
  return bloqueadoHasta !== null && bloqueadoHasta.getTime() > ahora.getTime();
}

/** RN-SEG-03: resultado de un intento fallido más. */
export function registrarIntentoFallido(
  intentosPrevios: number,
  ahora: Date,
): { intentos: number; bloqueadoHasta: Date | null } {
  const intentos = intentosPrevios + 1;
  if (intentos >= LIMITES_ACCESO.intentosLogin) {
    return { intentos, bloqueadoHasta: new Date(ahora.getTime() + LIMITES_ACCESO.bloqueoMs) };
  }
  return { intentos, bloqueadoHasta: null };
}
