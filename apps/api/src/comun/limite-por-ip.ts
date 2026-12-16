/**
 * Límite de peticiones por IP con ventana deslizante en memoria del proceso. Lo usan las rutas
 * públicas sin sesión: la verificación de certificados (RN-CER-03, decisión #27) y la encuesta por
 * enlace (RN-ENC-06, P-148 #294).
 *
 * El modelo de datos no tiene una tabla de límites. En Vercel cada instancia de la función lleva su
 * propia cuenta, así que el límite es por IP y por instancia; con la migración a AWS (#98) la cuenta
 * pasa a Redis detrás de esta misma clase.
 */
export class LimitePorIp {
  /** Tope de IPs recordadas, para que una lluvia de IPs no agote la memoria. */
  private static readonly MAXIMO_IPS = 50_000;

  private readonly consultas = new Map<string, number[]>();

  constructor(
    private readonly maximo: number,
    private readonly ventanaMs: number,
    private readonly reloj: () => number = Date.now,
  ) {}

  /**
   * Registra la consulta y dice si se admite. Devuelve los segundos que faltan para liberar un cupo
   * cuando no se admite.
   */
  registrar(ip: string): { admitida: true } | { admitida: false; esperaSegundos: number } {
    const ahora = this.reloj();
    const desde = ahora - this.ventanaMs;
    const previas = (this.consultas.get(ip) ?? []).filter((t) => t > desde);
    if (previas.length >= this.maximo) {
      this.consultas.set(ip, previas);
      const libre = (previas[0] as number) + this.ventanaMs;
      return { admitida: false, esperaSegundos: Math.max(1, Math.ceil((libre - ahora) / 1000)) };
    }
    previas.push(ahora);
    this.consultas.delete(ip);
    this.consultas.set(ip, previas);
    if (this.consultas.size > LimitePorIp.MAXIMO_IPS) this.depurar(desde);
    return { admitida: true };
  }

  /**
   * Dice si una consulta más se admitiría, sin registrarla. Para los límites que solo cuentan lo
   * que se aceptó (p. ej. los leads creados, RN-LEA-01): se consulta antes y se registra después.
   */
  disponible(ip: string): { admitida: true } | { admitida: false; esperaSegundos: number } {
    const ahora = this.reloj();
    const previas = (this.consultas.get(ip) ?? []).filter((t) => t > ahora - this.ventanaMs);
    if (previas.length < this.maximo) return { admitida: true };
    const libre = (previas[0] as number) + this.ventanaMs;
    return { admitida: false, esperaSegundos: Math.max(1, Math.ceil((libre - ahora) / 1000)) };
  }

  private depurar(desde: number): void {
    for (const [ip, tiempos] of this.consultas) {
      if (tiempos.every((t) => t <= desde)) this.consultas.delete(ip);
    }
    // Si todas siguen activas, se olvidan las más antiguas (el Map conserva el orden de inserción).
    for (const ip of this.consultas.keys()) {
      if (this.consultas.size <= LimitePorIp.MAXIMO_IPS) break;
      this.consultas.delete(ip);
    }
  }
}
