import { Inject, Injectable } from '@nestjs/common';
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
export class Invitaciones {
  private procesadorRegistrado = false;

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(SERVICIO_CORREO) private readonly correo: ServicioCorreo,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /**
   * Registra el job al primer uso y no al arrancar: Vercel Queues aún no tiene ruta de entrega
   * para este tema (colas-vercel.ts) y la API debe poder arrancar allí igual.
   */
  private registrarProcesador(): void {
    if (this.procesadorRegistrado) return;
    this.colas.registrarProcesador<CargaInvitacion>(TEMA_INVITACION, (carga) => this.enviar(carga));
    this.procesadorRegistrado = true;
  }

  enlace(token: string): string {
    return enlaceInvitacion(this.config.WEB_ORIGEN, token);
  }

  async encolar(carga: CargaInvitacion): Promise<void> {
    this.registrarProcesador();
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
