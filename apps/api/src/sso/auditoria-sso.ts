import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';

/**
 * Auditoría del SSO (RN-SEG-12: cambios en integraciones e inicios de sesión) con la auditoría de
 * #53: la misma función que usa `AuditoriaService.registrar`, dentro de la transacción de la acción
 * para que ambas se confirmen o se deshagan juntas. `quitarDatosSensibles` y la base impiden
 * guardar secretos. Cuando AuditoriaModule se importe en AppModule (#59), se puede inyectar
 * AuditoriaService en su lugar.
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

export async function registrarAuditoriaSso(
  tx: TransaccionPrisma,
  entrada: EntradaAuditoriaSso,
): Promise<void> {
  await registrarAuditoria(tx, entrada);
}
