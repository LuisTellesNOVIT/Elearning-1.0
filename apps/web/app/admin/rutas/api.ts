/**
 * Cliente de Rutas del admin (HU-A07, #80; 07 §5): GET · POST · PATCH /rutas y
 * GET · POST · DELETE /rutas/{id}/asignaciones. Los cursos que se agregan salen del catálogo
 * (GET /cursos, publicados del catálogo general y propios) y los destinos de /puestos, /areas,
 * /sedes y /usuarios.
 */
import type { Tono } from '@novit/ui';
import type { CursoCatalogo } from '../../../lib/cursos';
import type { Area, ListaUsuarios, Puesto, Referencia, Sede } from '../usuarios/api';
import { enviarJson, ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };

export type EstadoRuta = 'borrador' | 'activa' | 'archivada';
export type TipoAsignacion = 'puesto' | 'area' | 'sede' | 'usuario';

export interface CursoDeRuta {
  curso_id: string;
  orden: number;
  prerrequisito_curso_id: string | null;
  curso: {
    id: string;
    codigo: string;
    titulo: string;
    duracion_min: number;
    estado: string;
    propio: boolean;
  };
}

export interface Ruta {
  id: string;
  empresa_id: string;
  nombre: string;
  descripcion: string | null;
  estado: EstadoRuta;
  cursos: CursoDeRuta[];
  duracion_min: number;
  asignaciones: number;
  creado_en: string;
  actualizado_en: string;
}

/** Ruta en GET /rutas: con el avance promedio de sus trabajadores activos (T-82 #437). */
export interface RutaDeLista extends Ruta {
  /** Entero de 0 a 100; null si no está activa o no tiene trabajadores activos asignados. */
  avance_pct: number | null;
}

export interface Omision {
  usuario_id: string;
  nombre: string;
  curso_id: string;
  curso: string;
  regla: string;
  motivo: string;
}

export interface Asignacion {
  id: string;
  ruta_id: string;
  tipo: TipoAsignacion;
  objetivo: Referencia;
  plazo_dias: number | null;
  creado_en: string;
  proceso: 'en_cola' | 'procesada';
  matriculas_creadas: number;
  matriculas_omitidas: number;
  omitidas: Omision[];
}

/** Curso en el editor, antes de guardar. */
export interface PasoEditor {
  curso_id: string;
  titulo: string;
  codigo: string;
  duracion_min: number;
  prerrequisito_curso_id: string | null;
}

export const ESTADOS_RUTA: Record<EstadoRuta, { etiqueta: string; tono: Tono | 'neutro' }> = {
  borrador: { etiqueta: 'Borrador', tono: 'neutro' },
  activa: { etiqueta: 'Activa', tono: 'exito' },
  archivada: { etiqueta: 'Archivada', tono: 'advertencia' },
};

export const TIPOS_ASIGNACION: Record<TipoAsignacion, string> = {
  puesto: 'Puesto',
  area: 'Área',
  sede: 'Sede',
  usuario: 'Persona',
};

/** «2 h 30 min», «45 min». */
/**
 * Horas de contenido de la lista de Rutas, con un decimal, como el prototipo («2.5 h»; P-178 #431):
 * 90 min → «1.5 h», 180 min → «3 h», 45 min → «0.8 h».
 */
export function horasDeContenido(minutos: number): string {
  const horas = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(minutos / 60);
  return `${horas} h`;
}

export function duracionLegible(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${String(m)} min`;
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`;
}

export const plural = (n: number, uno: string, varios: string) =>
  `${n.toLocaleString('es-PE')} ${n === 1 ? uno : varios}`;

export const listarRutas = () => pedir<{ datos: RutaDeLista[]; total: number }>('/rutas');

export const obtenerRuta = (id: string) => pedir<Ruta>(`/rutas/${encodeURIComponent(id)}`);

interface CuerpoRuta {
  nombre?: string;
  descripcion?: string | null;
  cursos?: { curso_id: string; prerrequisito_curso_id: string | null }[];
  estado?: EstadoRuta;
}

export const crearRuta = (cuerpo: CuerpoRuta) => pedir<Ruta>('/rutas', enviarJson('POST', cuerpo));

export const editarRuta = (id: string, cuerpo: CuerpoRuta) =>
  pedir<Ruta>(`/rutas/${encodeURIComponent(id)}`, enviarJson('PATCH', cuerpo));

export const listarAsignaciones = (id: string) =>
  pedir<{ datos: Asignacion[]; total: number }>(`/rutas/${encodeURIComponent(id)}/asignaciones`);

export const asignarRuta = (
  id: string,
  cuerpo: { tipo: TipoAsignacion; objetivo_id: string; plazo_dias: number | null },
) => pedir<Asignacion>(`/rutas/${encodeURIComponent(id)}/asignaciones`, enviarJson('POST', cuerpo));

export const quitarAsignacion = (id: string, asignacionId: string) =>
  pedir<undefined>(
    `/rutas/${encodeURIComponent(id)}/asignaciones/${encodeURIComponent(asignacionId)}`,
    { method: 'DELETE' },
  );

/** Cursos publicados que se pueden agregar: catálogo general y propios (GET /cursos). */
export const catalogoPublicado = () => pedir<{ datos: CursoCatalogo[]; total: number }>('/cursos');

export const listarPuestos = () => pedir<Puesto[]>('/puestos');
export const listarAreas = () => pedir<Area[]>('/areas');
export const listarSedes = () => pedir<Sede[]>('/sedes');

/** Trabajadores que coinciden con la búsqueda (GET /usuarios con rol trabajador). */
export function buscarTrabajadores(q: string) {
  const p = new URLSearchParams({ rol: 'trabajador', por_pagina: '20', page: '1', q });
  return pedir<ListaUsuarios>(`/usuarios?${p}`);
}
