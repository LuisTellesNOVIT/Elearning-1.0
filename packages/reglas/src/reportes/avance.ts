import { promedio } from '../certificacion/calificaciones.js';
import { fechaDeLima } from '../certificacion/certificado.js';
import { normalizarCorreo } from '../usuarios/correo.js';
import {
  conteoVencimientos,
  cumpleCurso,
  cumplimiento,
  type Cumplimiento,
  enUniverso,
  indicadoresCumplimiento,
  type ParTrabajadorCurso,
  parAtrasado,
} from './cumplimiento.js';

/**
 * Reporte de avance (HU-A10, #74; DF §5.10): los indicadores de P-100 (#198) sobre la misma función
 * de RN-REP-04 que el Tablero, el periodo y la programación de envíos de P-102 (#200).
 */

const DIA_MS = 86_400_000;
/** 08:00 de Lima (UTC−5, sin horario de verano) son las 13:00 UTC. */
const HORA_ENVIO_UTC = 13;

const isoDia = (d: Date): string => d.toISOString().slice(0, 10);

// ── Periodo (P-100, punto 1) ─────────────────────────────────────────────────

export type FrecuenciaReporte = 'semanal' | 'mensual';

export interface PeriodoReporte {
  /** Primer día del periodo (día de Lima, AAAA-MM-DD). */
  desde: string;
  /** Último día del periodo, incluido. */
  hasta: string;
}

/**
 * Periodo de las horas de capacitación. La fecha de corte es el momento en que se genera, en hora
 * de Lima. A pedido: del primer día del mes a la fecha de corte. En un envío programado: los 7 días
 * anteriores (semanal) o el mes anterior (mensual).
 */
export function periodoReporte(ahora: Date, frecuencia?: FrecuenciaReporte): PeriodoReporte {
  const hoy = fechaDeLima(ahora);
  const anio = hoy.getUTCFullYear();
  const mes = hoy.getUTCMonth();
  if (frecuencia === 'semanal') {
    return {
      desde: isoDia(new Date(hoy.getTime() - 7 * DIA_MS)),
      hasta: isoDia(new Date(hoy.getTime() - DIA_MS)),
    };
  }
  if (frecuencia === 'mensual') {
    return {
      desde: isoDia(new Date(Date.UTC(anio, mes - 1, 1))),
      hasta: isoDia(new Date(Date.UTC(anio, mes, 0))),
    };
  }
  return { desde: isoDia(new Date(Date.UTC(anio, mes, 1))), hasta: isoDia(hoy) };
}

// ── Programación (RN-REP-02, P-102) ──────────────────────────────────────────

/**
 * Próxima ejecución, siempre después de `ahora`: el próximo lunes (semanal) o el próximo día 1
 * (mensual), a las 08:00 de Lima. CP-REP-01: el sábado 12/12/2026 da el lunes 14/12/2026 y el
 * 01/01/2027.
 */
export function proximaEjecucion(frecuencia: FrecuenciaReporte, ahora: Date): Date {
  const hoy = fechaDeLima(ahora);
  if (frecuencia === 'semanal') {
    const dias = (1 - hoy.getUTCDay() + 7) % 7;
    const candidata = new Date(hoy.getTime() + dias * DIA_MS + HORA_ENVIO_UTC * 3_600_000);
    return candidata > ahora ? candidata : new Date(candidata.getTime() + 7 * DIA_MS);
  }
  const anio = hoy.getUTCFullYear();
  const mes = hoy.getUTCMonth();
  const candidata = new Date(Date.UTC(anio, mes, 1, HORA_ENVIO_UTC));
  return candidata > ahora ? candidata : new Date(Date.UTC(anio, mes + 1, 1, HORA_ENVIO_UTC));
}

export const MAXIMO_DESTINATARIOS_REPORTE = 10;

export const MENSAJES_REPORTE = {
  sinDestinatarios: 'Agrega al menos un destinatario.',
  demasiados: 'Puedes agregar hasta 10 destinatarios.',
  correoInvalido: (valor: string) => `${valor} no es un correo válido.`,
  sinWhatsapp: (celular: string) => `${celular} no aceptó recibir WhatsApp de la plataforma.`,
  soloAvance: 'Por ahora solo se programa el reporte de avance.',
  whatsappInactivo: 'WhatsApp no está activo en la plataforma.',
  eligeEmpresa: 'Elige la empresa.',
  empresaSuspendida: 'Empresa suspendida',
  muestra: (n: number) =>
    `Muestra de ${Math.min(n, MUESTRA_PDF)} de ${n.toLocaleString('es-PE')} trabajadores. El detalle completo va en el Excel.`,
} as const;

export interface ErrorDestinatario {
  /** Posición en la lista (0 en adelante) o null si es de la lista entera. */
  indice: number | null;
  mensaje: string;
}

/** Celular de WhatsApp como se guarda en usuario.celular: `+519XXXXXXXX`. */
export function celularWhatsapp(valor: string): string | null {
  const limpio = valor.replace(/[\s-]/g, '');
  if (/^\+519\d{8}$/.test(limpio)) return limpio;
  if (/^519\d{8}$/.test(limpio)) return `+${limpio}`;
  if (/^9\d{8}$/.test(limpio)) return `+51${limpio}`;
  return null;
}

/**
 * RN-REP-02 · Destinatarios de una programación: de 1 a 10. Por correo, correos válidos de cualquier
 * dominio, en minúscula y sin repetir (los repetidos se guardan una vez). Por WhatsApp, celulares
 * `+519XXXXXXXX`; que sean de usuarios activos de la empresa que aceptaron WhatsApp lo verifica la
 * API. Devuelve los destinatarios normalizados o los errores.
 */
export function validarDestinatarios(
  canal: 'correo' | 'whatsapp',
  destinatarios: readonly string[],
): { ok: true; valores: string[] } | { ok: false; errores: ErrorDestinatario[] } {
  const lista = destinatarios.map((d) => d.trim()).filter((d) => d !== '');
  if (lista.length === 0) {
    return { ok: false, errores: [{ indice: null, mensaje: MENSAJES_REPORTE.sinDestinatarios }] };
  }
  if (lista.length > MAXIMO_DESTINATARIOS_REPORTE) {
    return { ok: false, errores: [{ indice: null, mensaje: MENSAJES_REPORTE.demasiados }] };
  }
  const errores: ErrorDestinatario[] = [];
  const valores: string[] = [];
  lista.forEach((d, indice) => {
    if (canal === 'correo') {
      const r = normalizarCorreo(d);
      if (!r.ok) errores.push({ indice, mensaje: MENSAJES_REPORTE.correoInvalido(d) });
      else if (!valores.includes(r.valor)) valores.push(r.valor);
      return;
    }
    const celular = celularWhatsapp(d);
    if (celular === null) errores.push({ indice, mensaje: MENSAJES_REPORTE.sinWhatsapp(d) });
    else if (!valores.includes(celular)) valores.push(celular);
  });
  return errores.length > 0 ? { ok: false, errores } : { ok: true, valores };
}

// ── Indicadores del reporte (P-100, puntos 2 a 5) ────────────────────────────

/** Par de RN-REP-04 con lo que el reporte agrega: la nota de la fila de Calificaciones. */
export interface ParReporte extends ParTrabajadorCurso {
  /** nota_final de la matrícula de la fila (RN-CER-07, P-96); null sin nota. */
  nota: number | null;
  /** Trabajador eliminado (borrado lógico): no está en Calificaciones. */
  eliminado: boolean;
  /** usuario.area_id, para el cumplimiento por área. */
  area_id: string | null;
}

export interface TrabajadorDelReporte {
  usuario_id: string;
  nombre: string;
  nro_documento: string;
  cargo: string | null;
  sede: string | null;
  area: string | null;
}

export type EstadoTrabajadorReporte = 'al_dia' | 'atrasado' | 'vencido';

export const ETIQUETA_ESTADO_REPORTE: Readonly<Record<EstadoTrabajadorReporte, string>> = {
  al_dia: 'Al día',
  atrasado: 'Atrasado',
  vencido: 'Vencido',
};

export interface FilaTrabajadorReporte extends TrabajadorDelReporte {
  /** Cursos obligatorios que cumple y asignados, con su porcentaje entero. */
  avance: Cumplimiento;
  /** Sus certificados por vencer (todos sus cursos). */
  por_vencer: number;
  nota_promedio: number | null;
  estado: EstadoTrabajadorReporte;
}

/** Filas con nota que entran al promedio: las de Calificaciones (sin eliminados ni solo cerradas). */
export const notaPromedioPares = (pares: readonly ParReporte[]): number | null =>
  promedio(
    pares.flatMap((p) => (p.estado !== null && !p.eliminado && p.nota !== null ? [p.nota] : [])),
  );

/** Trabajadores del universo de RN-REP-04: activos con al menos un curso obligatorio. */
function trabajadoresDelUniverso(pares: readonly ParReporte[]): Set<string> {
  return new Set(pares.filter(enUniverso).map((p) => p.usuario_id));
}

/** Trabajadores con algún curso obligatorio en «Vencido» (P-100, «Con cursos vencidos»). */
function conObligatorioVencido(pares: readonly ParReporte[]): Set<string> {
  return new Set(
    pares.filter((p) => enUniverso(p) && p.estado === 'vencido').map((p) => p.usuario_id),
  );
}

/**
 * Detalle por trabajador (P-100, punto 5): los trabajadores activos con al menos un curso
 * obligatorio, de menor a mayor cumplimiento y luego por nombre. Estado: «Al día» (RN-REP-04),
 * «Vencido» (algún obligatorio en «Vencido») o «Atrasado» (los demás).
 */
export function detallePorTrabajador(
  pares: readonly ParReporte[],
  trabajadores: ReadonlyMap<string, TrabajadorDelReporte>,
  hoy: Date,
): FilaTrabajadorReporte[] {
  const porTrabajador = new Map<string, ParReporte[]>();
  for (const p of pares) {
    const lista = porTrabajador.get(p.usuario_id);
    if (lista === undefined) porTrabajador.set(p.usuario_id, [p]);
    else lista.push(p);
  }
  const filas: FilaTrabajadorReporte[] = [];
  for (const [usuarioId, suyos] of porTrabajador) {
    const universo = suyos.filter(enUniverso);
    const datos = trabajadores.get(usuarioId);
    if (universo.length === 0 || datos === undefined) continue;
    const vencido = universo.some((p) => p.estado === 'vencido');
    const atrasado = universo.some((p) => parAtrasado(p, hoy));
    filas.push({
      ...datos,
      avance: cumplimiento(suyos),
      por_vencer: conteoVencimientos(suyos).por_vencer,
      nota_promedio: notaPromedioPares(suyos),
      estado: vencido ? 'vencido' : atrasado ? 'atrasado' : 'al_dia',
    });
  }
  return filas.sort(
    (a, b) =>
      (a.avance.porcentaje ?? 0) - (b.avance.porcentaje ?? 0) ||
      a.nombre.localeCompare(b.nombre, 'es') ||
      a.usuario_id.localeCompare(b.usuario_id),
  );
}

export interface GrupoReporte extends Cumplimiento {
  /** Trabajadores del universo en el grupo. */
  trabajadores: number;
  /** Certificados vencidos del grupo (RN-CER-04, como el Tablero). */
  vencidos: number;
  nota_promedio: number | null;
}

/** Cumplimiento por área o por sede (P-100, punto 3): la fórmula de RN-REP-04 agrupada. */
export function porGrupo(
  pares: readonly ParReporte[],
  clave: 'area_id' | 'sede_id',
): ({ id: string | null } & GrupoReporte)[] {
  const grupos = new Map<string | null, ParReporte[]>();
  for (const p of pares) {
    const id = p[clave];
    const lista = grupos.get(id);
    if (lista === undefined) grupos.set(id, [p]);
    else lista.push(p);
  }
  return [...grupos.entries()]
    .map(([id, lista]) => ({
      id,
      ...cumplimiento(lista),
      trabajadores: trabajadoresDelUniverso(lista).size,
      vencidos: conteoVencimientos(lista).vencidos,
      nota_promedio: notaPromedioPares(lista),
    }))
    .filter((g) => g.asignados > 0);
}

/** Matrícula aprobada con su certificado, para las horas de capacitación del periodo. */
export interface AprobacionReporte {
  usuario_id: string;
  /** certificado.emitido_en: el día en que aprobó (DATE de Lima). */
  emitido_en: Date;
  duracion_min: number;
}

export interface IndicadoresAvance {
  cumplimiento: Cumplimiento;
  /** «X de N»: N son los trabajadores activos con al menos un curso obligatorio. */
  trabajadores: { trabajadores: number; al_dia: number };
  /** Trabajadores con algún curso obligatorio en «Vencido». */
  con_cursos_vencidos: number;
  /** Los mismos vencidos y por vencer del Tablero (RN-CER-04). */
  vencimientos: { vencidos: number; por_vencer: number };
  /** Suma de curso.duracion_min de lo aprobado en el periodo, en horas con un decimal. */
  horas: { total: number; por_trabajador: number | null };
  /** El «Promedio general» de Calificaciones (P-107 #205). */
  nota_promedio: number | null;
  cursos_activos: { total: number; obligatorios: number };
  /** Certificados vigentes y por vencer de los trabajadores activos. */
  certificados_vigentes: number;
}

const unDecimal = (n: number): number => Math.round(n * 10) / 10;

/**
 * Indicadores clave del reporte (P-100, punto 2). Cumplimiento, al día, vencidos y por vencer salen
 * de `indicadoresCumplimiento`, igual que el Tablero (RN-REP-04, CP-REP-08).
 */
export function indicadoresAvance(entrada: {
  pares: readonly ParReporte[];
  hoy: Date;
  periodo: PeriodoReporte;
  aprobaciones: readonly AprobacionReporte[];
  /** Cursos con al menos una matrícula no cerrada en el alcance. */
  cursosActivos: readonly { curso_id: string; obligatorio: boolean }[];
}): IndicadoresAvance {
  const base = indicadoresCumplimiento(entrada.pares, entrada.hoy);
  const activos = new Set(entrada.pares.filter((p) => p.usuario_activo).map((p) => p.usuario_id));
  const desde = new Date(`${entrada.periodo.desde}T00:00:00Z`).getTime();
  const hasta = new Date(`${entrada.periodo.hasta}T00:00:00Z`).getTime();
  const minutos = entrada.aprobaciones
    .filter((a) => {
      const t = a.emitido_en.getTime();
      return activos.has(a.usuario_id) && t >= desde && t <= hasta;
    })
    .reduce((suma, a) => suma + a.duracion_min, 0);
  const horas = unDecimal(minutos / 60);
  const n = base.trabajadores.trabajadores;
  const cursos = new Map(entrada.cursosActivos.map((c) => [c.curso_id, c.obligatorio]));
  const vistos = new Set<string>();
  const vigentes = entrada.pares.filter((p) => {
    const clave = `${p.usuario_id}|${p.curso_id}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return p.usuario_activo && cumpleCurso(p.estado);
  }).length;
  return {
    cumplimiento: base.cumplimiento,
    trabajadores: base.trabajadores,
    con_cursos_vencidos: conObligatorioVencido(entrada.pares).size,
    vencimientos: base.vencimientos,
    horas: { total: horas, por_trabajador: n === 0 ? null : unDecimal(horas / n) },
    nota_promedio: notaPromedioPares(entrada.pares),
    cursos_activos: {
      total: cursos.size,
      obligatorios: [...cursos.values()].filter(Boolean).length,
    },
    certificados_vigentes: vigentes,
  };
}

/** En el PDF van los 10 trabajadores de menor cumplimiento (P-100, punto 5). */
export const MUESTRA_PDF = 10;

/** «8/10 · 80 %» (P-100, punto 5). */
export const textoAvance = (c: Cumplimiento): string =>
  `${c.cumplen}/${c.asignados} · ${c.porcentaje === null ? '—' : `${c.porcentaje} %`}`;

/** «15.8/20» o «—». */
export const textoNota = (nota: number | null): string =>
  nota === null ? '—' : `${nota.toFixed(1)}/20`;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

/** «2026-07-01» → «01 jul 2026», como el formato del entregable. */
export function fechaReporte(iso: string): string {
  const [anio, mes, dia] = iso.split('-');
  return `${dia} ${MESES[Number(mes) - 1] ?? ''} ${anio}`;
}

/** «01 jul 2026 – 24 jul 2026». */
export const textoPeriodo = (p: PeriodoReporte): string =>
  `${fechaReporte(p.desde)} – ${fechaReporte(p.hasta)}`;

/** Nota legal del formato (RN-REP-03, P-100 punto 6). */
export const NOTA_CUMPLIMIENTO_LEY =
  'Este reporte constituye evidencia del programa de capacitación en Seguridad y Salud en el Trabajo conforme a la Ley N.º 29783 y su reglamento. Los certificados son verificables por código QR en la plataforma NOVIT Learning.';

export const PIE_NOVIT = 'Plataforma operada por NOVIT Learning';
