/** Práctica en el puesto (T-170 #621; RN-PRA-04 a RN-PRA-09): lo que ve el trabajador. */
import type { EstadoPractica } from '@novit/reglas';
import type { Tono } from '@novit/ui';
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface MiPractica {
  curso: { id: string; codigo: string; titulo: string };
  estado: EstadoPractica;
  /** Último día para demostrarla o día de la próxima práctica. */
  hasta: string | null;
  fuera_de_plazo: boolean;
  vigente_hasta: string | null;
  /** A quién se la muestra. */
  registra: 'supervisor' | 'admin';
  pasos: { titulo: string; reforzar: boolean }[];
  nota: string | null;
  registrado_en: string | null;
  registrado_por: string | null;
  /** Lección para repasar; null: se abre el curso. */
  leccion_id: string | null;
}

export const ESTADOS_PRACTICA: Record<EstadoPractica, { etiqueta: string; tono: Tono }> = {
  pendiente: { etiqueta: 'Pendiente', tono: 'info' },
  demostrada: { etiqueta: 'Demostrada', tono: 'exito' },
  por_reforzar: { etiqueta: 'Por reforzar', tono: 'advertencia' },
};

export async function misPracticas(): Promise<Respuesta<{ datos: MiPractica[] }>> {
  const sesion = await tokenVigente();
  if (!sesion) {
    return {
      ok: false,
      estado: 401,
      error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
    };
  }
  return llamarApi('/me/practicas', { metodo: 'GET', token: sesion.token });
}

/** Día y mes con dos cifras: es-PE sin año escribe «24/1». */
function ddmm(fecha: Date): string {
  const iso = fecha.toISOString();
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** «24/01» de una fecha sin hora («2027-01-24»). */
export const diaMes = (fecha: string): string => ddmm(new Date(`${fecha.slice(0, 10)}T00:00:00Z`));

/** «20/12» de una fecha y hora, en la hora de Lima (UTC-5 todo el año). */
export const diaMesLima = (fechaHora: string): string =>
  ddmm(new Date(new Date(fechaHora).getTime() - 5 * 3_600_000));
