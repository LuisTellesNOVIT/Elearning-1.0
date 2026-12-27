import type { TransaccionPrisma } from '@novit/db';
import { conflicto } from '../comun/errores-negocio.js';

/** T-172 (#625): lo propio del SCTR y de la Ley 29783 no se adapta a otra marca, se niega. */
export const MENSAJE_SOLO_SEGUROS =
  'Esta función es del seguro SCTR y no aplica a los planes de salud.';

/**
 * 409 CONFLICTO si alguna de las empresas, o la aseguradora, es de salud (IAFAS). Protege el kit y el
 * afiche de activación, el reporte de cumplimiento SST, las inclusiones y la carga de Emifast.
 */
export async function exigirSeguros(
  tx: TransaccionPrisma,
  de: { empresas: readonly string[] } | { aseguradoraId: string },
): Promise<void> {
  const ajenas =
    'empresas' in de
      ? await tx.empresa.count({
          where: { id: { in: [...de.empresas] }, aseguradora: { tipo: 'iafas' } },
        })
      : await tx.aseguradora.count({ where: { id: de.aseguradoraId, tipo: 'iafas' } });
  if (ajenas > 0) throw conflicto(MENSAJE_SOLO_SEGUROS);
}
