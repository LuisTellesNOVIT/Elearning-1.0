import type { TransaccionPrisma } from '@novit/db';
import { noEncontrado, sinPermiso } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';

/**
 * Alcance de los indicadores (RN-SEG-08, decisión #58, P-99 #197) del tablero (HU-A01) y del reporte
 * de avance (HU-A10):
 * - Supervisor: su empresa y los trabajadores de sus sedes (usuario.sede_id).
 * - Admin de empresa: su empresa.
 * - Admin de aseguradora: sus empresas, consolidadas, o una con `empresa_id`.
 * - Superadmin: todas, consolidadas, o una con `empresa_id`.
 * Una empresa fuera del alcance, inexistente o dada de baja responde 404 NO_ENCONTRADO.
 *
 * Devuelve listas de identificadores, no filtros por relación: con la RLS por fila, un `where` sobre
 * `usuario` o `empresa` desde `matricula` hace que PostgreSQL evalúe las políticas fila por fila y el
 * consolidado del superadmin pasaba de los 5 s (riesgo señalado en #74; #72 lo resolvió igual).
 */
export interface EmpresaReporte {
  id: string;
  razon_social: string;
  ruc: string;
}

export interface AlcanceReporte {
  /** La empresa del reporte; null si consolida varias (AA o SA sin `empresa_id`). */
  empresa: EmpresaReporte | null;
  /** Empresas del alcance (no dadas de baja). */
  empresaIds: string[];
  /** Supervisor: los trabajadores de sus sedes; null para los demás. */
  usuarioIds: string[] | null;
}

const SELECCION_EMPRESA = { id: true, razon_social: true, ruc: true } as const;

async function empresaVisible(
  tx: TransaccionPrisma,
  empresaId: string,
  aseguradoraId?: string | null,
): Promise<EmpresaReporte> {
  const empresa = await tx.empresa.findFirst({
    where: {
      id: empresaId,
      eliminado_en: null,
      ...(aseguradoraId === undefined ? {} : { aseguradora_id: aseguradoraId ?? '' }),
    },
    select: SELECCION_EMPRESA,
  });
  if (empresa === null) throw noEncontrado();
  return { ...empresa, ruc: empresa.ruc ?? '' };
}

export async function resolverAlcanceReporte(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  empresaPedida: string | undefined,
): Promise<AlcanceReporte> {
  const pedida = empresaPedida?.toLowerCase();
  switch (alcance.alcance) {
    case 'empresa':
    case 'sede': {
      const propia = alcance.empresa_id;
      if (propia === null) throw sinPermiso();
      // Otra empresa es 404, igual que un registro fuera del alcance (decisión #9).
      if (pedida !== undefined && pedida !== propia) throw noEncontrado();
      const empresa = await empresaVisible(tx, propia);
      if (alcance.alcance === 'empresa') {
        return { empresa, empresaIds: [propia], usuarioIds: null };
      }
      const deLaSede = await tx.usuario.findMany({
        where: { empresa_id: propia, sede_id: { in: alcance.sedes } },
        select: { id: true },
      });
      return { empresa, empresaIds: [propia], usuarioIds: deLaSede.map((u) => u.id) };
    }
    case 'aseguradora':
    case 'todo': {
      const aseguradora = alcance.alcance === 'aseguradora' ? alcance.aseguradora_id : undefined;
      if (pedida !== undefined) {
        const empresa = await empresaVisible(tx, pedida, aseguradora);
        return { empresa, empresaIds: [empresa.id], usuarioIds: null };
      }
      const empresas = await tx.empresa.findMany({
        where: {
          eliminado_en: null,
          ...(aseguradora === undefined ? {} : { aseguradora_id: aseguradora ?? '' }),
        },
        select: { id: true },
      });
      return { empresa: null, empresaIds: empresas.map((e) => e.id), usuarioIds: null };
    }
    case 'propio':
      // tablero.ver y reporte.ver no los tiene el trabajador: el guard ya respondió 403.
      throw sinPermiso();
  }
}
