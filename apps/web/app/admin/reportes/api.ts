/**
 * Cliente de Reportes (HU-A10, #74): GET /reportes/avance, POST /reportes/avance/pdf y /excel y los
 * envíos programados (07-api-rest.md §13; RN-REP-01 a RN-REP-04; propuestas de P-99 a P-102).
 */
import type { CifrasPrivadas } from '../comun/aviso-privacidad';
import { ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };

export interface Cumplimiento {
  asignados: number;
  cumplen: number;
  /** Entero de 0 a 100; null sin cursos obligatorios asignados. */
  porcentaje: number | null;
}

export interface GrupoReporte extends Cumplimiento {
  id: string | null;
  nombre: string;
  empresa_id: string | null;
  empresa: string | null;
  trabajadores: number;
  vencidos: number;
  nota_promedio: number | null;
}

export interface CursoReporte extends Cumplimiento {
  curso_id: string;
  titulo: string;
  alto_riesgo: boolean;
  inscritos: number;
  nota_promedio: number | null;
}

export type CodigoEstadoTrabajador = 'al_dia' | 'atrasado' | 'vencido';

export interface TrabajadorReporte {
  usuario_id: string;
  nombre: string;
  nro_documento: string;
  cargo: string | null;
  sede: string | null;
  area: string | null;
  empresa: string | null;
  avance: Cumplimiento;
  /** Nulo para una empresa cliente de una IAFAS (RN-SEG-15). */
  por_vencer: number | null;
  nota_promedio: number | null;
  estado: { codigo: CodigoEstadoTrabajador; etiqueta: string };
}

export interface ReporteAvance {
  emitido_en: string;
  fecha_corte: string;
  periodo: { desde: string; hasta: string };
  alcance: 'sede' | 'empresa' | 'aseguradora' | 'todo';
  empresa: { id: string; razon_social: string; ruc: string | null } | null;
  indicadores: {
    cumplimiento: Cumplimiento;
    trabajadores: { trabajadores: number; al_dia: number };
    con_cursos_vencidos: number;
    vencimientos: { vencidos: number; por_vencer: number };
    horas: { total: number; por_trabajador: number | null };
    nota_promedio: number | null;
    cursos_activos: { total: number; obligatorios: number };
    certificados_vigentes: number;
  };
  por_area: GrupoReporte[];
  por_sede: GrupoReporte[];
  cursos_criticos: CursoReporte[];
  trabajadores: TrabajadorReporte[];
  /** Cursos que muestran solo cantidades (RN-SEG-15); no viene en FeSeguros. */
  privacidad?: CifrasPrivadas;
}

export interface ExportacionReporte {
  id: string;
  tipo: 'reporte_avance_pdf' | 'reporte_avance_xlsx';
  estado: 'pendiente' | 'procesando' | 'lista' | 'fallida';
  filas: number;
  expira_en: string;
  archivo: string | null;
  url: string | null;
}

export type Frecuencia = 'semanal' | 'mensual';
export type Formato = 'pdf' | 'excel' | 'pdf_excel';
export type Canal = 'correo' | 'whatsapp';

export interface Programado {
  id: string;
  empresa_id: string;
  tipo: 'avance';
  frecuencia: Frecuencia;
  formato: Formato;
  canal: Canal;
  destinatarios: string[];
  proxima_ejecucion: string;
  ultima_ejecucion: string | null;
  ultimo_estado: string | null;
}

/** Vista imprimible del reporte (P-101, #199): «⬇ PDF» la abre en Reportes y en el Tablero. */
export const RUTA_IMPRIMIBLE = '/admin/reportes/avance/imprimir';

/**
 * La vista imprimible «Consolidado» que abre el Tablero de la consola (T-69 #410): sin empresa_id,
 * con el alcance del superadmin o del admin de aseguradora; «Volver» regresa al Tablero.
 */
export const RUTA_IMPRIMIBLE_CONSOLIDADO = `${RUTA_IMPRIMIBLE}?desde=consola`;

/** La vista imprimible de una empresa: la consola de clientes la abre con `empresa_id` (HU-S01). */
export const rutaImprimible = (empresaId: string | null): string =>
  empresaId === null
    ? RUTA_IMPRIMIBLE
    : `${RUTA_IMPRIMIBLE}?empresa_id=${encodeURIComponent(empresaId)}`;

const conEmpresa = (empresaId: string | null) =>
  empresaId === null ? '' : `?empresa_id=${encodeURIComponent(empresaId)}`;

export const obtenerReporte = (empresaId: string | null) =>
  pedir<ReporteAvance>(`/reportes/avance${conEmpresa(empresaId)}`);

export const exportarReporte = (formato: 'pdf' | 'excel', empresaId: string | null) =>
  pedir<ExportacionReporte>(`/reportes/avance/${formato}`, {
    method: 'POST',
    body: JSON.stringify(empresaId === null ? {} : { empresa_id: empresaId }),
  });

export const obtenerExportacionReporte = (id: string) =>
  pedir<ExportacionReporte>(`/exportaciones/${encodeURIComponent(id)}`);

export const listarProgramados = (empresaId: string | null) =>
  pedir<{ datos: Programado[] }>(`/reportes/programados${conEmpresa(empresaId)}`);

export const crearProgramado = (d: {
  frecuencia: Frecuencia;
  formato: Formato;
  canal: Canal;
  destinatarios: string[];
  empresa_id?: string;
}) =>
  pedir<Programado>('/reportes/programados', {
    method: 'POST',
    body: JSON.stringify({ tipo: 'avance', ...d }),
  });

export const eliminarProgramado = (id: string) =>
  pedir<undefined>(`/reportes/programados/${encodeURIComponent(id)}`, { method: 'DELETE' });

const NUMERO = new Intl.NumberFormat('es-PE');
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

export const numero = (n: number): string => NUMERO.format(n);
export const porcentaje = (p: number | null): string => (p === null ? '—' : `${p} %`);
export const nota = (n: number | null): string => (n === null ? '—' : `${n.toFixed(1)}/20`);

/** «2026-12-04» → «04 dic 2026». */
export function fechaLarga(iso: string): string {
  const [anio, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia} ${MESES[Number(mes) - 1] ?? ''} ${anio}`;
}

/** Fecha y hora de Lima de un instante UTC: «14 dic 2026, 08:00». */
export function fechaHoraLima(iso: string): string {
  const lima = new Date(new Date(iso).getTime() - 5 * 3_600_000).toISOString();
  return `${fechaLarga(lima)}, ${lima.slice(11, 16)}`;
}

export const ETIQUETA_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: 'Semanal (lunes)',
  mensual: 'Mensual (día 1)',
};
export const ETIQUETA_FORMATO: Record<Formato, string> = {
  pdf: 'PDF',
  excel: 'Excel',
  pdf_excel: 'PDF + Excel',
};
export const ETIQUETA_CANAL: Record<Canal, string> = { correo: 'correo', whatsapp: 'WhatsApp' };

// ── «Por curso» y «Certificados y vencimientos» (T-83 #438; P-178 #433, P-183 #454) ──

export interface FilaCursoReporte {
  curso_id: string;
  titulo: string;
  obligatorio: boolean;
  alto_riesgo: boolean;
  inscritos: number;
  /** RN-REP-04; porcentaje null sin asignación obligatoria. */
  avance: Cumplimiento;
  evaluaciones: number;
  /** RN-CER-07; null sin notas. */
  aprobacion_pct: number | null;
  nota_promedio: number | null;
}

export interface ReporteCursos {
  fecha_corte: string;
  cursos: FilaCursoReporte[];
}

export interface ReporteCertificados {
  fecha_corte: string;
  /** Incluye los por vencer. */
  vigentes: number;
  por_vencer: number;
  vencidos: number;
  /** El mes en curso y los 11 siguientes («AAAA-MM»). */
  por_mes: { mes: string; cantidad: number }[];
  despues: number;
}

export const obtenerReporteCursos = (empresaId: string | null) =>
  pedir<ReporteCursos>(`/reportes/cursos${conEmpresa(empresaId)}`);

export const obtenerReporteCertificados = (empresaId: string | null) =>
  pedir<ReporteCertificados>(`/reportes/certificados${conEmpresa(empresaId)}`);

/** «2026-12» → «dic» y «dic 2026». */
export const mesCorto = (mes: string): string => MESES[Number(mes.slice(5, 7)) - 1] ?? '';
export const mesConAnio = (mes: string): string => `${mesCorto(mes)} ${mes.slice(0, 4)}`;
