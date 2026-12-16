import type { RelojNotificaciones } from './notificaciones.service.js';

/**
 * Las tareas que se corren a mano con un momento fijo (`--ahora`, `--envios`) hacen avanzar el reloj
 * de las notificaciones desde ese momento, no desde la hora real (#338). Así lo que la corrida
 * manda decide RN-NOT-02 (de 21:00 a 07:00 de Lima los avisos esperan a las 07:00) con la hora de
 * la corrida: una tarea fijada a las 10:00 de Lima envía enseguida aunque se corra de noche, y una
 * fijada a las 22:00 deja el aviso esperando aunque se corra de día.
 */
export function relojDesde(
  reloj: RelojNotificaciones,
  momento: Date,
  real: () => number = Date.now,
): void {
  const desfase = momento.getTime() - real();
  if (desfase === 0) return;
  reloj.ahora = () => new Date(real() + desfase);
}

/** Lee un momento ISO 8601 de la línea de órdenes (`--ahora=…`); undefined si no viene. */
export function momentoDeArgumento(argv: readonly string[], nombre: string): Date | undefined {
  const prefijo = `--${nombre}=`;
  const argumento = argv.find((a) => a.startsWith(prefijo));
  if (argumento === undefined) return undefined;
  const momento = new Date(argumento.slice(prefijo.length));
  if (Number.isNaN(momento.getTime())) throw new Error(`--${nombre} debe ser una fecha ISO 8601.`);
  return momento;
}
