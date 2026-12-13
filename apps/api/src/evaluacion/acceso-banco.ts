import type { ContextoRls, TransaccionPrisma } from '@novit/db';
import { exigirEnAlcance, noEncontrado, sinPermiso } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';

export interface BancoAccesible {
  id: string;
  empresa_id: string | null;
  curso_id: string;
  nombre: string;
}

/**
 * RN-BAN-01 (decisión #21) y RN-SEG-08: el banco de un curso del catálogo general es de NOVIT y solo
 * lo gestiona el superadmin; el admin_empresa recibe 403 SIN_PERMISO al leerlo o escribirlo (05 §4,
 * `banco.gestionar`, CP-BAN-14). El banco de otra empresa no existe para él: 404 (decisión #9).
 */
export function exigirBancoGestionable(
  alcance: AlcanceSolicitud,
  banco: BancoAccesible | null,
): BancoAccesible {
  if (banco === null) throw noEncontrado();
  if (banco.empresa_id === null) {
    if (alcance.alcance !== 'todo') throw sinPermiso();
    return banco;
  }
  return exigirEnAlcance(alcance, banco);
}

/** Lee el banco con la RLS de la transacción (el de un curso eliminado no existe) y aplica RN-BAN-01. */
export async function bancoGestionable(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  bancoId: string,
): Promise<BancoAccesible> {
  const banco = await tx.bancoPreguntas.findFirst({
    where: { id: bancoId, curso: { eliminado_en: null } },
    select: { id: true, empresa_id: true, curso_id: true, nombre: true },
  });
  return exigirBancoGestionable(alcance, banco);
}

/**
 * Contexto de la RLS para los procesos en cola del banco (#52): el de la empresa del banco o, en un
 * banco del catálogo general, el nivel «todo» (solo lo pudo iniciar el superadmin).
 */
export function contextoDelBanco(
  banco: Pick<BancoAccesible, 'empresa_id'>,
  usuarioId: string,
): ContextoRls {
  return banco.empresa_id === null
    ? { nivel: 'todo', usuarioId }
    : { nivel: 'empresa', empresaId: banco.empresa_id, usuarioId };
}
