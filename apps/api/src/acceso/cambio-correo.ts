import type { TransaccionPrisma } from '@novit/db';

/** Plazo de conservación de los pedidos de cambio de correo (P-155 #319: «se borra a los 7 días»). */
export const DIAS_CONSERVACION_CAMBIO_CORREO = 7;

/**
 * P-155 (#319): los pedidos de cambio de correo (cambio_correo) se borran a los 7 días, como
 * verificacion_correo. Corre en la depuración diaria de las 03:00 de Lima, sin una programación
 * nueva (P-159 #323). Necesita el contexto del sistema: la RLS solo deja ver los propios.
 */
export async function depurarCambiosCorreo(tx: TransaccionPrisma, ahora: Date): Promise<number> {
  const limite = new Date(ahora.getTime() - DIAS_CONSERVACION_CAMBIO_CORREO * 24 * 60 * 60_000);
  const r = await tx.cambioCorreo.deleteMany({ where: { creado_en: { lt: limite } } });
  return r.count;
}
