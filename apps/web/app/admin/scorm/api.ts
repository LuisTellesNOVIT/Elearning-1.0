/**
 * Cliente de «Contenido SCORM» del admin (T-49 #340, P-161 #339): GET /gestion/scorm, solo lectura.
 * Subir y reemplazar un paquete siguen en el editor del curso (HU-A03).
 */
import { ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };
export { tamanoLegible } from '../cursos/api';

export type EstadoPaquete = 'procesando' | 'listo' | 'error';

export interface PaqueteScorm {
  id: string;
  curso: { id: string; codigo: string; titulo: string };
  leccion: { id: string; titulo: string; modulo_orden: number; orden: number };
  version_scorm: '1.2' | '2004' | null;
  bytes: number;
  subido_en: string;
  estado: { codigo: EstadoPaquete; etiqueta: string };
  error: string | null;
  /** Solo para el superadmin. */
  empresa: string | null;
}

export interface ListaPaquetesScorm {
  datos: PaqueteScorm[];
  total: number;
  page: number;
  por_pagina: number;
  cursos: { id: string; nombre: string }[];
}

export function listarPaquetesScorm(cursoId: string, page: number) {
  const p = new URLSearchParams();
  if (cursoId) p.set('curso_id', cursoId);
  p.set('page', String(page));
  return pedir<ListaPaquetesScorm>(`/gestion/scorm?${p}`);
}

/** «Abrir en el editor»: el editor del curso abre la lección indicada (HU-A03). */
export const rutaEditorLeccion = (p: Pick<PaqueteScorm, 'curso' | 'leccion'>): string =>
  `/admin/cursos/${encodeURIComponent(p.curso.id)}?leccion=${encodeURIComponent(p.leccion.id)}`;

/** Fecha y hora de subida en hora de Lima: «10/12/2026 10:30». */
export function fechaSubida(iso: string): string {
  const partes = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const v = (t: Intl.DateTimeFormatPartTypes) => partes.find((x) => x.type === t)?.value ?? '';
  return `${v('day')}/${v('month')}/${v('year')} ${v('hour')}:${v('minute')}`;
}

export function tonoPaquete(e: EstadoPaquete): 'exito' | 'advertencia' | 'error' {
  return e === 'listo' ? 'exito' : e === 'procesando' ? 'advertencia' : 'error';
}
