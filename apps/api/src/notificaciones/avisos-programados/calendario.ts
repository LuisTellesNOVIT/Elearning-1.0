import { type ConfigCorreo, fechaDeLima } from '@novit/reglas';

/**
 * Cuándo toca cada aviso programado (RN-NOT-09, RN-NOT-12; T-135 #562), sin base ni red. Todo en hora
 * de Lima (UTC−5, sin horario de verano). «Turno» es un momento en que un aviso debe salir, según su
 * frecuencia; la tarea corre cada 15 minutos y atiende los turnos que pasaron desde la corrida anterior.
 */

export type Frecuencia = Extract<ConfigCorreo, { tipo: 'frecuencia' }>;

/** Los avisos sin frecuencia propia (días, umbral o el día del hecho) se revisan a las 08:00. */
export const REVISION_DIARIA: Frecuencia = {
  tipo: 'frecuencia',
  frecuencia: 'diaria',
  hora: '08:00',
};

/** Prácticas en el puesto (T-170 #621, RN-PRA-09): los lunes a las 08:00, sin configurarse. */
export const REVISION_LUNES: Frecuencia = {
  tipo: 'frecuencia',
  frecuencia: 'semanal',
  dia: 1,
  hora: '08:00',
};

export const DIA_MS = 86_400_000;
const LIMA_MS = 5 * 3_600_000;
/** Turnos atrasados que se recorren como máximo (más de un año de una frecuencia diaria). */
const TURNOS_MAXIMOS = 400;

export const sumarDias = (dia: Date, dias: number): Date => new Date(dia.getTime() + dias * DIA_MS);

/** Instante en que empieza en Lima un día (DATE a medianoche UTC). */
export const inicioDelDia = (dia: Date): Date => new Date(dia.getTime() + LIMA_MS);

/** Turno de un día (DATE) a la hora «HH:MM» de Lima. */
function aLaHora(dia: Date, hora: string): Date {
  const [h = '0', m = '0'] = hora.split(':');
  return new Date(inicioDelDia(dia).getTime() + (Number(h) * 60 + Number(m)) * 60_000);
}

/** Último turno en `ahora` o antes. */
export function ultimoTurno(f: Frecuencia, ahora: Date): Date {
  const hoy = fechaDeLima(ahora);
  if (f.frecuencia === 'diaria') {
    const t = aLaHora(hoy, f.hora);
    return t <= ahora ? t : aLaHora(sumarDias(hoy, -1), f.hora);
  }
  if (f.frecuencia === 'semanal') {
    // getUTCDay: 0 domingo, 1 lunes…; `dia` va de 1 (lunes) a 5 (viernes).
    const atras = (hoy.getUTCDay() - (f.dia ?? 1) + 7) % 7;
    const t = aLaHora(sumarDias(hoy, -atras), f.hora);
    return t <= ahora ? t : aLaHora(sumarDias(hoy, -atras - 7), f.hora);
  }
  const delMes = (mes: number): Date =>
    aLaHora(new Date(Date.UTC(hoy.getUTCFullYear(), mes, f.dia ?? 1)), f.hora);
  const t = delMes(hoy.getUTCMonth());
  return t <= ahora ? t : delMes(hoy.getUTCMonth() - 1);
}

export const turnoAnterior = (f: Frecuencia, turno: Date): Date =>
  ultimoTurno(f, new Date(turno.getTime() - 1));

export interface Turno {
  frecuencia: Frecuencia;
  /** El turno que se atiende: el más reciente. */
  momento: Date;
  /** Turno anterior al primero que quedó sin atender: desde ahí se buscan los casos nuevos. */
  desde: Date;
}

/**
 * Turno pendiente desde `marca` (la corrida anterior) hasta `ahora`, o null. Si la tarea no corrió y
 * pasaron varios, se atiende solo el último, con los casos nuevos de todos.
 */
export function turnoPendiente(f: Frecuencia, marca: Date, ahora: Date): Turno | null {
  const momento = ultimoTurno(f, ahora);
  if (momento <= marca) return null;
  let desde = turnoAnterior(f, momento);
  for (let i = 0; i < TURNOS_MAXIMOS && desde > marca; i++) desde = turnoAnterior(f, desde);
  return { frecuencia: f, momento, desde };
}

const iso = (dia: Date): string => dia.toISOString().slice(0, 10);

/**
 * Periodo de un turno para la clave de idempotencia: el día, la semana (su lunes) o el mes. No lleva la
 * hora: si se cambia después de enviar, ese periodo no se envía otra vez.
 */
export function periodoDelTurno(t: Pick<Turno, 'frecuencia' | 'momento'>): string {
  const dia = fechaDeLima(t.momento);
  if (t.frecuencia.frecuencia === 'diaria') return iso(dia);
  if (t.frecuencia.frecuencia === 'mensual') return `mes-${iso(dia).slice(0, 7)}`;
  return `semana-${iso(sumarDias(dia, -((dia.getUTCDay() + 6) % 7)))}`;
}

/**
 * Días que cuenta un resumen («cursos aprobados»): los del periodo que terminó el día anterior al
 * turno. Una frecuencia diaria cuenta los 7 días anteriores: el texto del correo habla de la semana.
 */
export function diasDelResumen(t: Pick<Turno, 'frecuencia' | 'momento'>): {
  desde: Date;
  hasta: Date;
} {
  const dia = fechaDeLima(t.momento);
  return {
    desde:
      t.frecuencia.frecuencia === 'mensual'
        ? fechaDeLima(turnoAnterior(t.frecuencia, t.momento))
        : sumarDias(dia, -7),
    hasta: sumarDias(dia, -1),
  };
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'setiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** {{periodo}} del resumen de cartera: el mes del día anterior al turno («diciembre de 2026»). */
export function mesDelResumen(t: Pick<Turno, 'momento'>): string {
  const ayer = sumarDias(fechaDeLima(t.momento), -1);
  return `${MESES[ayer.getUTCMonth()] ?? ''} de ${ayer.getUTCFullYear()}`;
}
