import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { VIGENCIA_INVITACION_DIAS } from '@novit/reglas';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { SERVICIO_CORREO, type ServicioCorreo } from '../infraestructura/correo/servicio-correo.js';
import { enlaceInvitacion } from './alta.js';

export const TEMA_INVITACION = 'usuarios-invitacion';

export interface CargaInvitacion {
  email: string;
  nombres: string;
  token: string;
  expira_en: string;
}

/**
 * Job de invitación (RN-USR-05): envía el enlace de activación por correo. En la etapa 0 no se
 * envía ningún WhatsApp (decisiones #3 y #12).
 */
@Injectable()
export class Invitaciones implements OnModuleInit {
  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(SERVICIO_CORREO) private readonly correo: ServicioCorreo,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** En Vercel el consumidor del tema (servicio `cola-usuarios-invitacion`, #141) llama a este procesador. */
  onModuleInit(): void {
    this.colas.registrarProcesador<CargaInvitacion>(TEMA_INVITACION, (carga) => this.enviar(carga));
  }

  enlace(token: string): string {
    return enlaceInvitacion(this.config.WEB_ORIGEN, token);
  }

  /**
   * Encola el correo. Quien llama lo hace después de confirmar la transacción que emite el enlace y,
   * si encolar falla, deshace lo guardado (#141, #149): no queda un usuario o un enlace sin correo.
   */
  async encolar(carga: CargaInvitacion): Promise<void> {
    await this.colas.encolar(TEMA_INVITACION, carga);
  }

  private async enviar(carga: CargaInvitacion): Promise<void> {
    const enlace = this.enlace(carga.token);
    const vence = new Date(carga.expira_en).toLocaleDateString('es-PE', {
      timeZone: 'America/Lima',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    await this.correo.enviar({
      para: [carga.email],
      asunto: 'Tu invitación a la Escuela de Prevención',
      texto: [
        `Hola, ${carga.nombres}:`,
        '',
        'Tu empresa te invitó a la Escuela de Prevención de FeSeguros.',
        `Activa tu cuenta con este enlace (vence en ${VIGENCIA_INVITACION_DIAS} días, el ${vence}):`,
        enlace,
        '',
        'Si no esperabas este correo, ignóralo.',
      ].join('\n'),
      html: [
        `<p>Hola, ${escapar(carga.nombres)}:</p>`,
        '<p>Tu empresa te invitó a la Escuela de Prevención de FeSeguros.</p>',
        `<p><a href="${escapar(enlace)}">Activar mi cuenta</a></p>`,
        `<p>El enlace vence en ${VIGENCIA_INVITACION_DIAS} días, el ${vence}.</p>`,
        '<p>Si no esperabas este correo, ignóralo.</p>',
      ].join(''),
    });
  }
}

function escapar(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
