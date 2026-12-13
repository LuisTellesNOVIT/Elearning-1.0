/**
 * Cliente de la pestaña «Matriculados» del curso (HU-T06, #66; P-82, #160): lista de matrículas,
 * intento extra (RN-EVA-05), anulación de un intento en curso (RN-EVA-10) y «Matricular
 * trabajadores» (POST /matriculas, T-26 #233).
 */
import {
  ErrorApi,
  type ListaUsuarios,
  pedir,
  type Puesto,
  type Sede,
  type Usuario,
} from '../../../usuarios/api';

export { ErrorApi, pedir };
export type { Puesto, Sede, Usuario };

export interface Matriculado {
  id: string;
  usuario: { id: string; nombre: string; nro_documento: string; sede: string | null };
  estado: string;
  estado_visible: { codigo: string; etiqueta: string };
  avance_pct: number;
  nota_final: number | null;
  nota_minima: number;
  intentos_usados: number;
  intento_en_curso: { id: string; nro: number; iniciado_en: string } | null;
  admite_intento_extra: boolean;
}

export interface ListaMatriculados {
  curso: {
    id: string;
    titulo: string;
    codigo: string;
    estado: 'borrador' | 'publicado' | 'archivado';
    empresa_id: string | null;
  };
  datos: Matriculado[];
  total: number;
  page: number;
  por_pagina: number;
}

export const listarMatriculados = (cursoId: string, q: string, page: number) => {
  const p = new URLSearchParams({ page: String(page) });
  if (q.trim()) p.set('q', q.trim());
  return pedir<ListaMatriculados>(`/cursos/${encodeURIComponent(cursoId)}/matriculas?${p}`);
};

export const habilitarIntentoExtra = (matriculaId: string, motivo: string) =>
  pedir<unknown>(`/matriculas/${encodeURIComponent(matriculaId)}/intento-extra`, {
    method: 'POST',
    body: JSON.stringify({ motivo }),
  });

export const anularIntento = (intentoId: string, motivo: string) =>
  pedir<unknown>(`/intentos/${encodeURIComponent(intentoId)}/anular`, {
    method: 'POST',
    body: JSON.stringify({ motivo }),
  });

// ── Matricular trabajadores (POST /matriculas, T-26 #233) ─────────────────────

export interface ResultadoMatricula {
  creadas: number;
  matriculas: { id: string; usuario_id: string }[];
  omitidas: { usuario_id: string; nombre: string; regla: string; motivo: string }[];
}

export const matricular = (
  cursoId: string,
  usuarioIds: readonly string[],
  fechaLimite: string | null,
) =>
  pedir<ResultadoMatricula>('/matriculas', {
    method: 'POST',
    body: JSON.stringify({
      curso_id: cursoId,
      usuario_ids: usuarioIds,
      ...(fechaLimite ? { fecha_limite: fechaLimite } : {}),
    }),
  });

export interface FiltroTrabajadores {
  empresaId: string | null;
  sedeId: string;
  puestoId: string;
  q: string;
}

const parametrosEmpresa = (empresaId: string | null) =>
  empresaId ? `?empresa_id=${encodeURIComponent(empresaId)}` : '';

export const listarSedes = (empresaId: string | null) =>
  pedir<Sede[]>(`/sedes${parametrosEmpresa(empresaId)}`);

export const listarPuestos = (empresaId: string | null) =>
  pedir<Puesto[]>(`/puestos${parametrosEmpresa(empresaId)}`);

/** Trabajadores (rol trabajador) que coinciden con el filtro, de 100 en 100 (GET /usuarios). */
export function listarTrabajadores(f: FiltroTrabajadores, page: number) {
  const p = new URLSearchParams({ rol: 'trabajador', por_pagina: '100', page: String(page) });
  if (f.empresaId) p.set('empresa_id', f.empresaId);
  if (f.sedeId) p.set('sede_id', f.sedeId);
  if (f.puestoId) p.set('puesto_id', f.puestoId);
  if (f.q.trim()) p.set('q', f.q.trim());
  return pedir<ListaUsuarios>(`/usuarios?${p}`);
}
