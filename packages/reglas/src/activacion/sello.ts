/**
 * RN-ACT-14 (08, «Sello de cumplimiento»): siguiente estado del sello «Capacitación SST al día».
 *
 * - en_progreso → otorgado al llegar al 80 %.
 * - otorgado → perdido tras 7 días seguidos por debajo del 80 %.
 * - perdido → otorgado al volver al 80 %.
 *
 * `dias_bajo_umbral` cuenta los días seguidos bajo el umbral: suma 1 en cada corrida diaria (job de
 * las 02:00) con menos del 80 % y vuelve a 0 al llegar al 80 %. El recálculo al instante del panel
 * (CP-ACT-14) usa `nuevoDia: false`: puede otorgar el sello, pero no suma un día.
 */

export type EstadoSello = 'en_progreso' | 'otorgado' | 'perdido';

export const UMBRAL_SELLO = 80;
export const DIAS_PARA_PERDER_SELLO = 7;

export interface Sello {
  estado: EstadoSello;
  dias_bajo_umbral: number;
}

export interface SiguienteSello extends Sello {
  /** Transición de 08 que ocurrió; null si el estado no cambió. */
  transicion: 'otorgado' | 'perdido' | null;
}

/** RN-ACT-14: estado del sello después de un cálculo con `porcentaje` (RN-ACT-13). */
export function siguienteSello(
  actual: Sello | null,
  porcentaje: number,
  opciones: { nuevoDia?: boolean } = {},
): SiguienteSello {
  const nuevoDia = opciones.nuevoDia ?? true;
  const sello: Sello = actual ?? { estado: 'en_progreso', dias_bajo_umbral: 0 };
  if (porcentaje >= UMBRAL_SELLO) {
    return {
      estado: 'otorgado',
      dias_bajo_umbral: 0,
      transicion: sello.estado === 'otorgado' ? null : 'otorgado',
    };
  }
  const dias = sello.dias_bajo_umbral + (nuevoDia ? 1 : 0);
  if (sello.estado === 'otorgado' && dias >= DIAS_PARA_PERDER_SELLO) {
    return { estado: 'perdido', dias_bajo_umbral: dias, transicion: 'perdido' };
  }
  return { estado: sello.estado, dias_bajo_umbral: dias, transicion: null };
}
