import { resolve } from 'node:path';

/** Resultados de las mediciones de T-66 (#385), ignorados por git como el resto de test-results. */
export const CARPETA_RESULTADOS = resolve(import.meta.dirname, '../test-results/rendimiento');

export function mediana(valores: number[]): number {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  if (orden.length === 0) return Number.NaN;
  return orden.length % 2 === 1
    ? (orden[medio] as number)
    : ((orden[medio - 1] as number) + (orden[medio] as number)) / 2;
}

/** Tabla Markdown con las columnas de la primera fila. */
export function tablaMarkdown(filas: Record<string, string | number>[]): string {
  const primera = filas[0];
  if (primera === undefined) return '';
  const columnas = Object.keys(primera);
  const linea = (celdas: (string | number | undefined)[]) =>
    `| ${celdas.map((c) => String(c ?? '')).join(' | ')} |`;
  return [
    linea(columnas),
    linea(columnas.map(() => '---')),
    ...filas.map((f) => linea(columnas.map((c) => f[c]))),
  ].join('\n');
}
