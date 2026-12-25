/** Subtítulos WebVTT dibujados por la pantalla y no por el navegador (T-153 #589). */
export interface Linea {
  desde: number;
  hasta: number;
  texto: string;
}

const TIEMPO = /^(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})$/;

function segundos(t: string): number | null {
  const m = TIEMPO.exec(t);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

/** Líneas de un WebVTT. Ignora notas, estilos y etiquetas como `<b>` o `<v Ana>`. */
export function leerVtt(vtt: string): Linea[] {
  const lineas: Linea[] = [];
  for (const bloque of vtt.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const filas = bloque.split('\n');
    const i = filas.findIndex((f) => f.includes('-->'));
    if (i < 0) continue;
    const [inicio = '', resto = ''] = (filas[i] ?? '').split('-->');
    const desde = segundos(inicio.trim());
    const hasta = segundos(resto.trim().split(/\s+/)[0] ?? '');
    const texto = filas
      .slice(i + 1)
      .join('\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .trim();
    if (desde !== null && hasta !== null && texto !== '') lineas.push({ desde, hasta, texto });
  }
  return lineas;
}

export const textoEn = (lineas: readonly Linea[], t: number): string =>
  lineas
    .filter((l) => l.desde <= t && t < l.hasta)
    .map((l) => l.texto)
    .join('\n');
