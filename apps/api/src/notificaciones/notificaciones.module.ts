import { Global, Module } from '@nestjs/common';
import { CampanaController } from './campana.controller.js';
import { CampanaService } from './campana.service.js';
import { Notificaciones, RELOJ_NOTIFICACIONES } from './notificaciones.service.js';
import { WebhookCorreoController } from './webhook-correo.controller.js';
import { WebhookCorreoService } from './webhook-correo.service.js';

/**
 * Notificaciones (03 §4.10 plantilla_mensaje, notificacion y envio_mensaje; T-24 #193): servicio de
 * envíos por correo (`Notificaciones`), campana (07 §12) y webhook de rebotes del correo. Global: lo
 * usan acceso y usuarios (etapa 0) y las historias de la etapa 2; WhatsApp llega con HU-S04 (#75).
 */
@Global()
@Module({
  controllers: [CampanaController, WebhookCorreoController],
  providers: [
    Notificaciones,
    CampanaService,
    WebhookCorreoService,
    { provide: RELOJ_NOTIFICACIONES, useValue: { ahora: () => new Date() } },
  ],
  exports: [Notificaciones, RELOJ_NOTIFICACIONES],
})
export class NotificacionesModule {}
