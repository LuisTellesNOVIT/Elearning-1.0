/**
 * Cliente de la pestaña «Matriculados» del curso (HU-T06, #66; P-82, #160): lista de matrículas,
 * intento extra (RN-EVA-05) y anulación de un intento en curso (RN-EVA-10).
 */
import { ErrorApi, pedir } from '../../../usuarios/api';

export { ErrorApi, pedir };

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
  curso: { id: string; titulo: string; codigo: string };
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
