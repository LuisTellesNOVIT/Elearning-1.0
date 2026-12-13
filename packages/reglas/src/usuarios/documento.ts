import { exito, fallo, type Resultado } from '../resultado.js';

/** Tipos de documento (05, enum `tipo_documento`). */
export const TIPOS_DOCUMENTO = ['dni', 'ce', 'pasaporte'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const MENSAJE_DNI_INVALIDO = 'Ingresa un DNI de 8 dígitos.';
/** No está en la especificación: propuesto en la pregunta funcional de HU-A02 (#60). */
export const MENSAJE_CE_INVALIDO = 'Ingresa un carné de extranjería de 9 a 12 letras o números.';
/** No está en la especificación: propuesto en la pregunta funcional de HU-A02 (#60). */
export const MENSAJE_PASAPORTE_INVALIDO = 'Ingresa un pasaporte de 6 a 12 letras o números.';
/** RN-USR-01: documento repetido en la empresa (409). */
export const MENSAJE_DOCUMENTO_DUPLICADO = 'Ya existe un trabajador con ese documento.';

const REGLAS: Record<TipoDocumento, { patron: RegExp; mensaje: string }> = {
  dni: { patron: /^\d{8}$/, mensaje: MENSAJE_DNI_INVALIDO },
  ce: { patron: /^[A-Z0-9]{9,12}$/, mensaje: MENSAJE_CE_INVALIDO },
  pasaporte: { patron: /^[A-Z0-9]{6,12}$/, mensaje: MENSAJE_PASAPORTE_INVALIDO },
};

export function esTipoDocumento(valor: string): valor is TipoDocumento {
  return (TIPOS_DOCUMENTO as readonly string[]).includes(valor);
}

/**
 * RN-USR-01 · DNI = exactamente 8 dígitos; CE = 9 a 12 alfanuméricos; pasaporte = 6 a 12
 * alfanuméricos. Quita los espacios de los extremos y guarda CE y pasaporte en mayúscula.
 * La unicidad (por empresa y tipo, decisiones #4 y #118) la aplican la API y el índice de la base.
 */
export function normalizarDocumento(tipo: TipoDocumento, numero: string): Resultado<string> {
  const regla = REGLAS[tipo];
  const limpio = numero.trim().toUpperCase();
  if (!regla.patron.test(limpio)) {
    return fallo({ regla: 'RN-USR-01', codigo: 'VALIDACION', mensaje: regla.mensaje });
  }
  return exito(limpio);
}
