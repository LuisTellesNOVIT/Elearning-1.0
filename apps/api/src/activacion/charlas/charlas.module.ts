import { Module } from '@nestjs/common';

/**
 * Modo charla (HU-A14 #84, 03 §4.13 charla y charla_asistente): registro de asistentes por el admin o
 * el supervisor de la sede (RN-ACT-12, decisión #58). Se registra vacío en T-25 (#223).
 */
@Module({})
export class CharlasModule {}
