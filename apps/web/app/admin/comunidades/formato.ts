/** Formatos de las pantallas de Comunidades del admin (T-50 #361), en hora de Lima. */

const FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** «16/12/2026, 09:30» en hora de Lima. */
export const fechaHora = (iso: string): string => FORMATO_FECHA_HORA.format(new Date(iso));

/** «1 miembro», «3 miembros». */
export const plural = (n: number, uno: string, varios: string): string =>
  `${n.toLocaleString('es-PE')} ${n === 1 ? uno : varios}`;
