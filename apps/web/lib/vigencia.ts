/**
 * Vigencia de un certificado en días (Mis certificados). `vence_en` es una fecha sin hora (se muestra
 * en UTC, como `fechaCorta`) y «hoy» es el día de Lima (UTC−5 todo el año).
 */
const DIA_MS = 86_400_000;
const DESFASE_LIMA_MS = 5 * 3_600_000;

const diaDe = (fecha: string): number => Math.floor(Date.parse(fecha) / DIA_MS);
const hoyEnLima = (ahora: number): number => Math.floor((ahora - DESFASE_LIMA_MS) / DIA_MS);

/** Días que faltan para el vencimiento; 0 es hoy y un número negativo, los días que pasaron. */
export const diasDeVigencia = (venceEn: string, ahora: number): number =>
  diaDe(venceEn) - hoyEnLima(ahora);

/** «Vence hoy», «Queda 1 día», «Quedan 43 días», «Venció ayer» o «Venció hace 18 días». */
export function textoVigencia(dias: number): string {
  if (dias === 0) return 'Vence hoy';
  if (dias === 1) return 'Queda 1 día';
  if (dias > 1) return `Quedan ${dias} días`;
  return dias === -1 ? 'Venció ayer' : `Venció hace ${-dias} días`;
}

/** Parte de la vigencia que queda, de 0 a 100. */
export function vigenciaRestante(emitidoEn: string, venceEn: string, ahora: number): number {
  const total = diaDe(venceEn) - diaDe(emitidoEn);
  if (total <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, diasDeVigencia(venceEn, ahora) / total)) * 100);
}
