import { createHash, randomBytes } from 'node:crypto';
import { VIGENCIA_INVITACION_DIAS } from '@novit/reglas';
import type { TransaccionPrisma } from './alcance.js';

// Invitación (RN-USR-05, RN-SEG-13, decisión #115). Vive en @novit/db para que la API (alta de
// usuarios, Emifast) y el comando del primer superadmin (T-46, #313) emitan el mismo token que
// acepta POST /auth/activar (#306).

export interface InvitacionEmitida {
  token: string;
  expira_en: Date;
  /** Fila de token_acceso emitida (para deshacerla si no se puede encolar el correo, #149). */
  id: string;
  /** Invitaciones pendientes que esta anuló (para devolverlas a vigentes si se deshace, #149). */
  anuladas: string[];
}

/** SHA-256 del token: lo único que se guarda (decisión #115). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Emite una invitación de 7 días: anula las pendientes del usuario (solo vale la última) y guarda el
 * hash de un token aleatorio de 256 bits. `emitidoPor` es el admin que la reenvió o copió; nulo en el
 * alta, que la emite el sistema.
 */
export async function emitirInvitacion(
  tx: TransaccionPrisma,
  usuario: { id: string; empresa_id: string | null },
  emitidoPor: string | null,
  ahora: Date = new Date(),
): Promise<InvitacionEmitida> {
  const pendientes = await tx.tokenAcceso.findMany({
    where: { usuario_id: usuario.id, tipo: 'invitacion', usado_en: null, anulado_en: null },
    select: { id: true },
  });
  const anuladas = pendientes.map((t) => t.id);
  if (anuladas.length > 0) {
    await tx.tokenAcceso.updateMany({
      where: { id: { in: anuladas } },
      data: { anulado_en: ahora },
    });
  }
  const token = randomBytes(32).toString('base64url');
  const expira_en = new Date(ahora.getTime() + VIGENCIA_INVITACION_DIAS * 24 * 60 * 60 * 1000);
  const fila = await tx.tokenAcceso.create({
    data: {
      usuario_id: usuario.id,
      empresa_id: usuario.empresa_id,
      tipo: 'invitacion',
      token_hash: hashToken(token),
      expira_en,
      emitido_por: emitidoPor,
    },
    select: { id: true },
  });
  return { token, expira_en, id: fila.id, anuladas };
}

/** Enlace de activación de la invitación en la web (lo atiende POST /auth/activar, HU-T01 #59). */
export function enlaceInvitacion(webOrigen: string, token: string): string {
  return `${webOrigen.replace(/\/$/, '')}/activar/${token}`;
}
