import { Module } from '@nestjs/common';
import { AuditoriaService } from './auditoria.service.js';
import { DepuracionAuditoriaTarea } from './depuracion-auditoria.tarea.js';

/**
 * Módulo de auditoría (4.15 del modelo de datos, RN-SEG-12): registro de acciones sensibles y job
 * diario que borra los registros con más de 2 años. Necesita SERVICIO_COLAS (InfraestructuraModule)
 * y que otro módulo global provea CLIENTE_AUDITORIA con el cliente de Prisma de la API; por eso
 * todavía no se importa en AppModule: se importa cuando exista ese cliente (#52) o la primera
 * historia que audite (login, HU-T01).
 */
@Module({
  providers: [AuditoriaService, DepuracionAuditoriaTarea],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
