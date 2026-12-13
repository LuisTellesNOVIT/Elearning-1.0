/**
 * RN-CER-03 (decisión #27): GET /verificar/{codigo} admite 30 consultas por minuto por IP; desde la
 * 31 responde 429 LIMITE. Ventana deslizante de 60 segundos en memoria del proceso.
 *
 * El modelo de datos no tiene una tabla de límites. En Vercel cada instancia de la función lleva su
 * propia cuenta, así que el límite es por IP y por instancia; con la migración a AWS (#98) la cuenta
 * pasa a Redis detrás de esta misma clase.
 */
export class LimiteVerificacion {
  /** Consultas por minuto por IP. */
  static readonly MAXIMO = 30;
  static readonly VENTANA_MS = 60_000;
  /** Tope de IPs recordadas, para que una lluvia de IPs no agote la memoria. */
  private static readonly MAXIMO_IPS = 50_000;

  private readonly consultas = new Map<string, number[]>();

  constructor(private readonly reloj: () => number = Date.now) {}

  /**
   * Registra la consulta y dice si se admite. Devuelve los segundos que faltan para liberar un cupo
   * cuando no se admite.
   */
  registrar(ip: string): { admitida: true } | { admitida: false; esperaSegundos: number } {
    const ahora = this.reloj();
    const desde = ahora - LimiteVerificacion.VENTANA_MS;
    const previas = (this.consultas.get(ip) ?? []).filter((t) => t > desde);
    if (previas.length >= LimiteVerificacion.MAXIMO) {
      this.consultas.set(ip, previas);
      const libre = (previas[0] as number) + LimiteVerificacion.VENTANA_MS;
      return { admitida: false, esperaSegundos: Math.max(1, Math.ceil((libre - ahora) / 1000)) };
    }
    previas.push(ahora);
    this.consultas.delete(ip);
    this.consultas.set(ip, previas);
    if (this.consultas.size > LimiteVerificacion.MAXIMO_IPS) this.depurar(desde);
    return { admitida: true };
  }

  private depurar(desde: number): void {
    for (const [ip, tiempos] of this.consultas) {
      if (tiempos.every((t) => t <= desde)) this.consultas.delete(ip);
    }
    // Si todas siguen activas, se olvidan las más antiguas (el Map conserva el orden de inserción).
    for (const ip of this.consultas.keys()) {
      if (this.consultas.size <= LimiteVerificacion.MAXIMO_IPS) break;
      this.consultas.delete(ip);
    }
  }
}
