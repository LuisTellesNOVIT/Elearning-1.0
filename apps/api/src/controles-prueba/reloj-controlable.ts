import type { RelojNotificaciones } from '../notificaciones/notificaciones.service.js';

/**
 * Reloj de las notificaciones que la e2e fija (T-55 #374, CP-NOT-01 y CP-NOT-02). Hasta que se fija
 * da la hora real; fijado, se queda en ese momento hasta que se fije otro (no avanza solo), así cada
 * paso decide la hora de Lima con la que se envía o se reintenta. Solo lo usa
 * `dist/api-controlada.js`, que no arranca fuera de APP_ENTORNO=local (controles-prueba.ts).
 */
export class RelojControlable implements RelojNotificaciones {
  private fijo: Date | null = null;

  ahora(): Date {
    return this.fijo === null ? new Date() : new Date(this.fijo.getTime());
  }

  fijar(momento: Date): void {
    if (Number.isNaN(momento.getTime())) throw new Error('El momento del reloj no es válido.');
    this.fijo = new Date(momento.getTime());
  }
}
