/**
 * Cliente de `/v1/leads` para la bandeja de leads (HU-S03 #92; 07-api-rest.md §15, P-137 #258). Usa
 * el mismo `pedir` de la administración: `/v1` en el mismo dominio con el token del inicio de sesión.
 */
import {
  celularVisible,
  ETIQUETAS_ESTADO_LEAD,
  ETIQUETAS_FILTRO_ESTADO_LEAD,
  ETIQUETAS_RANGO_TRABAJADORES,
  ESTADOS_LEAD,
  type EstadoLead,
  RANGOS_TRABAJADORES,
  type RangoTrabajadores,
} from '@novit/reglas';
import { descargar } from '../../../admin/activacion/api';
import { enviarJson, ErrorApi, pedir } from '../../../admin/usuarios/api';
import type { AdminNombrado, DatosAdmin, FilaCliente } from '../clientes/api';

export { ErrorApi };

export interface Persona {
  id: string;
  nombre: string;
}

export interface Asesor extends Persona {
  aseguradora_id: string;
}

/** De otra aseguradora: sin id ni razón social (RN-ORG-02). */
export type EmpresaDelLead =
  | { id: string; razon_social: string; en_alcance: true }
  | { id: null; razon_social: null; en_alcance: false };

export interface FilaLead {
  id: string;
  aseguradora_id: string;
  empresa_nombre: string;
  ruc: string | null;
  contacto_nombre: string;
  cargo: string | null;
  email: string;
  celular: string;
  whatsapp_url: string;
  rango_trabajadores: RangoTrabajadores;
  estado: EstadoLead;
  asesor: Persona | null;
  ya_es_cliente: EmpresaDelLead | null;
  creado_en: string;
}

export interface ListaLeads {
  indicadores: {
    recibidos: number;
    sin_atender: number;
    en_seguimiento: number;
    convertidos: number;
  };
  datos: FilaLead[];
  total: number;
  pagina: number;
  por_pagina: number;
  asesores: Asesor[];
}

export interface NotaLead {
  id: string;
  texto: string;
  autor: Persona;
  creado_en: string;
}

export interface DetalleLead extends FilaLead {
  mensaje: string | null;
  motivo_descarte: string | null;
  utm: Record<string, string> | null;
  empresa: EmpresaDelLead | null;
  convertido_en: string | null;
  notas: NotaLead[];
  asesores: Asesor[];
}

export interface FiltrosLeads {
  estado?: string;
  asesor?: string;
  rango?: string;
  ya_es_cliente?: string;
  desde?: string;
  hasta?: string;
  q?: string;
  page?: number;
}

export interface CambioLead {
  estado?: EstadoLead;
  asesor_id?: string;
  motivo_descarte?: string;
}

export interface Conversion {
  ruc: string;
  razon_social: string;
  rubro: string;
  admin: DatosAdmin;
}

export function consulta(f: FiltrosLeads): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v !== undefined && v !== '' && v !== null) p.set(k, String(v));
  }
  const texto = p.toString();
  return texto === '' ? '' : `?${texto}`;
}

export const apiLeads = {
  listar: (f: FiltrosLeads) => pedir<ListaLeads>(`/leads${consulta(f)}`),
  detalle: (id: string) => pedir<DetalleLead>(`/leads/${id}`),
  actualizar: (id: string, cambio: CambioLead) =>
    pedir<DetalleLead>(`/leads/${id}`, enviarJson('PATCH', cambio)),
  agregarNota: (id: string, texto: string) =>
    pedir<NotaLead>(`/leads/${id}/notas`, enviarJson('POST', { texto })),
  convertir: (id: string, datos: Conversion) =>
    pedir<{ lead_id: string; estado: 'convertido'; empresa: FilaCliente; admin: AdminNombrado }>(
      `/leads/${id}/convertir`,
      enviarJson('POST', datos),
    ),
  /** CSV con los mismos filtros de la bandeja (sin la página). Devuelve el error o null. */
  exportar: (f: FiltrosLeads) => {
    const filtros: FiltrosLeads = { ...f };
    delete filtros.page;
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
    return descargar(`/leads/exportar.csv${consulta(filtros)}`, `leads-${hoy}.csv`);
  },
};

export const OPCIONES_ESTADO = ESTADOS_LEAD.map((valor) => ({
  valor,
  etiqueta: ETIQUETAS_FILTRO_ESTADO_LEAD[valor],
}));
export const OPCIONES_RANGO = RANGOS_TRABAJADORES.map((valor) => ({
  valor,
  etiqueta: ETIQUETAS_RANGO_TRABAJADORES[valor],
}));
export { celularVisible, ETIQUETAS_ESTADO_LEAD, ETIQUETAS_RANGO_TRABAJADORES };

export const tonoLead = (e: EstadoLead): 'info' | 'advertencia' | 'exito' | 'error' =>
  e === 'nuevo'
    ? 'info'
    : e === 'en_seguimiento'
      ? 'advertencia'
      : e === 'convertido'
        ? 'exito'
        : 'error';

/** «2026-12-15T…» → «15/12/2026 10:30» en Lima. */
export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
