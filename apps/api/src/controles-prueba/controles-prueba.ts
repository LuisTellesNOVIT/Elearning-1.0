import { type Configuracion, MENSAJE_CONTROLES_PRUEBA } from '../configuracion/configuracion.js';

/**
 * T-55 (#374): el reloj, la cola y los proveedores controlables solo existen en la e2e y la CI. La
 * configuración ya se niega a arrancar con CONTROLES_PRUEBA=1 fuera de APP_ENTORNO=local o en
 * Vercel; `dist/api-controlada.js` además exige que esté en 1 y que lo arranque un proceso padre por
 * IPC (la e2e), así nunca queda expuesto por HTTP un control del reloj o de los proveedores.
 */
export function exigirControlesDePrueba(
  config: Pick<Configuracion, 'APP_ENTORNO' | 'CONTROLES_PRUEBA' | 'VERCEL'>,
  conCanalIpc: boolean,
): void {
  if (config.CONTROLES_PRUEBA !== '1') {
    throw new Error('La API controlada de la e2e exige CONTROLES_PRUEBA=1.');
  }
  if (config.APP_ENTORNO !== 'local' || config.VERCEL !== undefined) {
    throw new Error(MENSAJE_CONTROLES_PRUEBA);
  }
  if (!conCanalIpc) {
    throw new Error(
      'La API controlada de la e2e solo la arranca la e2e (child_process.fork, con canal IPC).',
    );
  }
}
