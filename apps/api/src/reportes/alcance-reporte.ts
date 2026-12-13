import type { TransaccionPrisma } from '@novit/db';
import { noEncontrado, sinPermiso } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';

/**
 * Alcance de los indicadores (RN-SEG-08, decisión #58, propuesta de P-99 #197) para el tablero y,
 * después, el reporte de avance (HU-A10):
 * - Supervisor: su empresa y los trabajadores de sus sedes (usuario.sede_id).
 * - Admin de empresa: su empresa.
 * - Admin de aseguradora: sus empresas, consolidadas, o una con `empresa_id`.
 * - Superadmin: todas, consolidadas, o una con `empresa_id`.
 * Una empresa fuera del alcance, inexistente o dada de baja responde 404 NO_ENCONTRADO.
 */
export interface AlcanceReporte {
  /** Condición `where` de Prisma sobre `matricula`. */
  filtroMatricula: Record<string, unknown>;
  /** La empresa del tablero; null si consolida varias (AA o SA sin `empresa_id`). */
  empresa: { id: string; razon_social: string } | null;
}

async function empresaVisible(
  tx: TransaccionPrisma,
  empresaId: string,
  aseguradoraId?: string | null,
): Promise<{ id: string; razon_social: string }> {
  const empresa = await tx.empresa.findFirst({
    where: {
      id: empresaId,
      eliminado_en: null,
      ...(aseguradoraId === undefined ? {} : { aseguradora_id: aseguradoraId ?? '' }),
    },
    select: { id: true, razon_social: true },
  });
  if (empresa === null) throw noEncontrado();
  return empresa;
}

export async function resolverAlcanceReporte(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  empresaPedida: string | undefined,
): Promise<AlcanceReporte> {
  switch (alcance.alcance) {
    case 'empresa':
    case 'sede': {
      const propia = alcance.empresa_id;
      if (propia === null) throw sinPermiso();
      // Otra empresa es 404, igual que un registro fuera del alcance (decisión #9).
      if (empresaPedida !== undefined && empresaPedida !== propia) throw noEncontrado();
      const empresa = await empresaVisible(tx, propia);
      return {
        empresa,
        filtroMatricula:
          alcance.alcance === 'sede'
            ? { empresa_id: propia, usuario: { sede_id: { in: alcance.sedes } } }
            : { empresa_id: propia },
      };
    }
    case 'aseguradora':
    case 'todo': {
      const aseguradora = alcance.alcance === 'aseguradora' ? alcance.aseguradora_id : undefined;
      if (empresaPedida !== undefined) {
        const empresa = await empresaVisible(tx, empresaPedida, aseguradora);
        return { empresa, filtroMatricula: { empresa_id: empresa.id } };
      }
      return {
        empresa: null,
        filtroMatricula: {
          empresa: {
            eliminado_en: null,
            ...(aseguradora === undefined ? {} : { aseguradora_id: aseguradora ?? '' }),
          },
        },
      };
    }
    case 'propio':
      // tablero.ver no lo concede al trabajador: el guard ya respondió 403.
      throw sinPermiso();
  }
}
