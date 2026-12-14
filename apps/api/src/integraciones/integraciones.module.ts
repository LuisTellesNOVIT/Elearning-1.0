import { Module } from '@nestjs/common';
import { AccesoModule } from '../acceso/acceso.module.js';
import { EmifastModule } from './emifast/emifast.module.js';
import { IntegracionesController } from './integraciones.controller.js';
import { IntegracionesService } from './integraciones.service.js';
import { WebhookWhatsappController } from './webhook-whatsapp.controller.js';
import { WebhookWhatsappService } from './webhook-whatsapp.service.js';

/**
 * Integraciones (03 §4.14 integracion e integracion_flujo; HU-S04 #75): consola de correo,
 * WhatsApp, Emifast y token de seguridad (RN-INT-01 a RN-INT-07, RN-INT-16, RN-SEG-11) y el
 * webhook de WhatsApp (RN-INT-06, P-106 #204). El único (tipo, aseguradora_id) de la decisión #133
 * está en la migración de la etapa 2. La API de Emifast (HU-E01) va en el submódulo emifast (T-25 #223).
 */
@Module({
  imports: [AccesoModule, EmifastModule],
  controllers: [IntegracionesController, WebhookWhatsappController],
  providers: [IntegracionesService, WebhookWhatsappService],
  exports: [IntegracionesService],
})
export class IntegracionesModule {}
