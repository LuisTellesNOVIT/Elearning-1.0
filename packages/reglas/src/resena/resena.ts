import { esMatriculaAbierta, type EstadoMatricula } from '../matricula/matricula.js';
import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Reseña del curso (HU-T04, #64): RN-PRO-09, «Continuar curso» y el resumen de valoraciones.
 * Valores de `05-enums-y-catalogos.md` (resena_estado, progreso_estado).
 */

export type EstadoResena = 'publicada' | 'oculta';

export type EstadoProgreso = 'pendiente' | 'en_curso' | 'completada';

/** RN-PRO-09: estrellas de 1 a 5 y comentario opcional de hasta 600 caracteres. */
export const LIMITES_RESENA = { estrellasMin: 1, estrellasMax: 5, comentarioMax: 600 } as const;

/**
 * Mensajes de RN-PRO-09. «Elige de 1 a 5 estrellas.» es de la especificación; los demás no los fija
 * y van con la propuesta conservadora de la pregunta P-90 #174.
 */
export const MENSAJES_RESENA = {
  estrellas: 'Elige de 1 a 5 estrellas.',
  comentarioLargo: 'El comentario admite hasta 600 caracteres.',
  sinAvance: 'Podrás dejar tu reseña cuando avances en el curso.',
} as const;

export interface DatosResena {
  estrellas: number;
  comentario: string | null;
}

/** El comentario sin espacios a los lados; vacío se guarda como null. */
export function normalizarComentario(comentario: string | null | undefined): string | null {
  const limpio = (comentario ?? '').trim();
  return limpio === '' ? null : limpio;
}

/** RN-PRO-09 (422): estrellas enteras de 1 a 5 obligatorias y comentario de hasta 600 caracteres. */
export function validarDatosResena(
  estrellas: unknown,
  comentario: string | null | undefined,
): Resultado<DatosResena> {
  if (
    typeof estrellas !== 'number' ||
    !Number.isInteger(estrellas) ||
    estrellas < LIMITES_RESENA.estrellasMin ||
    estrellas > LIMITES_RESENA.estrellasMax
  ) {
    return fallo({ regla: 'RN-PRO-09', codigo: 'VALIDACION', mensaje: MENSAJES_RESENA.estrellas });
  }
  const texto = normalizarComentario(comentario);
  // Se cuentan caracteres (no unidades UTF-16): «ñ», tildes y emojis valen uno, como VARCHAR(600).
  if (texto !== null && Array.from(texto).length > LIMITES_RESENA.comentarioMax) {
    return fallo({
      regla: 'RN-PRO-09',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_RESENA.comentarioLargo,
    });
  }
  return exito({ estrellas, comentario: texto });
}

export interface MatriculaParaResena {
  estado: EstadoMatricula;
  avance_pct: number;
}

/**
 * RN-PRO-09 (409): no se reseña con avance 0 %. Cuenta la matrícula que se muestra del curso (la
 * abierta o, si no hay, la más reciente que no está cerrada). Sin matrícula, tampoco (supuesto 4 de
 * #163, P-85): para el trabajador es lo mismo que no haber avanzado.
 */
export function validarPuedeResenar(
  matriculas: readonly MatriculaParaResena[],
): Resultado<MatriculaParaResena> {
  const vigente =
    matriculas.find((m) => esMatriculaAbierta(m.estado)) ??
    matriculas.find((m) => m.estado !== 'cerrado');
  if (vigente === undefined || !(vigente.avance_pct > 0)) {
    return fallo({ regla: 'RN-PRO-09', codigo: 'CONFLICTO', mensaje: MENSAJES_RESENA.sinAvance });
  }
  return exito(vigente);
}

export interface LeccionOrdenada {
  id: string;
  progreso: EstadoProgreso;
}

/**
 * «Continuar curso» (supuesto 3 de #163, P-85): la primera lección no completada en el orden del
 * temario. Con todas completadas vuelve a la primera (repaso, P-90 #174). Sin lecciones, null.
 */
export function leccionParaContinuar(lecciones: readonly LeccionOrdenada[]): string | null {
  const pendiente = lecciones.find((l) => l.progreso !== 'completada');
  return (pendiente ?? lecciones[0])?.id ?? null;
}

export interface ResumenValoraciones {
  /** Promedio con un decimal; null sin reseñas. */
  promedio: number | null;
  total: number;
  /** Cantidad de reseñas por estrellas, de 5 a 1. */
  distribucion: { estrellas: number; cantidad: number }[];
}

/** Promedio y distribución de las reseñas publicadas que ve el usuario. */
export function resumirValoraciones(
  conteo: readonly { estrellas: number; cantidad: number }[],
): ResumenValoraciones {
  let total = 0;
  let suma = 0;
  const distribucion = [5, 4, 3, 2, 1].map((estrellas) => {
    const cantidad = conteo
      .filter((c) => c.estrellas === estrellas)
      .reduce((n, c) => n + c.cantidad, 0);
    total += cantidad;
    suma += cantidad * estrellas;
    return { estrellas, cantidad };
  });
  return {
    promedio: total === 0 ? null : Math.round((suma / total) * 10) / 10,
    total,
    distribucion,
  };
}
