import { enlaceDelCorreo, rutaDelCorreo } from '@novit/reglas';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';

export interface DatosAvisoExportacion {
  exportacionId: string;
  usuarioId: string;
  tipo: string;
  filas: number;
}

/** Plantilla de la semilla (03 §4.10) del aviso de exportación lista. */
export const PLANTILLA_EXPORTACION_LISTA = 'exportacion_lista';

/** Ruta de la web que pide GET /exportaciones/{id} con la sesión y descarga el archivo. */
export const rutaExportacion = (id: string): string =>
  rutaDelCorreo('exportacion_lista', { exportacion_id: id });

/** Enlace del correo: la ruta en la web pública. */
export const enlaceExportacion = (webOrigen: string, id: string): string =>
  enlaceDelCorreo('exportacion_lista', webOrigen, { exportacion_id: id });

/**
 * Aviso de RN-CER-09 (CP-CAL-06; P-128, #231): la exportación de más de 5,000 filas está lista. Sale
 * por el servicio de notificaciones de T-24 (#193) con la plantilla `exportacion_lista`: correo a
 * quien la pidió, con el enlace que vence con el archivo a las 24 horas, y aviso en la campana. Es un
 * aviso (RN-NOT-02): de noche espera a las 07:00; remitente de administración (RN-NOT-06). La
 * descarga usa una URL firmada de 15 minutos que se pide al abrir el enlace (03 §1).
 */
@Injectable()
export class AvisoExportacion {
  private readonly logger = new Logger(AvisoExportacion.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async avisarLista(d: DatosAvisoExportacion): Promise<void> {
    // Proceso del sistema: la API ya autorizó la exportación al crearla.
    const usuario = await this.bd.conSistema((tx) =>
      tx.usuario.findFirst({
        where: { id: d.usuarioId, eliminado_en: null },
        select: { nombres: true, empresa_id: true },
      }),
    );
    if (usuario === null) {
      this.logger.warn(`La exportación ${d.exportacionId} está lista, pero su usuario no existe.`);
      return;
    }
    const que = d.tipo === 'calificaciones_csv' ? 'CSV filtrado' : 'Excel';
    await this.notificaciones.enviar({
      plantilla: PLANTILLA_EXPORTACION_LISTA,
      usuario_id: d.usuarioId,
      empresa_id: usuario.empresa_id,
      origen: 'aviso',
      audiencia: 'administracion',
      variables: {
        nombre: usuario.nombres,
        exportacion: `Calificaciones · ${que} · ${d.filas.toLocaleString('es-PE')} filas`,
        enlace: enlaceExportacion(this.config.WEB_ORIGEN, d.exportacionId),
      },
      campana: {
        tipo: 'exportacion',
        titulo: 'Tu exportación de calificaciones está lista',
        enlace: rutaExportacion(d.exportacionId),
      },
    });
  }
}
