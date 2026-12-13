import { Module } from '@nestjs/common';
import { AuditoriaService } from './auditoria.service.js';

/**
 * Módulo de auditoría (4.15 del modelo de datos). Necesita que otro módulo global provea
 * CLIENTE_AUDITORIA con el cliente de Prisma de la API; por eso todavía no se importa en AppModule:
 * se importa cuando exista ese cliente (#52) o la primera historia que audite (login, HU-T01).
 */
@Module({
  providers: [AuditoriaService],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
