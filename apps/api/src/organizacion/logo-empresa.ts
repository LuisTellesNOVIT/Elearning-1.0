import type { Logger } from '@nestjs/common';
import {
  type AlmacenArchivos,
  validarClave,
  VIGENCIA_URL_SEGUNDOS,
} from '../infraestructura/archivos/almacen-archivos.js';

/**
 * Logo de la empresa (RN-ORG-07, P-117 #216). `empresa.logo_url` guarda la clave del archivo en el
 * almacenamiento privado, nunca una URL pública. Cada respuesta que lo necesita (GET /me,
 * GET /empresas/{id} y, con HU-T14 #77, GET /public/activacion/{codigo}, el kit y el afiche) pide
 * una URL firmada nueva de 15 minutos con `urlLogoEmpresa`.
 */

/** Carpeta de los logos de una empresa: solo las claves que empiezan así se aceptan como logo. */
export const prefijoLogo = (empresaId: string): string => `empresas/${empresaId}/logo/`;

/** ¿La clave es un logo subido con POST /recursos/subidas (tipo logo)? */
export const esClaveLogo = (clave: string): boolean =>
  /^empresas\/[0-9a-f-]{36}\/logo\/[^/]+$/i.test(clave);

/**
 * URL firmada de 15 minutos del logo, o `null` sin logo. Un valor que no es una clave del
 * almacenamiento (una URL o una ruta de datos antiguos) no se entrega: el portal muestra solo el
 * logo de la aseguradora. Si el almacenamiento falla, tampoco: el logo no debe tumbar la sesión.
 */
export async function urlLogoEmpresa(
  almacen: AlmacenArchivos,
  clave: string | null,
  registro?: Logger,
): Promise<string | null> {
  if (clave === null || clave === '' || clave.startsWith('/') || clave.includes(':')) return null;
  try {
    validarClave(clave);
    return await almacen.urlFirmada(clave, VIGENCIA_URL_SEGUNDOS);
  } catch (error) {
    registro?.warn(`No se pudo firmar el logo de la empresa: ${String(error)}`);
    return null;
  }
}
