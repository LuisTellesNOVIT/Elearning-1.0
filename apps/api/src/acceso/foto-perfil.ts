import type { Logger } from '@nestjs/common';
import {
  type AlmacenArchivos,
  validarClave,
  VIGENCIA_URL_SEGUNDOS,
} from '../infraestructura/archivos/almacen-archivos.js';

/**
 * Foto de perfil (P-185 #464; T-89 #465). `usuario.foto_url` guarda la clave del archivo en el
 * almacenamiento privado, nunca una URL. Cada respuesta que la muestra (GET /me, Comunidades y «Ver
 * perfil» del admin) pide una URL firmada nueva de 15 minutos con `urlFotoUsuario`. La ven solo la
 * misma empresa y quienes la administran (RN-SEG-08): cada respuesta ya está limitada a ese alcance.
 */

/** Carpeta de las fotos de una persona en el almacenamiento privado. */
export const prefijoFoto = (u: { id: string; empresa_id: string | null }): string =>
  u.empresa_id === null
    ? `usuarios/${u.id}/foto/`
    : `empresas/${u.empresa_id}/usuarios/${u.id}/foto/`;

/**
 * URL firmada de 15 minutos de la foto, o `null` sin foto. Si la clave no es válida o el
 * almacenamiento falla tampoco se entrega: se ven las iniciales y la respuesta no se cae.
 */
export async function urlFotoUsuario(
  almacen: AlmacenArchivos,
  clave: string | null,
  registro?: Logger,
): Promise<string | null> {
  if (clave === null || clave === '') return null;
  try {
    validarClave(clave);
    return await almacen.urlFirmada(clave, VIGENCIA_URL_SEGUNDOS);
  } catch (error) {
    registro?.warn(`No se pudo firmar la foto de perfil: ${String(error)}`);
    return null;
  }
}

/** Firma las fotos de varias personas a la vez (Comunidades, ranking). */
export async function urlsFotos(
  almacen: AlmacenArchivos,
  filas: readonly { id: string; foto_url: string | null }[],
  registro?: Logger,
): Promise<Map<string, string | null>> {
  const unicas = new Map<string, string | null>();
  for (const f of filas) unicas.set(f.id, f.foto_url);
  const firmadas = await Promise.all(
    [...unicas].map(
      async ([id, clave]) => [id, await urlFotoUsuario(almacen, clave, registro)] as const,
    ),
  );
  return new Map(firmadas);
}
