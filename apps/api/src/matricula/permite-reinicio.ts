import type { Configuracion } from '../configuracion/configuracion.js';

/** RN-PRO-11: «Volver a empezar (solo pruebas)», nunca en producción. */
export const permiteReinicioPrueba = (config: Pick<Configuracion, 'APP_ENTORNO'>): boolean =>
  config.APP_ENTORNO !== 'produccion';
