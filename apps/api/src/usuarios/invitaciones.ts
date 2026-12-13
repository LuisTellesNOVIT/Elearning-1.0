import { Inject, Injectable } from '@nestjs/common';
import { VIGENCIA_INVITACION_DIAS } from '@novit/reglas';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { Notificaciones } from '../notificaciones/notificaciones.service.js';
import { enlaceInvitacion } from './alta.js';

export interface DatosInvitacion {
  usuarioId: string;
  empresaId: string | null;
  nombres: string;
  token: string;
  expiraEn: Date;
}

/**
 * Invitación (RN-USR-05): el enlace de activación sale por correo con el servicio de notificaciones
 * (T-24 #193), con la plantilla «invitacion» y sus textos de la etapa 0. En la etapa 0 no se envía
 * ningún WhatsApp (decisiones #3 y #12). Es el enlace de activación de la excepción de RN-NOT-02:
 * sale también de noche (P-126 #227, punto 3).
 */
@Injectable()
export class Invitaciones {
  constructor(
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  enlace(token: string): string {
    return enlaceInvitacion(this.config.WEB_ORIGEN, token);
  }

  /**
   * Encola el correo. Quien llama lo hace después de confirmar la transacción que emite el enlace y,
   * si encolar falla, deshace lo guardado (#141, #149): no queda un usuario o un enlace sin correo.
   */
  async encolar(datos: DatosInvitacion): Promise<void> {
    const vence = datos.expiraEn.toLocaleDateString('es-PE', {
      timeZone: 'America/Lima',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    await this.notificaciones.enviar({
      plantilla: 'invitacion',
      usuario_id: datos.usuarioId,
      empresa_id: datos.empresaId,
      origen: 'solicitud',
      variables: {
        nombre: datos.nombres,
        dias: String(VIGENCIA_INVITACION_DIAS),
        vence_en: vence,
        enlace: this.enlace(datos.token),
      },
    });
  }
}
