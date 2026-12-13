import { exito, fallo, type Resultado } from '../resultado.js';

/** Estructura de la empresa (03, tablas sede, area y puesto). */
export type TipoEstructura = 'sede' | 'area' | 'puesto';

/**
 * Textos de cada tipo. La especificación solo fija el de la sede en RN-ORG-05; los de área y puesto
 * siguen el mismo modelo (pregunta funcional de HU-A02, #60).
 */
const TEXTOS: Record<TipoEstructura, { en: string; eliminar: string; duplicado: string }> = {
  sede: {
    en: 'en esta sede',
    eliminar: 'eliminarla',
    duplicado: 'Ya existe una sede con ese nombre.',
  },
  area: {
    en: 'en esta área',
    eliminar: 'eliminarla',
    duplicado: 'Ya existe un área con ese nombre.',
  },
  puesto: {
    en: 'en este puesto',
    eliminar: 'eliminarlo',
    duplicado: 'Ya existe un puesto con ese nombre.',
  },
};

/** No está en la especificación: propuesto en la pregunta funcional de HU-A02 (#60). */
export const MENSAJE_NOMBRE_ESTRUCTURA_INVALIDO = 'Ingresa un nombre de 2 a 80 caracteres.';

/** RN-ORG-04 · Nombre de sede, área o puesto: 2 a 80 caracteres (sin contar espacios de los extremos). */
export function normalizarNombreEstructura(nombre: string): Resultado<string> {
  const limpio = nombre.trim().replace(/\s+/g, ' ');
  if (limpio.length < 2 || limpio.length > 80) {
    return fallo({
      regla: 'RN-ORG-04',
      codigo: 'VALIDACION',
      mensaje: MENSAJE_NOMBRE_ESTRUCTURA_INVALIDO,
    });
  }
  return exito(limpio);
}

/**
 * RN-ORG-04 · Clave de comparación: sin mayúsculas ni tildes, igual que el índice
 * `lower(sin_tildes(nombre))` de la base. «Planta Lima» = «PLANTA LIMA» = «Plánta Lima».
 */
export function claveNombre(nombre: string): string {
  return nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** RN-ORG-04 · Mensaje del nombre repetido dentro de la empresa (409). */
export function mensajeNombreDuplicado(tipo: TipoEstructura): string {
  return TEXTOS[tipo].duplicado;
}

/**
 * Estados que impiden eliminar una sede, área o puesto: todos salvo «inactivo» (decisión #103).
 */
export const ESTADOS_QUE_BLOQUEAN_ELIMINAR = [
  'pre_matriculado',
  'invitado',
  'activo',
  'bloqueado',
] as const;

/**
 * RN-ORG-05 · «Hay N trabajadores en esta sede. Reasígnalos antes de eliminarla.» Con un solo
 * trabajador se usa el singular.
 */
export function mensajeEstructuraConUsuarios(tipo: TipoEstructura, cantidad: number): string {
  const t = TEXTOS[tipo];
  return cantidad === 1
    ? `Hay 1 trabajador ${t.en}. Reasígnalo antes de ${t.eliminar}.`
    : `Hay ${cantidad} trabajadores ${t.en}. Reasígnalos antes de ${t.eliminar}.`;
}

/** RN-ORG-05 · ¿Se puede eliminar? Error 409 CONFLICTO con el número de usuarios asignados. */
export function puedeEliminarEstructura(tipo: TipoEstructura, asignados: number): Resultado<true> {
  if (asignados > 0) {
    return fallo({
      regla: 'RN-ORG-05',
      codigo: 'CONFLICTO',
      mensaje: mensajeEstructuraConUsuarios(tipo, asignados),
    });
  }
  return exito(true);
}
