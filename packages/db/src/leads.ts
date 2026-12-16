import type { RangoTrabajadores as RangoPrisma } from './generado/client.js';

/**
 * lead.rango_trabajadores (05, rango_trabajadores; T-33 #262): los valores de la base empiezan con un
 * dígito, así que en Prisma llevan el prefijo «r» y @map. La API y los CSV usan el valor de la base.
 */
export type RangoTrabajadoresBase = '1_10' | '11_50' | '51_200' | '201_500' | 'mas_500';

const A_PRISMA: Readonly<Record<RangoTrabajadoresBase, RangoPrisma>> = Object.freeze({
  '1_10': 'r1_10',
  '11_50': 'r11_50',
  '51_200': 'r51_200',
  '201_500': 'r201_500',
  mas_500: 'mas_500',
});

/** Valor de la base → valor del cliente Prisma. */
export const rangoTrabajadoresPrisma = (valor: RangoTrabajadoresBase): RangoPrisma =>
  A_PRISMA[valor];

/** Valor del cliente Prisma → valor de la base. */
export function rangoTrabajadoresBase(valor: RangoPrisma): RangoTrabajadoresBase {
  const par = Object.entries(A_PRISMA).find(([, p]) => p === valor);
  if (par === undefined) throw new Error(`Rango de trabajadores desconocido: ${valor}`);
  return par[0] as RangoTrabajadoresBase;
}
