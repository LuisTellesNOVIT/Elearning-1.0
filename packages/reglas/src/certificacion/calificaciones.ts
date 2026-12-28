import {
  type EstadoVisible,
  ETIQUETA_ESTADO_VISIBLE,
  normalizarBusqueda,
} from '../matricula/matricula.js';
import { exito, fallo, type Resultado } from '../resultado.js';
import { requiereAccion } from './calificacion.js';
import { fechaCorta } from './certificado.js';

/**
 * Pantalla Calificaciones y sus exportaciones (HU-A06, #72): filtros, indicadores, gráficos, orden,
 * vista por trabajador, columnas del Excel y del CSV (RN-CER-07 a RN-CER-09). Con las propuestas de
 * P-96 (#194, una fila por trabajador y curso), P-97 (#195, revocado) y P-107 (#205, fórmulas, CSV y
 * supervisor). Cada fila ya trae su estado de `calificacionTrabajadorCurso` (RN-CER-07, T-23 #192).
 */

/** Una fila de Calificaciones: un trabajador en un curso (P-96, punto 1). */
export interface FilaCalificaciones {
  /** Matrícula de la que salen avance, nota, intentos y fecha de evaluación (P-96, punto 3). */
  matricula_id: string;
  usuario_id: string;
  nro_documento: string;
  trabajador: string;
  /** puesto.nombre */
  cargo: string | null;
  sede_id: string | null;
  sede: string | null;
  empresa_id: string;
  empresa: string;
  curso_id: string;
  curso: string;
  /** Curso obligatorio para el trabajador (P-76 #154). */
  obligatorio: boolean;
  /** 0–100 */
  avance_pct: number;
  nota_final: number | null;
  /** matricula.nota_minima de la fila (RN-EVA-04, decisión #21; P-107, punto 3). */
  nota_minima: number;
  intentos: number;
  /** Fecha límite de la matrícula que se cursa: la de recertificación, si está abierta. */
  fecha_limite: Date | null;
  estado: EstadoVisible;
  /** «Puede volver a rendir el {fecha}» (RN-CER-07, decisión #29). */
  puede_rendir_desde: Date | null;
  /** Día de la evaluación (DATE a medianoche UTC). */
  fecha_evaluacion: Date | null;
  vence_en: Date | null;
  dias_para_vencer: number | null;
  certificado_id: string | null;
  certificado_codigo: string | null;
  /** El certificado más reciente está revocado: «Vencido» con «Revocado» (P-97, punto 2). */
  certificado_revocado: boolean;
  /** Matrícula de recertificación abierta (P-96, punto 4): solo en la vista expandida. */
  recertificacion: { estado: EstadoVisible; avance_pct: number } | null;
}

/** Filtro de estado: los de RN-CER-07, «Requieren acción» o todos (DF §5.6). */
export type FiltroEstado = EstadoVisible | 'requieren_accion' | 'todos';

export const FILTROS_ESTADO: readonly FiltroEstado[] = [
  'todos',
  'requieren_accion',
  'aprobado',
  'por_vencer',
  'vencido',
  'desaprobado',
  'en_curso',
  'no_iniciado',
];

export const ETIQUETA_FILTRO_ESTADO: Readonly<Record<FiltroEstado, string>> = {
  todos: 'Todos',
  requieren_accion: 'Requieren acción',
  ...ETIQUETA_ESTADO_VISIBLE,
};

export interface FiltrosCalificaciones {
  /** Nombre o DNI. */
  q?: string;
  curso_id?: string;
  sede_id?: string;
  estado?: FiltroEstado;
}

/** ¿Hay algún filtro activo? Con filtros aparece «Exportar solo lo filtrado» (DF §5.6). */
export const hayFiltros = (f: FiltrosCalificaciones): boolean =>
  (f.q ?? '').trim() !== '' ||
  f.curso_id !== undefined ||
  f.sede_id !== undefined ||
  (f.estado !== undefined && f.estado !== 'todos');

const coincideEstado = (fila: FilaCalificaciones, estado: FiltroEstado | undefined): boolean => {
  if (estado === undefined || estado === 'todos') return true;
  if (estado === 'requieren_accion') return requiereAccion(fila.estado);
  return fila.estado === estado;
};

const coincideTexto = (fila: FilaCalificaciones, q: string): boolean => {
  if (q === '') return true;
  return (
    normalizarBusqueda(fila.trabajador).includes(q) ||
    fila.nro_documento.includes(q.replace(/\s/g, ''))
  );
};

/** Filtros de la pantalla; `omitir` deja fuera uno, para los chips y los gráficos (CP-CAL-02). */
export function filtrarCalificaciones(
  filas: readonly FilaCalificaciones[],
  filtros: FiltrosCalificaciones,
  omitir: readonly ('curso' | 'sede' | 'estado')[] = [],
): FilaCalificaciones[] {
  const q = normalizarBusqueda(filtros.q ?? '');
  return filas.filter(
    (f) =>
      coincideTexto(f, q) &&
      (omitir.includes('curso') ||
        filtros.curso_id === undefined ||
        f.curso_id === filtros.curso_id) &&
      (omitir.includes('sede') || filtros.sede_id === undefined || f.sede_id === filtros.sede_id) &&
      (omitir.includes('estado') || coincideEstado(f, filtros.estado)),
  );
}

// ── Indicadores y gráficos (P-107, puntos 2 a 6) ─────────────────────────────

/** Rangos de la distribución con decimales: 0.0–10.9, 11.0–13.9, 14.0–16.9 y 17.0–20.0. */
export const RANGOS_NOTA = [
  { etiqueta: '0–10', desde: 0, hasta: 11 },
  { etiqueta: '11–13', desde: 11, hasta: 14 },
  { etiqueta: '14–16', desde: 14, hasta: 17 },
  { etiqueta: '17–20', desde: 17, hasta: Number.POSITIVE_INFINITY },
] as const;

/** Índice del rango de una nota (0 a 3). */
export const rangoDeNota = (nota: number): number =>
  RANGOS_NOTA.findIndex((r) => nota >= r.desde && nota < r.hasta);

/** Aprobó: nota ≥ su propia nota mínima (P-107, punto 3). */
export const notaAprobada = (f: Pick<FilaCalificaciones, 'nota_final' | 'nota_minima'>): boolean =>
  f.nota_final !== null && f.nota_final >= f.nota_minima;

/** Promedio con un decimal; null sin notas. */
export function promedio(notas: readonly number[]): number | null {
  if (notas.length === 0) return null;
  const suma = notas.reduce((a, n) => a + n, 0);
  return Math.round((suma / notas.length) * 10) / 10;
}

/** Porcentaje entero; null sin base. */
export const porcentaje = (parte: number, total: number): number | null =>
  total === 0 ? null : Math.round((parte / total) * 100);

export interface IndicadoresCalificaciones {
  /** Promedio general de las filas con nota, con un decimal. */
  promedio: number | null;
  /** Filas con nota («de 20 · N evaluaciones»). */
  evaluaciones: number;
  aprobados: number;
  aprobacion_pct: number | null;
  /** Filas «Desaprobado» («deben volver a rendir»). */
  desaprobados: number;
  recertificacion: { total: number; vencidos: number; por_vencer: number };
  pendientes: { total: number; en_curso: number; no_iniciado: number };
}

export function indicadores(filas: readonly FilaCalificaciones[]): IndicadoresCalificaciones {
  const conNota = filas.filter((f) => f.nota_final !== null);
  const aprobados = conNota.filter(notaAprobada).length;
  const cuenta = (e: EstadoVisible) => filas.filter((f) => f.estado === e).length;
  const vencidos = cuenta('vencido');
  const porVencer = cuenta('por_vencer');
  const enCurso = cuenta('en_curso');
  const noIniciado = cuenta('no_iniciado');
  return {
    promedio: promedio(conNota.map((f) => f.nota_final as number)),
    evaluaciones: conNota.length,
    aprobados,
    aprobacion_pct: porcentaje(aprobados, conNota.length),
    desaprobados: cuenta('desaprobado'),
    recertificacion: { total: vencidos + porVencer, vencidos, por_vencer: porVencer },
    pendientes: { total: enCurso + noIniciado, en_curso: enCurso, no_iniciado: noIniciado },
  };
}

/** Distribución de notas por rango, sobre las filas con nota (P-107, punto 5). */
export function distribucion(
  filas: readonly FilaCalificaciones[],
): { rango: string; cantidad: number }[] {
  const conteo = RANGOS_NOTA.map(() => 0);
  for (const f of filas) {
    if (f.nota_final === null) continue;
    const i = rangoDeNota(f.nota_final);
    if (i >= 0) conteo[i] = (conteo[i] ?? 0) + 1;
  }
  return RANGOS_NOTA.map((r, i) => ({ rango: r.etiqueta, cantidad: conteo[i] ?? 0 }));
}

export interface AprobacionGrupo {
  id: string;
  nombre: string;
  /** Filas con nota del grupo. */
  evaluaciones: number;
  aprobacion_pct: number | null;
  promedio: number | null;
}

/** Aprobación por curso o por sede (P-107, punto 6), ordenada por nombre. */
export function aprobacionPor(
  filas: readonly FilaCalificaciones[],
  clave: 'curso' | 'sede',
): AprobacionGrupo[] {
  const grupos = new Map<string, { nombre: string; filas: FilaCalificaciones[] }>();
  for (const f of filas) {
    const id = clave === 'curso' ? f.curso_id : f.sede_id;
    if (id === null) continue;
    const nombre = (clave === 'curso' ? f.curso : f.sede) ?? '';
    const g = grupos.get(id) ?? { nombre, filas: [] };
    g.filas.push(f);
    grupos.set(id, g);
  }
  return [...grupos.entries()]
    .map(([id, g]) => {
      const conNota = g.filas.filter((f) => f.nota_final !== null);
      return {
        id,
        nombre: g.nombre,
        evaluaciones: conNota.length,
        aprobacion_pct: porcentaje(conNota.filter(notaAprobada).length, conNota.length),
        promedio: promedio(conNota.map((f) => f.nota_final as number)),
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

export interface ResumenCalificaciones {
  indicadores: IndicadoresCalificaciones;
  distribucion: { rango: string; cantidad: number }[];
  /** Sin el filtro de curso: el gráfico sigue mostrando todos los cursos (CP-CAL-02). */
  por_curso: AprobacionGrupo[];
  /** Sin el filtro de sede. */
  por_sede: AprobacionGrupo[];
  /** Chips de estado: cuenta con los demás filtros, sin el de estado (prototipo). */
  estados: { estado: FiltroEstado; etiqueta: string; cantidad: number }[];
  /** Filas que cumplen los filtros (las del CSV, CP-CAL-05). */
  filas_filtradas: number;
  /** Todas las filas del alcance (las del Excel, CP-CAL-04). */
  filas_total: number;
  hay_filtros: boolean;
}

/** GET /calificaciones/resumen (P-107). */
export function resumenCalificaciones(
  todas: readonly FilaCalificaciones[],
  filtros: FiltrosCalificaciones,
): ResumenCalificaciones {
  const filtradas = filtrarCalificaciones(todas, filtros);
  const sinEstado = filtrarCalificaciones(todas, filtros, ['estado']);
  return {
    indicadores: indicadores(filtradas),
    distribucion: distribucion(filtradas),
    por_curso: aprobacionPor(filtrarCalificaciones(todas, filtros, ['curso']), 'curso'),
    por_sede: aprobacionPor(filtrarCalificaciones(todas, filtros, ['sede']), 'sede'),
    estados: FILTROS_ESTADO.map((estado) => ({
      estado,
      etiqueta: ETIQUETA_FILTRO_ESTADO[estado],
      cantidad: sinEstado.filter((f) => coincideEstado(f, estado)).length,
    })),
    filas_filtradas: filtradas.length,
    filas_total: todas.length,
    hay_filtros: hayFiltros(filtros),
  };
}

// ── Orden y vista por trabajador (P-107, punto 7) ────────────────────────────

/** Urgencia para «el estado más urgente» del trabajador (prototipo). */
export const URGENCIA_ESTADO: Readonly<Record<EstadoVisible, number>> = {
  vencido: 0,
  desaprobado: 1,
  por_vencer: 2,
  en_curso: 3,
  no_iniciado: 4,
  aprobado: 5,
};

const compararTexto = (a: string, b: string): number => a.localeCompare(b, 'es');

/** Primero las filas en «Requieren acción», después por nombre del trabajador y por curso. */
export function ordenarFilas(filas: readonly FilaCalificaciones[]): FilaCalificaciones[] {
  return [...filas].sort(
    (a, b) =>
      Number(requiereAccion(b.estado)) - Number(requiereAccion(a.estado)) ||
      compararTexto(a.trabajador, b.trabajador) ||
      a.usuario_id.localeCompare(b.usuario_id) ||
      compararTexto(a.curso, b.curso),
  );
}

export interface TrabajadorCalificaciones {
  usuario_id: string;
  nro_documento: string;
  trabajador: string;
  cargo: string | null;
  sede: string | null;
  empresa_id: string;
  empresa: string;
  /** Estado más urgente de sus cursos. */
  estado: EstadoVisible;
  requiere_accion: boolean;
  /** Promedio de sus notas, con un decimal. */
  promedio: number | null;
  /** Cursos «Aprobado» o «Por vencer» («{n}/{total} cursos al día»). */
  cursos_al_dia: number;
  cursos: FilaCalificaciones[];
}

/**
 * Vista «Por trabajador»: una fila por trabajador con sus cursos que cumplen los filtros. Primero los
 * que tienen algún curso en «Requieren acción», después por nombre.
 */
export function agruparPorTrabajador(
  filas: readonly FilaCalificaciones[],
): TrabajadorCalificaciones[] {
  const porUsuario = new Map<string, FilaCalificaciones[]>();
  for (const f of filas) {
    const lista = porUsuario.get(f.usuario_id) ?? [];
    lista.push(f);
    porUsuario.set(f.usuario_id, lista);
  }
  const trabajadores = [...porUsuario.values()].map((cursos): TrabajadorCalificaciones => {
    const ordenados = ordenarFilas(cursos);
    const primero = ordenados[0] as FilaCalificaciones;
    const estado = ordenados.reduce<EstadoVisible>(
      (peor, f) => (URGENCIA_ESTADO[f.estado] < URGENCIA_ESTADO[peor] ? f.estado : peor),
      primero.estado,
    );
    const notas = ordenados.flatMap((f) => (f.nota_final === null ? [] : [f.nota_final]));
    return {
      usuario_id: primero.usuario_id,
      nro_documento: primero.nro_documento,
      trabajador: primero.trabajador,
      cargo: primero.cargo,
      sede: primero.sede,
      empresa_id: primero.empresa_id,
      empresa: primero.empresa,
      estado,
      requiere_accion: ordenados.some((f) => requiereAccion(f.estado)),
      promedio: promedio(notas),
      cursos_al_dia: ordenados.filter((f) => f.estado === 'aprobado' || f.estado === 'por_vencer')
        .length,
      cursos: ordenados,
    };
  });
  return trabajadores.sort(
    (a, b) =>
      Number(b.requiere_accion) - Number(a.requiere_accion) ||
      compararTexto(a.trabajador, b.trabajador) ||
      a.usuario_id.localeCompare(b.usuario_id),
  );
}

/** 50 por página (P-107, punto 7). */
export const POR_PAGINA_CALIFICACIONES = 50;

// ── Columnas del Excel y del CSV (RN-CER-08; P-107, punto 8) ─────────────────

/** Encabezados en el orden de RN-CER-08, con los nombres de plantillas/ejemplo-export-calificaciones.xlsx. */
export const COLUMNAS_CALIFICACIONES = [
  'DNI',
  'Trabajador',
  'Cargo',
  'Sede',
  'Curso',
  'Obligatorio',
  'Avance %',
  'Nota final (0-20)',
  'Intentos',
  'Estado',
  'Fecha de evaluación',
  'Vence recertificación',
  'Días para vencer',
  'Certificado',
] as const;

/** dd/mm/aaaa del día de Lima de un instante (UTC−5, sin horario de verano). */
export const fechaCortaLima = (instante: Date): string =>
  fechaCorta(new Date(instante.getTime() - 5 * 3_600_000));

/** «Puede volver a rendir el {fecha}» (RN-CER-07). */
export const textoPuedeRendir = (desde: Date): string =>
  `Puede volver a rendir el ${fechaCortaLima(desde)}`;

/**
 * Texto de la columna Estado: la etiqueta de RN-CER-07 y, si corresponde, «Puede volver a rendir el
 * {fecha}» (RN-CER-07: «En Calificaciones y en el Excel se agrega…»).
 */
export function textoEstado(f: Pick<FilaCalificaciones, 'estado' | 'puede_rendir_desde'>): string {
  const etiqueta = ETIQUETA_ESTADO_VISIBLE[f.estado];
  return f.puede_rendir_desde === null
    ? etiqueta
    : `${etiqueta} · ${textoPuedeRendir(f.puede_rendir_desde)}`;
}

/** Columna Certificado: el código, o «Revocado» (P-97, punto 2). */
export const textoCertificado = (
  f: Pick<FilaCalificaciones, 'certificado_codigo' | 'certificado_revocado'>,
): string => (f.certificado_revocado ? 'Revocado' : (f.certificado_codigo ?? ''));

/** Valores de una fila del CSV en el orden de COLUMNAS_CALIFICACIONES (texto). */
export function valoresCsv(f: FilaCalificaciones): string[] {
  return [
    f.nro_documento,
    f.trabajador,
    f.cargo ?? '',
    f.sede ?? '',
    f.curso,
    f.obligatorio ? 'Sí' : 'No',
    String(f.avance_pct),
    f.nota_final === null ? '' : f.nota_final.toFixed(1),
    f.intentos === 0 ? '' : String(f.intentos),
    textoEstado(f),
    f.fecha_evaluacion === null ? '' : fechaCorta(f.fecha_evaluacion),
    f.vence_en === null ? '' : fechaCorta(f.vence_en),
    f.dias_para_vencer === null ? '' : String(f.dias_para_vencer),
    textoCertificado(f),
  ];
}

/** Un número (p. ej. «-3» días para vencer) no es una fórmula: se deja como está. */
const NUMERO = /^-?\d+(?:\.\d+)?$/;

/**
 * Neutraliza una fórmula (inyección CSV, #95 B6): si el valor empieza con «=», «+», «-», «@»,
 * tabulación o retorno de carro, se le antepone «'» para que Excel lo lea como texto. Sede, puesto
 * y curso son texto libre: un «=HYPERLINK(…)» se ejecutaría al abrir el archivo.
 */
export function neutralizarFormula(v: string): string {
  return /^[=+\-@\t\r]/.test(v) && !NUMERO.test(v) ? `'${v}` : v;
}

const celdaCsv = (v: string): string => `"${neutralizarFormula(v).replace(/"/g, '""')}"`;

/**
 * CSV filtrado (CP-CAL-05; P-107, punto 8): las columnas del Excel, separador «;», UTF-8 con BOM
 * (para que Excel lea las tildes) y saltos CRLF.
 * `titulo` dice cada encabezado con las palabras de la marca (T-172 #625).
 */
export function generarCsvCalificaciones(
  filas: readonly FilaCalificaciones[],
  titulo: (columna: string) => string = (c) => c,
): string {
  const lineas = [COLUMNAS_CALIFICACIONES.map((c) => celdaCsv(titulo(c))).join(';')];
  for (const f of filas) lineas.push(valoresCsv(f).map(celdaCsv).join(';'));
  return `\uFEFF${lineas.join('\r\n')}\r\n`;
}

// ── Exportación (RN-CER-09; exportacion.estado, trabajo_estado) ──────────────

/** Más de 5,000 filas: se avisa por correo con un enlace que vence a las 24 horas (RN-CER-09). */
export const UMBRAL_EXPORTACION_POR_CORREO = 5000;

export const exportacionPorCorreo = (filas: number): boolean =>
  filas > UMBRAL_EXPORTACION_POR_CORREO;

/** El archivo vence a las 24 horas (03 §4.6 exportacion.expira_en). */
export const VIGENCIA_EXPORTACION_HORAS = 24;

export const MENSAJES_EXPORTACION = {
  porCorreo: 'Te enviaremos el archivo por correo',
  /** P-99 (#197): AA y SA indican la empresa. */
  eligeEmpresa: 'Elige la empresa.',
  vencida: 'El archivo de la exportación venció. Vuelve a exportar.',
  claveUsada: 'Esa clave de idempotencia ya se usó en otra exportación.',
  claveFormato: 'La clave de idempotencia debe ser un UUID.',
  transicion: 'La exportación no puede pasar a ese estado.',
} as const;

export type EstadoTrabajo = 'pendiente' | 'procesando' | 'lista' | 'fallida';

/** pendiente → procesando → lista | fallida (issue #72, «Estados»). */
export const TRANSICIONES_EXPORTACION: Readonly<Record<EstadoTrabajo, readonly EstadoTrabajo[]>> = {
  pendiente: ['procesando'],
  procesando: ['lista', 'fallida'],
  lista: [],
  fallida: [],
};

/** Otra transición responde 409 TRANSICION_INVALIDA (08). */
export function transicionExportacion(
  de: EstadoTrabajo,
  a: EstadoTrabajo,
): Resultado<EstadoTrabajo> {
  if (TRANSICIONES_EXPORTACION[de].includes(a)) return exito(a);
  return fallo({
    regla: '08',
    codigo: 'TRANSICION_INVALIDA',
    mensaje: MENSAJES_EXPORTACION.transicion,
  });
}
