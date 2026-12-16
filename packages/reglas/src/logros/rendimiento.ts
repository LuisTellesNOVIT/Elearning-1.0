/**
 * «Mi rendimiento» (HU-T10 #88; P-134 #255; GET /me/rendimiento, 07 §6). Funciones puras sobre los
 * datos propios del trabajador, con el año y los meses en hora de Lima (UTC−5, sin horario de
 * verano). Sin competencias, comparaciones con la planta ni puntualidad.
 */

const LIMA_MS = 5 * 3_600_000;

/** Año de Lima de un instante. */
export const anioLima = (instante: Date): number =>
  new Date(instante.getTime() - LIMA_MS).getUTCFullYear();

/** Límites UTC del año de Lima de un instante: [desde, hasta). */
export function limitesAnioLima(instante: Date): { desde: Date; hasta: Date } {
  const anio = anioLima(instante);
  return {
    desde: new Date(Date.UTC(anio, 0, 1) + LIMA_MS),
    hasta: new Date(Date.UTC(anio + 1, 0, 1) + LIMA_MS),
  };
}

/** Mes de Lima de un instante, AAAA-MM. */
export const mesLima = (instante: Date): string =>
  new Date(instante.getTime() - LIMA_MS).toISOString().slice(0, 7);

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

/** Los últimos `n` meses de Lima hasta el de `ahora`, del más antiguo al actual. */
export function ultimosMesesLima(ahora: Date, n = 6): { mes: string; etiqueta: string }[] {
  const local = new Date(ahora.getTime() - LIMA_MS);
  const meses: { mes: string; etiqueta: string }[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - i, 1));
    meses.push({ mes: d.toISOString().slice(0, 7), etiqueta: MESES[d.getUTCMonth()] ?? '' });
  }
  return meses;
}

/** Horas con un decimal a partir de minutos. */
export const horasDeMinutos = (minutos: number): number => Math.round((minutos / 60) * 10) / 10;

/** Avance general: lecciones completadas ÷ lecciones de sus matrículas no cerradas, entero; null sin lecciones. */
export function avanceGeneral(completadas: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.min(100, Math.round((Math.min(completadas, total) / total) * 100));
}

/** Promedio de notas finales con un decimal (RN-EVA-08); null sin notas. */
export function promedioNotas(notas: readonly number[]): number | null {
  if (notas.length === 0) return null;
  const suma = notas.reduce((a, n) => a + n, 0);
  return Math.round((suma / notas.length) * 10) / 10;
}

export interface LeccionCompletada {
  completada_en: Date;
  duracion_min: number;
}

/** Horas del año de Lima de `ahora`: suma de duracion_min de las lecciones que completó en el año. */
export function horasDelAnio(lecciones: readonly LeccionCompletada[], ahora: Date): number {
  const { desde, hasta } = limitesAnioLima(ahora);
  const minutos = lecciones
    .filter((l) => l.completada_en >= desde && l.completada_en < hasta)
    .reduce((a, l) => a + l.duracion_min, 0);
  return horasDeMinutos(minutos);
}

/** Horas por mes de los últimos 6 meses de Lima (incluido el actual). */
export function horasPorMes(
  lecciones: readonly LeccionCompletada[],
  ahora: Date,
): { mes: string; etiqueta: string; horas: number }[] {
  const minutos = new Map<string, number>();
  for (const l of lecciones) {
    const mes = mesLima(l.completada_en);
    minutos.set(mes, (minutos.get(mes) ?? 0) + l.duracion_min);
  }
  return ultimosMesesLima(ahora, 6).map((m) => ({
    ...m,
    horas: horasDeMinutos(minutos.get(m.mes) ?? 0),
  }));
}

export interface NotaFinal {
  curso: string;
  nota: number;
  nota_minima: number;
  /** Momento de la nota final: el envío del intento que la dio. */
  fecha: Date;
}

/** Evolución de mis notas: las últimas 5 notas finales por fecha, de la más antigua a la más reciente. */
export function evolucionNotas<T extends NotaFinal>(notas: readonly T[], cantidad = 5): T[] {
  return [...notas]
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime() || a.curso.localeCompare(b.curso, 'es'))
    .slice(-cantidad);
}
