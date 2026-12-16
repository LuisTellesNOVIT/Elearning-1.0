import type { TransaccionPrisma } from '@novit/db';
import { dejaSinSuperadmin } from '@novit/reglas';
import { errorDeRegla } from '../comun/errores-negocio.js';

/**
 * RN-USR-08 (P-157 #321): debe quedar al menos un superadmin activo. Un candado de la base hasta el
 * fin de la transacción pone en fila las desactivaciones de superadmin (por «Equipo» y por
 * /usuarios): si dos se desactivan uno al otro a la vez, la segunda ya ve el resultado de la primera
 * y responde 409 (CP-USR-24).
 */
export async function bloquearSuperadmins(tx: TransaccionPrisma): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('consola:superadmins', 0))`;
}

/** Superadmin activos y no eliminados, sin contar a `excepto`. */
export function contarOtrosSuperadminsActivos(
  tx: TransaccionPrisma,
  excepto: string,
): Promise<number> {
  return tx.usuario.count({
    where: {
      id: { not: excepto },
      estado: 'activo',
      eliminado_en: null,
      roles: { some: { rol: { clave: 'superadmin' } } },
    },
  });
}

/**
 * Lanza 409 CONFLICTO «Debe quedar al menos un superadmin activo.» si el usuario es hoy un
 * superadmin activo y no queda otro. Llamar con `bloquearSuperadmins` ya tomado.
 */
export async function exigirOtroSuperadmin(
  tx: TransaccionPrisma,
  usuario: { id: string; estado: string; roles: readonly { rol: { clave: string } }[] },
  contar: (
    tx: TransaccionPrisma,
    excepto: string,
  ) => Promise<number> = contarOtrosSuperadminsActivos,
): Promise<void> {
  const esSuperadminActivoHoy =
    usuario.estado === 'activo' && usuario.roles.some((r) => r.rol.clave === 'superadmin');
  if (!esSuperadminActivoHoy) return;
  const r = dejaSinSuperadmin({
    esSuperadminActivoHoy,
    otrosSuperadminsActivos: await contar(tx, usuario.id),
  });
  if (!r.ok) throw errorDeRegla(r.error);
}
