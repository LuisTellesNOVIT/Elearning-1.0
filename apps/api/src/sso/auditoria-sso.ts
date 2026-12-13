import { isIP } from 'node:net';
import type { TransaccionPrisma } from '@novit/db';

/**
 * Auditoría del SSO (RN-SEG-12: cambios en integraciones e inicios de sesión).
 *
 * Provisional hasta que #53 (PR 124, AuditoriaService) esté en main: inserta en
 * `registro_auditoria` dentro de la misma transacción que la acción, para que ambas se confirmen
 * o se deshagan juntas. Nunca lleva secretos ni contraseñas. Al fusionar #53 se reemplaza por
 * `AuditoriaService.registrar(entrada, tx)`, que recibe la misma entrada.
 */
export interface EntradaAuditoriaSso {
  accion: 'sso.crear' | 'sso.editar' | 'sso.eliminar' | 'sso.ingreso_rechazado';
  entidad: 'conexion_sso';
  entidad_id?: string | null;
  usuario_id?: string | null;
  empresa_id?: string | null;
  antes?: Record<string, unknown> | null;
  despues?: Record<string, unknown> | null;
  ip?: string | null;
}

/** IP para la columna INET: quita el prefijo IPv4 mapeado en IPv6; si no es IP, nula. */
export function ipParaAuditoria(ip: string | null | undefined): string | null {
  if (ip === null || ip === undefined) return null;
  const limpia = ip.trim().replace(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i, '$1');
  return isIP(limpia) === 0 ? null : limpia;
}

type JsonAuditoria = NonNullable<
  Parameters<TransaccionPrisma['registroAuditoria']['create']>[0]['data']['antes']
>;

/** Copia JSON pura (sin Date ni undefined) para las columnas JSONB. */
const aJson = (valor: Record<string, unknown>): JsonAuditoria =>
  JSON.parse(JSON.stringify(valor)) as JsonAuditoria;

export async function registrarAuditoriaSso(
  tx: TransaccionPrisma,
  entrada: EntradaAuditoriaSso,
): Promise<void> {
  await tx.registroAuditoria.create({
    data: {
      accion: entrada.accion,
      entidad: entrada.entidad,
      entidad_id: entrada.entidad_id ?? null,
      usuario_id: entrada.usuario_id ?? null,
      empresa_id: entrada.empresa_id ?? null,
      ...(entrada.antes ? { antes: aJson(entrada.antes) } : {}),
      ...(entrada.despues ? { despues: aJson(entrada.despues) } : {}),
      ip: ipParaAuditoria(entrada.ip),
    },
  });
}
