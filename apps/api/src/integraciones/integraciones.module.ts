import { Module } from '@nestjs/common';

/**
 * Integraciones (03 §4.14 integracion e integracion_flujo): consola de correo, WhatsApp, Emifast y
 * token de seguridad (HU-S04 #75, RN-INT-01 a RN-INT-07). Se registra vacío en T-23 (#192); el único
 * (tipo, aseguradora_id) de la decisión #133 ya está en la migración de la etapa 2.
 */
@Module({})
export class IntegracionesModule {}
