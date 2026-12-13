import type { TransaccionPrisma } from '@novit/db';
import { noEncontrado, sinPermiso } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { errorValidacion } from './errores-negocio.js';

/**
 * Empresa en la que se crea un registro (RN-SEG-08). El admin_empresa crea en la suya: otra empresa
 * es 404, igual que un registro fuera de su alcance (decisión #9). El superadmin la indica.
 */
export function empresaDestino(alcance: AlcanceSolicitud, pedida: string | undefined): string {
  if (alcance.alcance === 'empresa' && alcance.empresa_id !== null) {
    if (pedida !== undefined && pedida !== alcance.empresa_id) throw noEncontrado();
    return alcance.empresa_id;
  }
  if (alcance.alcance === 'todo') {
    if (pedida === undefined) {
      throw errorValidacion([
        { campo: 'empresa_id', codigo: 'requerido', mensaje: 'Elige la empresa.' },
      ]);
    }
    return pedida;
  }
  throw sinPermiso();
}

/** La empresa existe, no está dada de baja y la RLS la deja ver; si no, 404. */
export async function exigirEmpresa(tx: TransaccionPrisma, empresaId: string): Promise<void> {
  const empresa = await tx.empresa.findFirst({
    where: { id: empresaId, eliminado_en: null },
    select: { id: true },
  });
  if (empresa === null) throw noEncontrado();
}
