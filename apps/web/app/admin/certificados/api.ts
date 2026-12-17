/**
 * Cliente de Certificados del admin (HU-A09, #73): GET /certificados y POST
 * /certificados/{id}/reenviar (P-98, #196). La descarga del PDF usa lib/certificados.ts. La consola
 * del superadmin agrega empresa_id y POST /certificados/{id}/revocar (T-71, #412; RN-CER-06).
 */
import type { EstadoCertificado } from '../../../lib/certificados';
import { ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };

export interface Referencia {
  id: string;
  nombre: string;
}

export interface CertificadoAdmin {
  id: string;
  codigo: string;
  estado: { codigo: EstadoCertificado; etiqueta: string };
  trabajador: { id: string; nombre: string; tipo_documento: string; nro_documento: string };
  sede: Referencia | null;
  empresa: Referencia;
  curso: { id: string; codigo: string; titulo: string };
  nota: number;
  emitido_en: string;
  vence_en: string;
  descargable: boolean;
  enlace_verificacion: string;
}

export interface ListaCertificados {
  datos: CertificadoAdmin[];
  total: number;
  page: number;
  por_pagina: number;
  estados: { estado: 'todos' | EstadoCertificado; etiqueta: string; cantidad: number }[];
  cursos: Referencia[];
  sedes: Referencia[];
}

export interface FiltrosCertificados {
  q: string;
  estado: 'todos' | EstadoCertificado;
  curso_id: string;
  sede_id: string;
}

export interface Reenvio {
  certificado_id: string;
  envio_id: string | null;
  reenvios_hoy: number;
  mensaje: string;
}

export interface Revocacion {
  id: string;
  codigo: string;
  estado: { codigo: EstadoCertificado; etiqueta: string };
}

export function listarCertificados(
  f: FiltrosCertificados,
  page: number,
  empresaId: string | null = null,
) {
  const p = new URLSearchParams();
  if (empresaId !== null) p.set('empresa_id', empresaId);
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.estado !== 'todos') p.set('estado', f.estado);
  if (f.curso_id) p.set('curso_id', f.curso_id);
  if (f.sede_id) p.set('sede_id', f.sede_id);
  p.set('page', String(page));
  return pedir<ListaCertificados>(`/certificados?${p}`);
}

export const reenviarCertificado = (id: string) =>
  pedir<Reenvio>(`/certificados/${encodeURIComponent(id)}/reenviar`, { method: 'POST' });

export const revocarCertificado = (id: string, motivo: string) =>
  pedir<Revocacion>(`/certificados/${encodeURIComponent(id)}/revocar`, {
    method: 'POST',
    body: JSON.stringify({ motivo }),
  });
