/**
 * Indicadores del dashboard de Encuestas y del informe (HU-A11 #82): satisfacción, tasa de
 * respuesta, puntaje por curso y el texto de «💬 Enviar por WhatsApp» (RN-ENC-11, P-116 #215).
 */
import { fechaReporte } from '../reportes/avance.js';
import { MAXIMO_ESCALA, type ValorRespondido } from './resultados.js';

const unDecimal = (n: number): number => Math.round((n + Number.EPSILON) * 10) / 10;

/**
 * Satisfacción sobre 5: el promedio de todos los valores normalizados a 0–1 (RN-ENC-09), × 5, con un
 * decimal; null sin respuestas.
 */
export function satisfaccionSobre5(
  valores: readonly Pick<ValorRespondido, 'tipo_respuesta' | 'valor'>[],
): number | null {
  if (valores.length === 0) return null;
  const suma = valores.reduce((s, v) => s + v.valor / MAXIMO_ESCALA[v.tipo_respuesta], 0);
  return unDecimal((suma / valores.length) * 5);
}

/** Tasa de respuesta: respondidas ÷ envíos × 100, redondeada a entero; null sin envíos. */
export function tasaDeRespuesta(respondidas: number, envios: number): number | null {
  if (envios <= 0) return null;
  return Math.round((Math.min(respondidas, envios) / envios) * 100);
}

/** Porcentaje entero de una parte; null sin total. */
export const porcentajeDe = (parte: number, total: number): number | null =>
  total <= 0 ? null : Math.round((parte / total) * 100);

/** «+72», «−10» o «0»; «—» sin respuestas NPS. */
export function textoNps(nps: number | null): string {
  if (nps === null) return '—';
  if (nps > 0) return `+${nps}`;
  if (nps < 0) return `−${Math.abs(nps)}`;
  return '0';
}

/** «4.5» con punto decimal (como el prototipo). */
export const textoSobre5 = (n: number | null): string => (n === null ? '—' : n.toFixed(1));

export interface ResumenWhatsapp {
  empresa: string;
  /** «01 jul 2026 – 31 jul 2026» o «hasta el 13 dic 2026». */
  periodo: string;
  nps: number | null;
  satisfaccion: number | null;
  tasa: number | null;
}

/** Cierre del texto de «Enviar por WhatsApp» (RN-ENC-11). */
export const CIERRE_WHATSAPP = 'Pídeme el informe completo en PDF.';

/**
 * RN-ENC-11 (P-116 #215): el texto que «💬 Enviar por WhatsApp» abre en wa.me desde el WhatsApp del
 * propio admin. Solo indicadores agregados del periodo y el nombre de la empresa: sin comentarios,
 * nombres ni enlace público.
 */
export function textoWhatsappEncuesta(r: ResumenWhatsapp): string {
  const tasa = r.tasa === null ? '—' : `${r.tasa} %`;
  return [
    `Hola 👋, te comparto el resumen de satisfacción de capacitación de ${r.empresa} (${r.periodo}):`,
    '',
    `📊 NPS ${textoNps(r.nps)} · Satisfacción ${textoSobre5(r.satisfaccion)}/5 · ${tasa} de respuesta`,
    '',
    CIERRE_WHATSAPP,
  ].join('\n');
}

/** https://wa.me/?text=… sin destinatario: el admin elige a quién (RN-ENC-11). */
export const enlaceWhatsapp = (texto: string): string =>
  `https://wa.me/?text=${encodeURIComponent(texto)}`;

/**
 * Periodo del dashboard y del informe (filtro por respondido_en, P-115 #214): «01 jul 2026 – 31 jul
 * 2026», «desde el 01 jul 2026», o sin filtro «hasta el 13 dic 2026» (el día de corte).
 */
export function textoPeriodoEncuesta(
  periodo: { desde: string | null; hasta: string | null },
  corte: string,
): string {
  if (periodo.desde !== null && periodo.hasta !== null) {
    return `${fechaReporte(periodo.desde)} – ${fechaReporte(periodo.hasta)}`;
  }
  if (periodo.desde !== null) return `desde el ${fechaReporte(periodo.desde)}`;
  return `hasta el ${fechaReporte(periodo.hasta ?? corte)}`;
}
