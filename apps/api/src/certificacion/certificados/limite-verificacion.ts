import { LimitePorIp } from '../../comun/limite-por-ip.js';

/**
 * RN-CER-03 (decisión #27): GET /verificar/{codigo} admite 30 consultas por minuto por IP; desde la
 * 31 responde 429 LIMITE. Ventana deslizante de 60 segundos en memoria del proceso (LimitePorIp).
 */
export class LimiteVerificacion extends LimitePorIp {
  /** Consultas por minuto por IP. */
  static readonly MAXIMO = 30;
  static readonly VENTANA_MS = 60_000;

  constructor(reloj: () => number = Date.now) {
    super(LimiteVerificacion.MAXIMO, LimiteVerificacion.VENTANA_MS, reloj);
  }
}
