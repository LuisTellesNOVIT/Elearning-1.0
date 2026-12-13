import { Inject, Injectable, Logger } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import { configCompleta } from '../integraciones/definiciones.js';
import { leerSecretos } from '../integraciones/secretos-integracion.js';
import { CIFRADO_SECRETOS, type CifradoSecretos } from '../seguridad/cifrado-secretos.js';

/** Estado del correo de la plataforma para un envío (HU-S04 #75). */
export interface EstadoCorreo {
  /**
   * RN-INT-04: con la integración desactivada no salen avisos por correo. Sin fila (bases sin la
   * migración de HU-S04), el correo del entorno sigue como en la etapa 0.
   */
  activa: boolean;
  /** Remitente de los avisos a administradores e internos (RN-NOT-06), sin el nombre. */
  remitenteAdministrador: string | null;
  /** Remitente fijo de los trabajadores, o null para «no-responder@{dominio_portal}». */
  remitenteTrabajador: string | null;
  /** Clave de la API guardada en la integración (RN-INT-02); sin ella, la del entorno. */
  credencial?: string;
  flujos: ReadonlyMap<string, boolean>;
}

export interface EstadoWhatsapp {
  integracionId: string | null;
  activa: boolean;
  numeroId: string | null;
  token?: string;
  flujos: ReadonlyMap<string, boolean>;
}

/**
 * Lee de `integracion` lo que el servicio de notificaciones necesita en cada envío: si el correo y
 * WhatsApp están activos (RN-INT-04), sus flujos, remitentes y claves (descifradas solo en memoria).
 */
@Injectable()
export class CanalesPlataforma {
  private readonly logger = new Logger(CanalesPlataforma.name);

  constructor(@Inject(CIFRADO_SECRETOS) private readonly cifrado: CifradoSecretos | null) {}

  private secretos(f: { id: string; secretos_cifrados: Uint8Array }): Record<string, string> {
    try {
      return leerSecretos(this.cifrado, f.id, f.secretos_cifrados).valores;
    } catch {
      this.logger.warn(`No se pudieron leer las claves de la integración ${f.id}.`);
      return {};
    }
  }

  private async fila(tx: TransaccionPrisma, tipo: 'correo' | 'whatsapp') {
    return tx.integracion.findFirst({
      where: { tipo, aseguradora_id: null },
      select: {
        id: true,
        activa: true,
        config: true,
        secretos_cifrados: true,
        flujos: { select: { clave: true, activo: true }, orderBy: { creado_en: 'asc' } },
      },
    });
  }

  async correo(tx: TransaccionPrisma): Promise<EstadoCorreo> {
    const f = await this.fila(tx, 'correo');
    if (f === null) {
      return {
        activa: true,
        remitenteAdministrador: null,
        remitenteTrabajador: null,
        flujos: new Map(),
      };
    }
    const config = configCompleta('correo', f.config);
    const trabajador =
      typeof config.remitente_trabajador === 'string' ? config.remitente_trabajador : '';
    const credencial = this.secretos(f).api_key;
    return {
      activa: f.activa,
      remitenteAdministrador:
        typeof config.remitente_administrador === 'string' ? config.remitente_administrador : null,
      remitenteTrabajador: trabajador === '' || trabajador.includes('{') ? null : trabajador,
      ...(credencial !== undefined ? { credencial } : {}),
      flujos: new Map(f.flujos.map((x) => [x.clave, x.activo])),
    };
  }

  async whatsapp(tx: TransaccionPrisma): Promise<EstadoWhatsapp> {
    const f = await this.fila(tx, 'whatsapp');
    if (f === null)
      return { integracionId: null, activa: false, numeroId: null, flujos: new Map() };
    const config = configCompleta('whatsapp', f.config);
    const token = this.secretos(f).token_acceso;
    return {
      integracionId: f.id,
      activa: f.activa,
      numeroId: typeof config.numero_id === 'string' ? config.numero_id : null,
      ...(token !== undefined ? { token } : {}),
      flujos: new Map(f.flujos.map((x) => [x.clave, x.activo])),
    };
  }
}
