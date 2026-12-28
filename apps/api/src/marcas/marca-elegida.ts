import { HttpStatus } from '@nestjs/common';
import type { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import type { MarcaElegida, SolicitudConSesion } from '../seguridad/sesion.js';

/**
 * T-173 (#626) · Compañía con la que trabaja el superadmin. Ve todas, pero de una en una: la consola
 * manda la clave en `X-Marca` y los datos de dos aseguradoras nunca se mezclan (RN-ORG-02).
 */
export const CABECERA_MARCA = 'x-marca';
export const MENSAJE_ELEGIR_MARCA = 'Elige la compañía con la que vas a trabajar.';

export const elegirMarca = (codigo: string): ErrorApi =>
  new ErrorApi('VALIDACION', MENSAJE_ELEGIR_MARCA, HttpStatus.UNPROCESSABLE_ENTITY, [
    { campo: 'marca', codigo, mensaje: MENSAJE_ELEGIR_MARCA },
  ]);

/** Rutas de cursos: uno general lo usan empresas de varias compañías, así que su ficha las mezcla. */
const DE_VARIAS = /^\/v1\/(?:gestion\/cursos|cursos|evaluaciones|bancos)\//;

/** ¿La lectura es de un solo registro o de una sola empresa? Esas no pueden mezclar compañías. */
function esDeUnaSola(solicitud: SolicitudConSesion): boolean {
  if (typeof solicitud.query.empresa_id === 'string') return true;
  const cuerpo = solicitud.body as { empresa_id?: unknown } | undefined;
  if (typeof cuerpo?.empresa_id === 'string') return true;
  return Object.keys(solicitud.params).length > 0 && !DE_VARIAS.test(solicitud.path);
}

/**
 * La compañía de la solicitud. Con `X-Marca`, la pedida (422 si no existe o no está activa). Sin ella,
 * la única activa; si hay varias, los listados y los totales responden 422 en vez de una mezcla.
 */
export async function marcaDeSolicitud(
  bd: BaseDatos,
  solicitud: SolicitudConSesion,
  ruta: { comun: boolean; soloLee: boolean },
): Promise<MarcaElegida | undefined> {
  const pedida = solicitud.headers[CABECERA_MARCA];
  const lee = solicitud.method === 'GET' || ruta.soloLee;
  if (pedida === undefined && (ruta.comun || !lee || !bd.configurada)) return undefined;
  const activas = await bd.conSistema((tx) =>
    tx.aseguradora.findMany({
      where: { estado: 'activa', ...(typeof pedida === 'string' ? { clave: pedida } : {}) },
      select: { id: true, clave: true, tipo: true },
      take: 2,
    }),
  );
  if (pedida !== undefined) {
    if (activas[0] === undefined) throw elegirMarca('RN-ORG-02');
    return activas[0];
  }
  if (activas.length <= 1) return activas[0];
  if (esDeUnaSola(solicitud)) return undefined;
  throw elegirMarca('requerido');
}
