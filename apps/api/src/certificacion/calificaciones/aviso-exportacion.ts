import { Inject, Injectable, Logger } from '@nestjs/common';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import {
  SERVICIO_CORREO,
  type ServicioCorreo,
} from '../../infraestructura/correo/servicio-correo.js';

export interface DatosAvisoExportacion {
  exportacionId: string;
  usuarioId: string;
  tipo: string;
  filas: number;
  expiraEn: Date;
}

/** Enlace de la web que pide GET /exportaciones/{id} con la sesión y descarga el archivo. */
export const enlaceExportacion = (webOrigen: string, id: string): string =>
  `${webOrigen.replace(/\/$/, '')}/exportaciones/${id}`;

/**
 * Aviso de RN-CER-09 (CP-CAL-06): la exportación de más de 5,000 filas está lista. El correo lleva
 * un enlace a la web que vence con el archivo, a las 24 horas; la descarga usa una URL firmada de 15
 * minutos que se pide al abrir el enlace (los archivos nunca son públicos, 03 §1).
 *
 * Punto de integración con T-24 (#193): mientras el servicio de notificaciones no esté en main, el
 * aviso sale directo por el servicio de correo, solo por correo (sin WhatsApp ni campana). Al llegar
 * T-24, esta clase pasa a encolar el aviso en notificaciones (bitácora, reintentos y horario).
 */
@Injectable()
export class AvisoExportacion {
  private readonly logger = new Logger(AvisoExportacion.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(SERVICIO_CORREO) private readonly correo: ServicioCorreo,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async avisarLista(d: DatosAvisoExportacion): Promise<void> {
    // Proceso del sistema: la API ya autorizó la exportación al crearla.
    const usuario = await this.bd.conSistema((tx) =>
      tx.usuario.findFirst({
        where: { id: d.usuarioId, eliminado_en: null },
        select: { nombres: true, email: true, correo_invalido_en: true },
      }),
    );
    if (!usuario?.email || usuario.correo_invalido_en !== null) {
      // Sin correo válido no hay aviso; el archivo sigue disponible en GET /exportaciones/{id}.
      this.logger.warn(
        `La exportación ${d.exportacionId} está lista, pero su usuario no tiene correo.`,
      );
      return;
    }
    const enlace = enlaceExportacion(this.config.WEB_ORIGEN, d.exportacionId);
    const vence = d.expiraEn.toLocaleString('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const que = d.tipo === 'calificaciones_csv' ? 'CSV filtrado' : 'Excel';
    const filas = d.filas.toLocaleString('es-PE');
    await this.correo.enviar({
      para: [usuario.email],
      asunto: 'Tu exportación de calificaciones está lista',
      texto: [
        `Hola, ${usuario.nombres}:`,
        '',
        `Tu ${que} de calificaciones (${filas} filas) ya está listo.`,
        'Descárgalo con este enlace, que vence en 24 horas:',
        enlace,
        `Vence el ${vence}.`,
        '',
        'Escuela de Prevención FeSeguros',
      ].join('\n'),
      html: [
        `<p>Hola, ${escapar(usuario.nombres)}:</p>`,
        `<p>Tu ${que} de calificaciones (${filas} filas) ya está listo.</p>`,
        `<p><a href="${escapar(enlace)}">Descargar el archivo</a></p>`,
        `<p>El enlace vence en 24 horas, el ${escapar(vence)}.</p>`,
        '<p>Escuela de Prevención FeSeguros</p>',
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
