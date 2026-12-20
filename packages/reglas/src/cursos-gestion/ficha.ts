import { normalizarBusqueda } from '../matricula/matricula.js';
import type { ErrorDeRegla } from '../resultado.js';

/**
 * RN-CUR-11 · Ficha del curso (T-80 #435; P-178 #433, puntos 2 y 12). Instructor, «Lo que
 * aprenderás», «Habilidades que ganarás» y video de presentación son opcionales: sin dato no se
 * muestran. Cambiarlos no crea versión (decisión #158), como la descripción o la portada.
 */

export const LIMITES_FICHA = {
  /** instructor_nombre e instructor_cargo: VARCHAR(120). */
  instructor: 120,
  /** Puntos de «Lo que aprenderás» (CHECK en SQL). */
  aprendizajes: 8,
  /** Caracteres de cada punto. */
  aprendizaje: 200,
  /** Habilidades (CHECK en SQL). */
  habilidades: 10,
  /** Caracteres de cada habilidad. */
  habilidad: 40,
} as const;

/** Mensajes de RN-CUR-11 (propuestos en T-80 #435). */
export const MENSAJES_FICHA = {
  instructorNombre: 'El nombre del instructor admite hasta 120 caracteres.',
  instructorCargo: 'El cargo del instructor admite hasta 120 caracteres.',
  cargoSinNombre: 'Escribe el nombre del instructor.',
  aprendizajes: 'Escribe hasta 8 puntos en «Lo que aprenderás».',
  aprendizaje: 'Cada punto de «Lo que aprenderás» admite hasta 200 caracteres.',
  habilidades: 'Escribe hasta 10 habilidades.',
  habilidad: 'Cada habilidad admite hasta 40 caracteres.',
  video: 'El video de presentación debe ser un video subido a este curso.',
} as const;

export type CampoFicha =
  | 'instructor_nombre'
  | 'instructor_cargo'
  | 'aprendizajes'
  | 'habilidades'
  | 'video_presentacion_recurso_id';

const limpiar = (texto: string): string => texto.trim().replace(/\s+/g, ' ');

/** Texto opcional: vacío o solo espacios es «sin dato» (null). */
export function textoOpcional(texto: string | null | undefined): string | null {
  if (texto === null || texto === undefined) return null;
  const limpio = limpiar(texto);
  return limpio === '' ? null : limpio;
}

/**
 * Lista de la ficha: sin espacios en los extremos, sin vacíos y sin repetidos (sin distinguir
 * mayúsculas ni tildes, se queda el primero).
 */
export function listaFicha(items: readonly string[]): string[] {
  const vistos = new Set<string>();
  const salida: string[] = [];
  for (const item of items) {
    const limpio = limpiar(item);
    const clave = normalizarBusqueda(limpio);
    if (limpio === '' || vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push(limpio);
  }
  return salida;
}

export interface FichaEntrada {
  instructor_nombre?: string | null;
  instructor_cargo?: string | null;
  aprendizajes?: readonly string[];
  habilidades?: readonly string[];
}

/** Resultado de RN-CUR-11: el error trae el campo para el 422. */
export type ResultadoFicha =
  | { readonly ok: true; readonly valor: FichaNormalizada }
  | { readonly ok: false; readonly error: ErrorDeRegla; readonly campo: CampoFicha };

export interface FichaNormalizada {
  instructor_nombre?: string | null;
  instructor_cargo?: string | null;
  aprendizajes?: string[];
  habilidades?: string[];
}

/**
 * RN-CUR-11 · Normaliza lo que llega en PATCH /cursos/{id}. Solo trae los campos enviados. El cargo
 * sin nombre no se admite: la ficha muestra al instructor por su nombre. `actual` es el nombre que
 * ya tiene el curso, para editar solo el cargo.
 */
export function normalizarFicha(
  entrada: FichaEntrada,
  actual: { instructor_nombre: string | null } = { instructor_nombre: null },
): ResultadoFicha {
  const salida: FichaNormalizada = {};
  const error = (campo: CampoFicha, mensaje: string): ResultadoFicha => ({
    ok: false,
    error: { regla: 'RN-CUR-11', codigo: 'VALIDACION', mensaje },
    campo,
  });

  if (entrada.instructor_nombre !== undefined) {
    const nombre = textoOpcional(entrada.instructor_nombre);
    if (nombre !== null && nombre.length > LIMITES_FICHA.instructor) {
      return error('instructor_nombre', MENSAJES_FICHA.instructorNombre);
    }
    salida.instructor_nombre = nombre;
  }
  if (entrada.instructor_cargo !== undefined) {
    const cargo = textoOpcional(entrada.instructor_cargo);
    if (cargo !== null && cargo.length > LIMITES_FICHA.instructor) {
      return error('instructor_cargo', MENSAJES_FICHA.instructorCargo);
    }
    salida.instructor_cargo = cargo;
  }
  const nombreFinal =
    salida.instructor_nombre !== undefined ? salida.instructor_nombre : actual.instructor_nombre;
  if (nombreFinal === null) {
    // Sin nombre no queda cargo: si llega un cargo, es un error; si se borró el nombre, se borra.
    if (salida.instructor_cargo !== undefined && salida.instructor_cargo !== null) {
      return error('instructor_nombre', MENSAJES_FICHA.cargoSinNombre);
    }
    if (salida.instructor_nombre === null) salida.instructor_cargo = null;
  }

  if (entrada.aprendizajes !== undefined) {
    const lista = listaFicha(entrada.aprendizajes);
    if (lista.length > LIMITES_FICHA.aprendizajes) {
      return error('aprendizajes', MENSAJES_FICHA.aprendizajes);
    }
    if (lista.some((a) => a.length > LIMITES_FICHA.aprendizaje)) {
      return error('aprendizajes', MENSAJES_FICHA.aprendizaje);
    }
    salida.aprendizajes = lista;
  }
  if (entrada.habilidades !== undefined) {
    const lista = listaFicha(entrada.habilidades);
    if (lista.length > LIMITES_FICHA.habilidades) {
      return error('habilidades', MENSAJES_FICHA.habilidades);
    }
    if (lista.some((h) => h.length > LIMITES_FICHA.habilidad)) {
      return error('habilidades', MENSAJES_FICHA.habilidad);
    }
    salida.habilidades = lista;
  }
  return { ok: true, valor: salida };
}

/** Iniciales del instructor para el avatar de la ficha («Ing. Lucía Paredes» → «LP»). */
export function inicialesInstructor(nombre: string): string {
  const palabras = limpiar(nombre)
    .split(' ')
    .filter((p) => p !== '' && !/\.$/.test(p));
  const elegidas = palabras.length > 1 ? [palabras[0], palabras.at(-1)] : palabras.slice(0, 1);
  return elegidas
    .map((p) => (p ?? '').charAt(0).toLocaleUpperCase('es-PE'))
    .join('')
    .slice(0, 2);
}

// ── Historial de versiones (P-178, punto 12) ────────────────────────────────

export interface VersionHistorial {
  version: number;
  /** ISO 8601; null si el registro de auditoría ya no existe (se borra a los 2 años, RN-SEG-12). */
  fecha: string | null;
  actual: boolean;
}

/**
 * «Historial de versiones» del editor, de la más reciente a la primera. La versión 1 lleva la fecha
 * de la primera publicación (o la de creación, si nunca se publicó); cada versión siguiente, la del
 * registro `curso.version` que la creó (RN-CUR-05). Una versión sin registro va sin fecha.
 */
export function historialDeVersiones(d: {
  versionActual: number;
  creadoEn: Date;
  primeraPublicacion: Date | null;
  cambios: readonly { version: number; fecha: Date }[];
}): VersionHistorial[] {
  const fechas = new Map<number, Date>();
  for (const c of d.cambios) {
    if (!Number.isInteger(c.version) || c.version < 2) continue;
    const previa = fechas.get(c.version);
    if (previa === undefined || c.fecha < previa) fechas.set(c.version, c.fecha);
  }
  fechas.set(1, d.primeraPublicacion ?? d.creadoEn);
  const salida: VersionHistorial[] = [];
  for (let v = Math.max(1, d.versionActual); v >= 1; v -= 1) {
    salida.push({
      version: v,
      fecha: fechas.get(v)?.toISOString() ?? null,
      actual: v === d.versionActual,
    });
  }
  return salida;
}
