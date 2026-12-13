import { isIP } from 'node:net';
import type { TransaccionPrisma } from '@novit/db';

/**
 * Registro de auditoría de HU-A02 (RN-SEG-12): cambios de rol, importaciones, bajas y eliminaciones.
 *
 * PROVISIONAL (#60): el servicio de auditoría de #53 (PR 124, `registrarAuditoria` de @novit/db)
 * aún no está en main. Mientras tanto se inserta en `registro_auditoria` en la misma transacción de
 * la acción, sin datos sensibles (solo identificadores, estados y roles). Cuando #53 llegue, esta
 * función se reemplaza por `registrarAuditoria(tx, entrada)` sin cambiar a quien la llama.
 */
export interface EntradaAuditoria {
  usuario_id: string | null;
  empresa_id: string | null;
  accion: string;
  entidad: string;
  entidad_id: string | null;
  antes?: unknown;
  despues?: unknown;
  ip?: string | null;
}

type Json = string | number | boolean | null | Json[] | { [clave: string]: Json };

function aJson(valor: unknown): Json | undefined {
  if (valor === undefined) return undefined;
  return JSON.parse(JSON.stringify(valor)) as Json;
}

function ipValida(ip: string | null | undefined): string | null {
  if (ip === null || ip === undefined) return null;
  const limpia = ip.replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i, '$1');
  return isIP(limpia) === 0 ? null : limpia;
}

export async function auditar(tx: TransaccionPrisma, entrada: EntradaAuditoria): Promise<void> {
  const antes = aJson(entrada.antes);
  const despues = aJson(entrada.despues);
  await tx.registroAuditoria.create({
    data: {
      usuario_id: entrada.usuario_id,
      empresa_id: entrada.empresa_id,
      accion: entrada.accion,
      entidad: entrada.entidad,
      entidad_id: entrada.entidad_id,
      ...(antes === undefined || antes === null ? {} : { antes }),
      ...(despues === undefined || despues === null ? {} : { despues }),
      ip: ipValida(entrada.ip),
    },
  });
}
