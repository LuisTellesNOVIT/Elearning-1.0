/**
 * RN-ACT-02 (decisión #35): póliza vigente de una empresa, renovación continua y hueco entre pólizas.
 * Una sola implementación para el enlace público (HU-T14), el panel de la empresa (HU-A14), la
 * aseguradora (HU-S05), la API de Emifast (HU-E01) y el job de las 02:00.
 *
 * Las fechas son DATE: un `Date` a medianoche UTC, como las devuelve Prisma. «Hoy» es la fecha de
 * Lima (America/Lima): quien llama la convierte antes (`diaDeLima`).
 */

export interface PolizaParaVigencia {
  id: string;
  vigencia_desde: Date;
  vigencia_hasta: Date;
  /** Una anulada nunca está vigente. */
  estado: 'vigente' | 'vencida' | 'anulada';
}

const DIA_MS = 86_400_000;

/** Número de día UTC de una fecha (ignora la hora). */
export const diaUtc = (f: Date): number =>
  Math.floor(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate()) / DIA_MS);

/** Fecha de Lima (UTC−5, sin horario de verano) de un instante, a medianoche UTC. */
export function diaDeLima(instante: Date): Date {
  const lima = new Date(instante.getTime() - 5 * 3_600_000);
  return new Date(Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate()));
}

/** ¿La póliza cubre el día `hoy`? Ambos extremos cuentan. */
export const cubreElDia = (p: PolizaParaVigencia, hoy: Date): boolean =>
  p.estado !== 'anulada' &&
  diaUtc(p.vigencia_desde) <= diaUtc(hoy) &&
  diaUtc(hoy) <= diaUtc(p.vigencia_hasta);

/**
 * RN-ACT-02: la póliza vigente de la empresa el día `hoy`. Con dos vigentes, la de vigencia_desde más
 * reciente (CP-ACT-19, «el 01/02 cuenta la póliza que empezó más tarde»). null = hueco entre
 * pólizas o sin póliza: el enlace deja de activar cuentas (410).
 */
export function polizaVigente<T extends PolizaParaVigencia>(
  polizas: readonly T[],
  hoy: Date,
): T | null {
  let elegida: T | null = null;
  for (const p of polizas) {
    if (!cubreElDia(p, hoy)) continue;
    if (elegida === null || diaUtc(p.vigencia_desde) > diaUtc(elegida.vigencia_desde)) elegida = p;
  }
  return elegida;
}

/**
 * RN-ACT-02: una renovación es continua si la póliza nueva empieza a más tardar al día siguiente del
 * fin de la anterior. Entonces se conservan el código, el QR, las activaciones y el sello, que pasa
 * a la póliza nueva (CP-ACT-18). Si no, hay un hueco (CP-ACT-19).
 */
export function esRenovacionContinua(
  anterior: Pick<PolizaParaVigencia, 'vigencia_hasta'>,
  nueva: Pick<PolizaParaVigencia, 'vigencia_desde'>,
): boolean {
  return diaUtc(nueva.vigencia_desde) <= diaUtc(anterior.vigencia_hasta) + 1;
}

/** RN-ACT-02: ¿la empresa está en un hueco entre pólizas el día `hoy`? */
export const estaEnHueco = (polizas: readonly PolizaParaVigencia[], hoy: Date): boolean =>
  polizaVigente(polizas, hoy) === null;

/** RN-ACT-02: mensaje del enlace sin póliza vigente (410). */
export const MENSAJE_POLIZA_NO_VIGENTE =
  'La póliza de tu empresa no está vigente. Consulta con tu empresa.';
