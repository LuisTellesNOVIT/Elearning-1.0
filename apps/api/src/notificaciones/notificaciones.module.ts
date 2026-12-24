import { Global, Module } from '@nestjs/common';
import { AvisosHechoModule } from './avisos-hecho/avisos-hecho.module.js';
import { AutomatizacionesModule } from './automatizaciones/automatizaciones.module.js';
import { AvisosProgramadosModule } from './avisos-programados/avisos-programados.module.js';
import { CampanaController } from './campana.controller.js';
import { CampanaService } from './campana.service.js';
import { CanalesPlataforma } from './canales-plataforma.js';
import { Notificaciones, RELOJ_NOTIFICACIONES } from './notificaciones.service.js';
import { PlantillasCorreoController } from './plantillas/plantillas-correo.controller.js';
import { PlantillasCorreoService } from './plantillas/plantillas-correo.service.js';
import { WebhookCorreoController } from './webhook-correo.controller.js';
import { PreferenciasController, PreferenciasService } from './preferencias.js';
import { RecordatoriosController } from './recordatorios.controller.js';
import { RecordatoriosService } from './recordatorios.service.js';
import { WebhookCorreoService } from './webhook-correo.service.js';

/**
 * Notificaciones (03 §4.10 plantilla_mensaje, notificacion y envio_mensaje; T-24 #193): servicio de
 * envíos por correo (`Notificaciones`), campana (07 §12) y webhook de rebotes del correo. Global: lo
 * usan acceso y usuarios (etapa 0) y las historias de la etapa 2. HU-S04 (#75) le suma WhatsApp
 * (RN-NOT-01, RN-NOT-04, P-105 #203) y `PATCH /me/preferencias` (RN-NOT-05). Las automatizaciones
 * (HU-A08) van en el submódulo automatizaciones (T-25 #223).
 */
@Global()
@Module({
  imports: [AutomatizacionesModule, AvisosHechoModule, AvisosProgramadosModule],
  controllers: [
    CampanaController,
    WebhookCorreoController,
    PreferenciasController,
    // T-79 (#434): recordatorio manual del admin (RN-NOT-07).
    RecordatoriosController,
    // T-135 (#562): plantillas de correo por rol y modo de pruebas (RN-NOT-08 a RN-NOT-10).
    PlantillasCorreoController,
  ],
  providers: [
    Notificaciones,
    CampanaService,
    WebhookCorreoService,
    // HU-S04 (#75): estado del correo y de WhatsApp en cada envío, y el consentimiento.
    CanalesPlataforma,
    PreferenciasService,
    RecordatoriosService,
    PlantillasCorreoService,
    { provide: RELOJ_NOTIFICACIONES, useValue: { ahora: () => new Date() } },
  ],
  exports: [Notificaciones, RELOJ_NOTIFICACIONES],
})
export class NotificacionesModule {}
