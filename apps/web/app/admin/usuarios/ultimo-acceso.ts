/**
 * Texto de la columna «Último acceso» de Admin › Usuarios (T-77, #422; propuesta de P-175, #424),
 * siempre con el día de Lima: «hoy, 09:12», «ayer, 18:03», «hace 9 días» (de 2 a 30) y la fecha corta
 * desde los 31 días. Quien nunca ingresó: «Nunca».
 */
const ZONA = 'America/Lima';

const partes = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const hora = new Intl.DateTimeFormat('es-PE', {
  timeZone: ZONA,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const fecha = new Intl.DateTimeFormat('es-PE', {
  timeZone: ZONA,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** Número de día (desde 1970) de la fecha en Lima. */
function diaDeLima(momento: Date): number {
  const [anio, mes, dia] = partes.format(momento).split('-').map(Number);
  return Math.floor(Date.UTC(anio ?? 1970, (mes ?? 1) - 1, dia ?? 1) / 86_400_000);
}

export function textoUltimoAcceso(iso: string | null, ahora: Date = new Date()): string {
  if (iso === null) return 'Nunca';
  const momento = new Date(iso);
  if (Number.isNaN(momento.getTime())) return 'Nunca';
  const dias = diaDeLima(ahora) - diaDeLima(momento);
  if (dias <= 0) return `hoy, ${hora.format(momento)}`;
  if (dias === 1) return `ayer, ${hora.format(momento)}`;
  if (dias <= 30) return `hace ${dias} días`;
  return fecha.format(momento);
}
