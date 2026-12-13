import { Inject, Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import { BaseDatos } from '../base-datos/base-datos.js';
import { VIGENCIA_2FA_REVELAR_MS } from '../seguridad/secretos-visibles.js';
import { descifrar, verificarTotp } from './criptografia.js';
import { SECRETOS_ACCESO, type SecretosAcceso } from './secretos.js';

/** Acción de auditoría de cada 2FA correcto: el del login y la confirmación de «Mostrar». */
export const ACCION_DOS_PASOS = 'dos_pasos.verificar';

/**
 * Registra un 2FA correcto (RN-SEG-12). Lo llama el login al verificar el código y la confirmación
 * de «Mostrar» (RN-SEG-11). El registro de auditoría es de solo inserción: el momento no se puede
 * adelantar después.
 */
export async function registrarDosPasos(
  tx: TransaccionPrisma,
  entrada: { usuario_id: string; empresa_id: string | null; canal: string; ip?: string | null },
): Promise<void> {
  await registrarAuditoria(tx, {
    usuario_id: entrada.usuario_id,
    empresa_id: entrada.empresa_id,
    accion: ACCION_DOS_PASOS,
    entidad: 'usuario',
    entidad_id: entrada.usuario_id,
    despues: { canal: entrada.canal },
    ip: entrada.ip ?? null,
  });
}

/**
 * RN-SEG-11: «Mostrar» una credencial exige un 2FA de hace menos de 10 minutos. Si el último es más
 * antiguo, la persona confirma con un código de su app autenticadora (el superadmin, único con
 * integracion.gestionar, usa TOTP: decisión #7).
 */
@Injectable()
export class DosPasosReciente {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(SECRETOS_ACCESO) private readonly secretos: SecretosAcceso,
  ) {}

  /** ¿Hay un 2FA correcto de la persona en los últimos 10 minutos? */
  async esReciente(usuarioId: string, ahora: Date): Promise<boolean> {
    const desde = new Date(ahora.getTime() - VIGENCIA_2FA_REVELAR_MS);
    const n = await this.bd.conSistema((tx) =>
      tx.registroAuditoria.count({
        where: {
          usuario_id: usuarioId,
          accion: ACCION_DOS_PASOS,
          creado_en: { gt: desde, lte: ahora },
        },
      }),
    );
    return n > 0;
  }

  /**
   * Confirma el código de la app autenticadora. Si es correcto queda registrado como 2FA reciente.
   * Un código de recuperación no sirve aquí: es de un solo uso y solo para entrar.
   */
  async confirmar(
    usuarioId: string,
    codigo: string,
    ahora: Date,
    ip: string | null,
  ): Promise<boolean> {
    if (!/^\d{6}$/.test(codigo)) return false;
    return this.bd.conSistema(async (tx) => {
      const usuario = await tx.usuario.findFirst({
        where: { id: usuarioId, eliminado_en: null },
        select: { totp_secreto: true, empresa_id: true },
      });
      if (usuario?.totp_secreto == null) return false;
      let secreto: string;
      try {
        secreto = descifrar(this.secretos.totp, usuario.totp_secreto);
      } catch {
        return false;
      }
      if (!verificarTotp(secreto, codigo, ahora)) return false;
      await registrarDosPasos(tx, {
        usuario_id: usuarioId,
        empresa_id: usuario.empresa_id,
        canal: 'app',
        ip,
      });
      return true;
    });
  }
}
