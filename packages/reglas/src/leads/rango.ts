/**
 * Rango de trabajadores del lead (05, rango_trabajadores; RN-LEA-01). Los valores son los de la base;
 * las etiquetas, las del formulario y de la bandeja.
 */
export const RANGOS_TRABAJADORES = ['1_10', '11_50', '51_200', '201_500', 'mas_500'] as const;
export type RangoTrabajadores = (typeof RANGOS_TRABAJADORES)[number];

export const ETIQUETAS_RANGO_TRABAJADORES: Readonly<Record<RangoTrabajadores, string>> =
  Object.freeze({
    '1_10': '1 a 10',
    '11_50': '11 a 50',
    '51_200': '51 a 200',
    '201_500': '201 a 500',
    mas_500: 'Más de 500',
  });

export const esRangoTrabajadores = (valor: unknown): valor is RangoTrabajadores =>
  typeof valor === 'string' && (RANGOS_TRABAJADORES as readonly string[]).includes(valor);

/** Rango que corresponde a un número de trabajadores (1 o más); null si no es un entero positivo. */
export function rangoTrabajadores(cantidad: number): RangoTrabajadores | null {
  if (!Number.isInteger(cantidad) || cantidad < 1) return null;
  if (cantidad <= 10) return '1_10';
  if (cantidad <= 50) return '11_50';
  if (cantidad <= 200) return '51_200';
  if (cantidad <= 500) return '201_500';
  return 'mas_500';
}
