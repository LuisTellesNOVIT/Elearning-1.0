import { Inject, Injectable, Logger } from '@nestjs/common';
import { BaseDatos } from '../base-datos/base-datos.js';
import { RELOJ_NOTIFICACIONES, type RelojNotificaciones } from './notificaciones.service.js';

/** Aviso del proveedor de correo (Resend, «Event types»). Solo se leen los campos que se usan. */
export interface EventoCorreo {
  type?: unknown;
  data?: { email_id?: unknown; bounce?: { type?: unknown } | null } | null;
}

export type ResultadoEvento = 'rebotado' | 'entregado' | 'sin_cambios';

export const ERROR_REBOTE = 'Rebote permanente: la dirección no existe o no acepta correo.';

/**
 * Avisos del proveedor de correo (P-106 #204, punto 5): el rebote permanente deja el envío
 * `rebotado` y marca usuario.correo_invalido_en (RN-NOT-03, P-104 #202); la entrega lo deja
 * `entregado`. Un aviso repetido no cambia nada. Fuera del alcance por empresa: escribe con el
 * contexto del sistema, después de validar la firma.
 */
@Injectable()
export class WebhookCorreoService {
  private readonly logger = new Logger(WebhookCorreoService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
  ) {}

  async registrar(evento: EventoCorreo): Promise<ResultadoEvento> {
    const tipo = typeof evento.type === 'string' ? evento.type : '';
    const proveedorId = evento.data?.email_id;
    if (typeof proveedorId !== 'string' || proveedorId === '') return 'sin_cambios';
    if (tipo === 'email.bounced') {
      const clase = evento.data?.bounce?.type;
      // Resend avisa en email.bounced el rebote definitivo; si trae la clase, solo cuenta «Permanent».
      const permanente = clase === undefined || clase === null || clase === 'Permanent';
      return permanente ? this.rebote(proveedorId) : 'sin_cambios';
    }
    if (tipo === 'email.delivered') return this.entrega(proveedorId);
    return 'sin_cambios';
  }

  private async rebote(proveedorId: string): Promise<ResultadoEvento> {
    const ahora = this.reloj.ahora();
    return this.bd.conSistema(async (tx) => {
      const envio = await tx.envioMensaje.findFirst({
        where: { proveedor_id: proveedorId, canal: 'correo' },
        select: { id: true, estado: true, usuario_id: true, destino: true },
      });
      if (envio === null || envio.estado === 'rebotado') return 'sin_cambios';
      await tx.envioMensaje.update({
        where: { id: envio.id },
        data: { estado: 'rebotado', error: ERROR_REBOTE },
      });
      if (envio.usuario_id !== null) {
        // Solo si la persona sigue con ese correo: si ya lo cambió, el nuevo no se marca.
        const r = await tx.usuario.updateMany({
          where: { id: envio.usuario_id, email: envio.destino, correo_invalido_en: null },
          data: { correo_invalido_en: ahora },
        });
        if (r.count > 0) this.logger.warn(`Correo marcado como no válido (envío ${envio.id}).`);
      }
      return 'rebotado';
    });
  }

  private async entrega(proveedorId: string): Promise<ResultadoEvento> {
    const r = await this.bd.conSistema((tx) =>
      tx.envioMensaje.updateMany({
        where: { proveedor_id: proveedorId, canal: 'correo', estado: 'enviado' },
        data: { estado: 'entregado' },
      }),
    );
    return r.count > 0 ? 'entregado' : 'sin_cambios';
  }
}
