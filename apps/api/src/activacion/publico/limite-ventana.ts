/**
 * Límite de pedidos en una ventana deslizante, en memoria del proceso (HU-T14 #77):
 * - RN-ACT-03: 10 búsquedas cada 10 minutos por IP y dispositivo.
 * - RN-ACT-03 y RN-ACT-07: el cuarto reenvío del enlace o el cuarto código de «Olvidé mi PIN» en
 *   una hora, también para un documento que no existe, para que la respuesta no revele si la cuenta
 *   existe (la cuenta que existe se cuenta además en la base).
 *
 * Como LimiteVerificacion (RN-CER-03), el modelo de datos no tiene una tabla de límites: en Vercel
 * cada instancia lleva su propia cuenta, y con la migración a AWS (#98) la cuenta pasa a Redis
 * detrás de esta misma clase.
 */
export class LimiteVentana {
  /** Tope de claves recordadas, para que una lluvia de claves no agote la memoria. */
  private static readonly MAXIMO_CLAVES = 50_000;

  private readonly pedidos = new Map<string, number[]>();

  constructor(
    private readonly maximo: number,
    private readonly ventanaMs: number,
    private readonly reloj: () => number = Date.now,
  ) {}

  /** Registra el pedido y dice si se admite; si no, los segundos que faltan para liberar un cupo. */
  registrar(clave: string): { admitido: true } | { admitido: false; esperaSegundos: number } {
    const ahora = this.reloj();
    const desde = ahora - this.ventanaMs;
    const previos = (this.pedidos.get(clave) ?? []).filter((t) => t > desde);
    if (previos.length >= this.maximo) {
      this.pedidos.set(clave, previos);
      const libre = (previos[0] as number) + this.ventanaMs;
      return { admitido: false, esperaSegundos: Math.max(1, Math.ceil((libre - ahora) / 1000)) };
    }
    previos.push(ahora);
    this.pedidos.delete(clave);
    this.pedidos.set(clave, previos);
    if (this.pedidos.size > LimiteVentana.MAXIMO_CLAVES) this.depurar(desde);
    return { admitido: true };
  }

  private depurar(desde: number): void {
    for (const [clave, tiempos] of this.pedidos) {
      if (tiempos.every((t) => t <= desde)) this.pedidos.delete(clave);
    }
    for (const clave of this.pedidos.keys()) {
      if (this.pedidos.size <= LimiteVentana.MAXIMO_CLAVES) break;
      this.pedidos.delete(clave);
    }
  }
}

/** Espera hasta completar `duracionMs` desde `inicio` (respuestas en tiempo constante, RN-ACT-03). */
export async function completarDuracion(inicio: number, duracionMs: number): Promise<void> {
  const resta = duracionMs - (Date.now() - inicio);
  if (resta > 0) await new Promise((r) => setTimeout(r, resta));
}
