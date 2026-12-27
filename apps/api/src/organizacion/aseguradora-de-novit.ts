import type { TransaccionPrisma } from '@novit/db';
import { CLAVE_MARCA_PREDETERMINADA } from '@novit/reglas';
import { sinPermiso } from '../seguridad/alcance.js';

/**
 * Aseguradora con la que trabaja NOVIT cuando la pantalla no pide elegir una (repaso y práctica): la
 * de la clave predeterminada o, si no existe, la primera creada. Con una sola aseguradora es esa.
 */
export async function aseguradoraDeNovit(tx: TransaccionPrisma): Promise<string> {
  const predeterminada = await tx.aseguradora.findUnique({
    where: { clave: CLAVE_MARCA_PREDETERMINADA },
    select: { id: true },
  });
  if (predeterminada !== null) return predeterminada.id;
  const primera = await tx.aseguradora.findFirst({
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  if (primera === null) throw sinPermiso();
  return primera.id;
}
