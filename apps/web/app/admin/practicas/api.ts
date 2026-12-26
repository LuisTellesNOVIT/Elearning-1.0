/** Cliente de «Prácticas» (T-170 #621; RN-PRA-01 a RN-PRA-09): /practicas de 07-api-rest.md. */
import type { ConfigPractica, EstadoPractica, ResultadoPractica } from '@novit/reglas';
import { enviarJson, pedir } from '../usuarios/api';

export interface ConfiguracionPractica extends ConfigPractica {
  /** De quién es la configuración vigente. */
  origen: 'empresa' | 'aseguradora' | 'inicial';
  /** Se edita la general y no la de una empresa. */
  general: boolean;
  actualizado_en: string | null;
  empresas_con_propia: number;
  cursos_disponibles: { codigo: string; titulo: string; pasos: number }[];
}

export interface CursoPractica {
  codigo: string;
  titulo: string;
}

export interface FichaPractica {
  usuario_id: string;
  nombre: string;
  puesto: string | null;
  sede: string | null;
  curso: CursoPractica;
  estado: EstadoPractica;
  hasta: string | null;
  fuera_de_plazo: boolean;
  vigente_hasta: string | null;
  registrada_en: string | null;
  /** Por qué no la puede registrar quien consulta; null si puede. */
  no_registra: string | null;
}

export interface CifrasPracticas {
  total: number;
  demostradas: number;
  por_reforzar: number;
  pendientes: number;
  fuera_de_plazo: number;
  demostrada_pct: number | null;
}

export interface ListaPracticas {
  datos: FichaPractica[];
  total: number;
  page: number;
  por_pagina: number;
  resumen: CifrasPracticas;
  activa: boolean;
  cursos: CursoPractica[];
  sedes: string[];
}

export interface PracticaAbierta extends FichaPractica {
  pasos: { id: string; titulo: string; detalle: string; critico: boolean }[];
  ultima: {
    resultado: ResultadoPractica;
    registrado_en: string;
    registrado_por: string;
    nota: string | null;
    pasos: { id: string; titulo: string; critico: boolean; bien: boolean }[];
  } | null;
}

export interface PracticaRegistrada {
  id: string;
  nombre: string;
  resultado: ResultadoPractica;
  pasos: number;
  reforzar: string[];
  vigente_hasta: string | null;
  proxima_en: string | null;
}

export interface ReportePracticas {
  periodo_dias: number;
  varias_empresas: boolean;
  cursos: (CifrasPracticas & {
    curso: CursoPractica;
    sedes: (CifrasPracticas & { empresa: string; sede: string })[];
    mas_reforzado: {
      id: string;
      titulo: string;
      detalle: string;
      veces: number;
      de: number;
    } | null;
  })[];
}

export interface FiltroPracticas {
  estado?: 'por_registrar' | 'demostradas';
  curso?: string;
  q?: string;
  page?: number;
}

const CONFIGURACION = '/practicas/configuracion';

export const leerConfiguracion = () => pedir<ConfiguracionPractica>(CONFIGURACION);

export const guardarConfiguracion = (v: ConfigPractica) =>
  pedir<ConfiguracionPractica>(CONFIGURACION, enviarJson('PUT', v));

export const usarGeneral = () => pedir<ConfiguracionPractica>(CONFIGURACION, { method: 'DELETE' });

export const leerReporte = () => pedir<ReportePracticas>('/practicas/reporte');

export function leerPracticas(f: FiltroPracticas) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '') p.set(k, String(v));
  const consulta = p.toString();
  return pedir<ListaPracticas>(`/practicas${consulta === '' ? '' : `?${consulta}`}`);
}

export const abrirPractica = (usuarioId: string, curso: string) =>
  pedir<PracticaAbierta>(
    `/practicas/${encodeURIComponent(usuarioId)}/${encodeURIComponent(curso)}`,
  );

export const registrarPractica = (cuerpo: {
  usuario_id: string;
  curso: string;
  clave: string;
  pasos: { id: string; bien: boolean }[];
  nota?: string;
}) => pedir<PracticaRegistrada>('/practicas', enviarJson('POST', cuerpo));
