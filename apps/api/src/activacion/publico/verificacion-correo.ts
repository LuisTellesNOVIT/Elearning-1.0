import type { TransaccionPrisma } from '@novit/db';

/**
 * Plazo de conservación de las verificaciones del correo de la solicitud de acceso
 * (03-modelo-de-datos, verificacion_correo: «Se borra a los 7 días»; RN-ACT-09, P-124 #224).
 */
export const DIAS_CONSERVACION_VERIFICACION_CORREO = 7;

/**
 * RN-ACT-09 (T-57 #376): borra las verificaciones de correo con más de 7 días. Guardan documento y
 * correo de personas que no están en la planilla (Ley 29733), así que no se conservan más de lo
 * previsto. Corre en la depuración diaria de las 03:00 de Lima, en la misma transacción que la de
 * registro_auditoria y cambio_correo, sin sumar una programación (P-159 #323). Necesita el contexto
 * del sistema: la RLS de verificacion_correo solo deja verla al camino público de su empresa y al
 * nivel «todo». La solicitud de acceso no depende de la fila (no hay clave foránea), así que una
 * solicitud ya creada no cambia.
 */
export async function depurarVerificacionesCorreo(
  tx: TransaccionPrisma,
  ahora: Date,
): Promise<number> {
  const limite = new Date(
    ahora.getTime() - DIAS_CONSERVACION_VERIFICACION_CORREO * 24 * 60 * 60_000,
  );
  const r = await tx.verificacionCorreo.deleteMany({ where: { creado_en: { lt: limite } } });
  return r.count;
}
