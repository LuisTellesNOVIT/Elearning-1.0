/** Proveedores de `sso_proveedor` (05-enums-y-catalogos.md). */
export const PROVEEDORES_SSO = ['microsoft', 'google'] as const;
export type ProveedorSso = (typeof PROVEEDORES_SSO)[number];

export const NOMBRE_PROVEEDOR: Readonly<Record<ProveedorSso, string>> = {
  microsoft: 'Microsoft',
  google: 'Google',
};

/** `conexion_sso.dominio_permitido` es VARCHAR(120) (03-modelo-de-datos.md, 4.14). */
export const LARGO_MAXIMO_DOMINIO = 120;

export const MENSAJE_DOMINIO_INVALIDO = 'Ingresa un dominio válido, por ejemplo andina.pe.';

/** RN-SEG-10: mensaje y estado del rechazo del SSO. */
export const MENSAJE_CUENTA_NO_REGISTRADA = 'Tu cuenta no está registrada en esta empresa.';

// Etiquetas de 1 a 63 letras, dígitos o guiones (sin guion al inicio ni al final), al menos dos
// etiquetas y la última solo con letras: andina.pe, planta.andina.com.pe.
const ETIQUETA = '(?!-)[a-z0-9-]{1,63}(?<!-)';
const PATRON_DOMINIO = new RegExp(`^(?:${ETIQUETA}\\.)+[a-z]{2,63}$`);

export function esProveedorSso(valor: unknown): valor is ProveedorSso {
  return typeof valor === 'string' && (PROVEEDORES_SSO as readonly string[]).includes(valor);
}

/** Minúsculas, sin espacios y sin la «@» inicial que a veces se escribe (@andina.pe). */
export function normalizarDominio(valor: string): string {
  return valor.trim().toLowerCase().replace(/^@/, '');
}

export function esDominioValido(valor: string): boolean {
  return valor.length <= LARGO_MAXIMO_DOMINIO && PATRON_DOMINIO.test(valor);
}

/**
 * Dominio del correo, en minúscula, para compararlo exacto con dominio_permitido (RN-SEG-10,
 * P-70 #132): andina.pe no acepta planta.andina.pe. Null si no es un correo.
 */
export function dominioDelCorreo(correo: string): string | null {
  const arroba = correo.lastIndexOf('@');
  if (arroba <= 0 || arroba === correo.length - 1) return null;
  const dominio = normalizarDominio(correo.slice(arroba + 1));
  return esDominioValido(dominio) ? dominio : null;
}
