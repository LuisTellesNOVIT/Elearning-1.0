import type { EstadoCurso } from '../matricula/matricula.js';
import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Reglas del curso en el editor (HU-A03, #67): título (RN-CUR-01), código (RN-CUR-08), requisitos
 * para publicar (RN-CUR-02, RN-BAN-07) y ciclo de vida (pregunta P-79, #157).
 *
 * Los mensajes que la especificación no fija están marcados «propuesto»: los recoge la pregunta
 * funcional de HU-A03 y se ajustan si NOVIT elige otro texto.
 */

// ── RN-CUR-01 · Título ──────────────────────────────────────────────────────

/** RN-CUR-01 (409). */
export const MENSAJE_TITULO_DUPLICADO = 'Ya existe un curso con ese título.';
/** Propuesto (la regla fija el rango, no el texto). */
export const MENSAJE_TITULO_INVALIDO = 'Ingresa un título de 5 a 120 caracteres.';

/** RN-CUR-01 · Título de 5 a 120 caracteres, sin espacios en los extremos ni repetidos. */
export function normalizarTituloCurso(titulo: string): Resultado<string> {
  const limpio = titulo.trim().replace(/\s+/g, ' ');
  if (limpio.length < 5 || limpio.length > 120) {
    return fallo({ regla: 'RN-CUR-01', codigo: 'VALIDACION', mensaje: MENSAJE_TITULO_INVALIDO });
  }
  return exito(limpio);
}

// ── RN-CUR-08 · Código ──────────────────────────────────────────────────────

/** Propuesto. */
export const MENSAJE_CODIGO_INVALIDO =
  'El código debe tener de 2 a 6 caracteres, solo letras mayúsculas (A-Z) y números.';
/** Propuesto. */
export const MENSAJE_CODIGO_DUPLICADO = 'Ya existe un curso con ese código.';
/** Propuesto: el código está en los certificados y en Emifast (RN-CER-03, RN-INT-19). */
export const MENSAJE_CODIGO_FIJO = 'El código no se puede cambiar en un curso publicado.';

const PATRON_CODIGO = /^[A-Z0-9]{2,6}$/;

/**
 * RN-CUR-08 · 2 a 6 caracteres A-Z0-9 en mayúsculas. No se convierte a mayúsculas por su cuenta:
 * «sst» es inválido, igual que el CHECK de la base.
 */
export function validarCodigoCurso(codigo: string): Resultado<string> {
  const limpio = codigo.trim();
  if (!PATRON_CODIGO.test(limpio)) {
    return fallo({ regla: 'RN-CUR-08', codigo: 'VALIDACION', mensaje: MENSAJE_CODIGO_INVALIDO });
  }
  return exito(limpio);
}

/** RN-CUR-08 · El código se edita en borrador; publicado (o archivado tras publicarse) ya no. */
export function puedeCambiarCodigo(estado: EstadoCurso, publicadoAlgunaVez: boolean): boolean {
  return estado === 'borrador' && !publicadoAlgunaVez;
}

// ── Ciclo de vida (P-79, #157) ──────────────────────────────────────────────

export type AccionCurso = 'publicar' | 'archivar';

export const MENSAJE_TRANSICION_CURSO = 'El curso no puede pasar a ese estado.';

/**
 * Transiciones del curso (propuesta de P-79, #157): borrador → publicado, publicado → archivado y
 * archivado → publicado (vuelve a validar RN-CUR-02 y RN-BAN-07). Un curso anunciado (T-172, #625) se
 * publica con las mismas exigencias o se archiva. Toda otra responde 409 TRANSICION_INVALIDA.
 */
export const TRANSICIONES_CURSO: Readonly<
  Record<AccionCurso, readonly { de: EstadoCurso; a: EstadoCurso }[]>
> = {
  publicar: [
    { de: 'borrador', a: 'publicado' },
    { de: 'anunciado', a: 'publicado' },
    { de: 'archivado', a: 'publicado' },
  ],
  archivar: [
    { de: 'publicado', a: 'archivado' },
    { de: 'anunciado', a: 'archivado' },
  ],
};

export function transicionCurso(estado: EstadoCurso, accion: AccionCurso): Resultado<EstadoCurso> {
  const t = TRANSICIONES_CURSO[accion].find((x) => x.de === estado);
  if (t === undefined) {
    return fallo({
      regla: 'P-79',
      codigo: 'TRANSICION_INVALIDA',
      mensaje: MENSAJE_TRANSICION_CURSO,
    });
  }
  return exito(t.a);
}

// ── RN-CUR-04 · Eliminar ────────────────────────────────────────────────────

/** Estados de la matrícula que la mantienen activa (P-79: no_iniciado, en_curso, completado, desaprobado). */
export const ESTADOS_MATRICULA_ACTIVA = [
  'no_iniciado',
  'en_curso',
  'completado',
  'desaprobado',
] as const;

/** Propuesta de P-79 (#157). */
export const MENSAJE_CURSO_CON_MATRICULAS =
  'El curso tiene matrículas activas. Archívalo en lugar de eliminarlo.';

/** RN-CUR-04 · Un curso con matrículas activas no se elimina: solo se archiva (409). */
export function puedeEliminarCurso(matriculasActivas: number): Resultado<true> {
  if (matriculasActivas > 0) {
    return fallo({
      regla: 'RN-CUR-04',
      codigo: 'CONFLICTO',
      mensaje: MENSAJE_CURSO_CON_MATRICULAS,
    });
  }
  return exito(true);
}

// ── RN-CUR-04 · Curso base de la aseguradora (P-139, #260) ──────────────────

/**
 * Nombre de la aseguradora en los mensajes: su razón social sin el tipo de sociedad
 * («FeSeguros S.A.» → «FeSeguros»).
 */
export function nombreAseguradora(razonSocial: string): string {
  const limpio = razonSocial
    .trim()
    .replace(
      /[\s,]+(S\.?\s?A\.?\s?A\.?|S\.?\s?A\.?\s?C\.?|S\.?\s?A\.?|S\.?\s?R\.?\s?L\.?|E\.?\s?I\.?\s?R\.?\s?L\.?)$/i,
      '',
    )
    .trim();
  return limpio === '' ? razonSocial.trim() : limpio;
}

/** RN-CUR-04 (409 CONFLICTO, P-139 #260). */
export const mensajeCursoBase = (aseguradora: string): string =>
  `Es el curso base de ${aseguradora}. Elige otro curso base antes de archivarlo.`;

/**
 * RN-CUR-04 · El curso base de una aseguradora (`aseguradora.curso_base_id`) no se archiva ni se
 * elimina (P-139, #260). Recibe la razón social de la aseguradora que lo tiene como base, o null.
 */
export function puedeRetirarCurso(baseDe: string | null): Resultado<true> {
  if (baseDe !== null) {
    return fallo({
      regla: 'RN-CUR-04',
      codigo: 'CONFLICTO',
      mensaje: mensajeCursoBase(nombreAseguradora(baseDe)),
    });
  }
  return exito(true);
}

// ── RN-CUR-02 y RN-BAN-07 · Publicar ────────────────────────────────────────

export interface DatosPublicacion {
  portada_url: string;
  descripcion: string;
  /** Lecciones de cada módulo. */
  lecciones_por_modulo: readonly number[];
  evaluacion: { cantidad_sorteo: number } | null;
  preguntas_en_banco: number;
}

export type RequisitoPublicacion = 'portada' | 'descripcion' | 'lecciones' | 'evaluacion';

/** Nombre de cada faltante en el mensaje «Para publicar falta: …» (RN-CUR-02). */
export const NOMBRE_FALTANTE: Readonly<Record<RequisitoPublicacion, string>> = {
  portada: 'portada',
  descripcion: 'descripción de al menos 30 caracteres',
  lecciones: 'un módulo con al menos una lección',
  evaluacion: 'evaluación final',
};

export const LARGO_MINIMO_DESCRIPCION = 30;

/** Un faltante para publicar, con el campo y la regla. */
export interface FaltantePublicacion {
  campo: RequisitoPublicacion | 'banco';
  regla: 'RN-CUR-02' | 'RN-BAN-07';
  mensaje: string;
}

/** RN-CUR-02 · «Para publicar falta: portada, evaluación final.» */
export function mensajeFaltantes(faltantes: readonly RequisitoPublicacion[]): string {
  return `Para publicar falta: ${faltantes.map((f) => NOMBRE_FALTANTE[f]).join(', ')}.`;
}

/** RN-BAN-07 · «La evaluación sortea 10 preguntas, pero el banco solo tiene 7.» */
export function mensajeBancoInsuficiente(sorteo: number, enBanco: number): string {
  return `La evaluación sortea ${sorteo} ${sorteo === 1 ? 'pregunta' : 'preguntas'}, pero el banco solo tiene ${enBanco}.`;
}

/**
 * RN-CUR-02 y RN-BAN-07 · Lo que falta para publicar, en el orden de la regla. Vacío = se puede.
 * El banco solo se revisa si la evaluación existe (sin evaluación ya falta «evaluación final»).
 */
export function faltantesParaPublicar(d: DatosPublicacion): FaltantePublicacion[] {
  const faltan: RequisitoPublicacion[] = [];
  if (d.portada_url.trim() === '') faltan.push('portada');
  if (d.descripcion.trim().length < LARGO_MINIMO_DESCRIPCION) faltan.push('descripcion');
  if (!d.lecciones_por_modulo.some((n) => n > 0)) faltan.push('lecciones');
  if (d.evaluacion === null) faltan.push('evaluacion');
  const lista: FaltantePublicacion[] = faltan.map((f) => ({
    campo: f,
    regla: 'RN-CUR-02',
    mensaje: mensajeFaltantes([f]),
  }));
  if (d.evaluacion !== null && d.preguntas_en_banco < d.evaluacion.cantidad_sorteo) {
    lista.push({
      campo: 'banco',
      regla: 'RN-BAN-07',
      mensaje: mensajeBancoInsuficiente(d.evaluacion.cantidad_sorteo, d.preguntas_en_banco),
    });
  }
  return lista;
}

/**
 * Mensaje de la respuesta 422 al publicar: el de RN-CUR-02 con todos los faltantes; si solo falla
 * el banco, el de RN-BAN-07.
 */
export function mensajePublicacion(faltantes: readonly FaltantePublicacion[]): string {
  const requisitos = faltantes
    .map((f) => f.campo)
    .filter((c): c is RequisitoPublicacion => c !== 'banco');
  if (requisitos.length > 0) return mensajeFaltantes(requisitos);
  return faltantes[0]?.mensaje ?? '';
}
