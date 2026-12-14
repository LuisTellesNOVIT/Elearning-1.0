/**
 * CP-PRO-24 (HU-T13 #86): sin red, «Cerrar sesión» borra las descargas del celular pero no puede
 * revocar la sesión en la API. Al volver la señal (en el login o al abrir un portal) se termina de
 * cerrar con POST /auth/logout, antes de que otra persona use la cookie de quien salió.
 */
import { hayCierrePendiente, quitarCierrePendiente, sinRed } from '../lib/descargas';
import { cerrarSesion } from '../lib/sesion';

/** true si había un cierre pendiente y se completó (la sesión anterior quedó cerrada). */
export async function completarCierrePendiente(): Promise<boolean> {
  if (!hayCierrePendiente() || sinRed()) return false;
  await cerrarSesion();
  quitarCierrePendiente();
  return true;
}
