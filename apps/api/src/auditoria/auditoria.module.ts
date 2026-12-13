import { Module } from '@nestjs/common';
import { AuditoriaService } from './auditoria.service.js';
import { DepuracionAuditoriaTarea } from './depuracion-auditoria.tarea.js';

/**
 * Módulo de auditoría (4.15 del modelo de datos, RN-SEG-12): registro de acciones sensibles y job
 * diario que borra los registros con más de 2 años (decisión #102). Necesita SERVICIO_COLAS
 * (InfraestructuraModule) y `BaseDatos` (BaseDatosModule), con la RLS de #52.
 */
@Module({
  providers: [AuditoriaService, DepuracionAuditoriaTarea],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
