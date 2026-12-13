import { Inject, Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import { estaBloqueada, LIMITES_ACCESO } from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { VIGENCIA_2FA_REVELAR_MS } from '../seguridad/secretos-visibles.js';
import { descifrar, verificarTotp } from './criptografia.js';
import { SECRETOS_ACCESO, type SecretosAcceso } from './secretos.js';

/** Acción de auditoría de cada 2FA correcto: el del login y la confirmación de «Mostrar». */
export const ACCION_DOS_PASOS = 'dos_pasos.verificar';

/** Código incorrecto en la confirmación de «Mostrar» (T-29 #244, M3 de #95). */
export const ACCION_DOS_PASOS_FALLIDO = 'dos_pasos.fallido';

/** Bloqueo de la cuenta por el tercer código incorrecto en «Mostrar» (RN-SEG-06, decisión #130). */
export const ACCION_DOS_PASOS_BLOQUEAR = 'dos_pasos.bloquear';

/** Estados desde los que la cuenta puede pasar a bloqueado (08 · Usuario, #143 B2). */
const ESTADOS_CON_ACCESO = ['activo', 'bloqueado'] as const;

/** Resultado de confirmar el código de «Mostrar». */
export type ConfirmacionDosPasos =
  | { resultado: 'correcto' }
  | { resultado: 'incorrecto'; restantes: number }
  | { resultado: 'bloqueado' };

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
          creado_en: { gt: desde },
        },
      }),
    );
    return n > 0;
  }

  /**
   * Confirma el código de la app autenticadora. Si es correcto queda registrado como 2FA reciente.
   * Un código de recuperación no sirve aquí: es de un solo uso y solo para entrar.
   *
   * Tiene el mismo límite que el 2FA del login (RN-SEG-06, decisión #130; T-29 #244): el tercer
   * código incorrecto seguido bloquea la cuenta 15 minutos (usuario.estado = bloqueado). Los fallos
   * se cuentan desde el último 2FA correcto o el último bloqueo, con la fila de la cuenta tomada
   * para que dos pedidos a la vez no pasen juntos el límite. Cada fallo y el bloqueo quedan
   * auditados (RN-SEG-12), nunca el código.
   */
  async confirmar(
    usuarioId: string,
    codigo: string,
    ahora: Date,
    ip: string | null,
  ): Promise<ConfirmacionDosPasos> {
    return this.bd.conSistema(async (tx) => {
      await tx.$queryRaw`SELECT id FROM usuario WHERE id = ${usuarioId}::uuid FOR UPDATE`;
      const usuario = await tx.usuario.findFirst({
        where: { id: usuarioId, eliminado_en: null },
        select: { totp_secreto: true, empresa_id: true, bloqueado_hasta: true },
      });
      if (usuario === null) return { resultado: 'incorrecto', restantes: 0 };
      if (estaBloqueada(usuario.bloqueado_hasta, ahora)) return { resultado: 'bloqueado' };

      let correcto = false;
      if (usuario.totp_secreto !== null && /^\d{6}$/.test(codigo)) {
        try {
          const secreto = descifrar(this.secretos.totp, usuario.totp_secreto);
          correcto = verificarTotp(secreto, codigo, ahora);
        } catch {
          correcto = false;
        }
      }
      const auditoria = { usuario_id: usuarioId, empresa_id: usuario.empresa_id, ip };
      if (correcto) {
        await registrarDosPasos(tx, { ...auditoria, canal: 'app' });
        return { resultado: 'correcto' };
      }

      await registrarAuditoria(tx, {
        ...auditoria,
        accion: ACCION_DOS_PASOS_FALLIDO,
        entidad: 'usuario',
        entidad_id: usuarioId,
        despues: { canal: 'app', origen: ORIGEN_REVELAR },
      });
      const ultimo = await tx.registroAuditoria.findFirst({
        where: {
          usuario_id: usuarioId,
          accion: { in: [ACCION_DOS_PASOS, ACCION_DOS_PASOS_BLOQUEAR] },
        },
        orderBy: { creado_en: 'desc' },
        select: { creado_en: true },
      });
      const fallos = await tx.registroAuditoria.count({
        where: {
          usuario_id: usuarioId,
          accion: ACCION_DOS_PASOS_FALLIDO,
          ...(ultimo ? { creado_en: { gt: ultimo.creado_en } } : {}),
        },
      });
      const restantes = LIMITES_ACCESO.intentosCodigo - fallos;
      if (restantes > 0) return { resultado: 'incorrecto', restantes };

      // 08 · Usuario (#143, B2): activo → bloqueado, nunca desde otro estado.
      const bloqueadoHasta = new Date(ahora.getTime() + LIMITES_ACCESO.bloqueoMs);
      await tx.usuario.updateMany({
        where: { id: usuarioId, estado: { in: [...ESTADOS_CON_ACCESO] } },
        data: { estado: 'bloqueado', bloqueado_hasta: bloqueadoHasta },
      });
      await registrarAuditoria(tx, {
        ...auditoria,
        accion: ACCION_DOS_PASOS_BLOQUEAR,
        entidad: 'usuario',
        entidad_id: usuarioId,
        despues: {
          estado: 'bloqueado',
          bloqueado_hasta: bloqueadoHasta.toISOString(),
          origen: ORIGEN_REVELAR,
        },
      });
      return { resultado: 'bloqueado' };
    });
  }
}

/** Origen de los fallos y del bloqueo en la auditoría: la confirmación de «Mostrar». */
const ORIGEN_REVELAR = 'integracion.revelar_secreto';
