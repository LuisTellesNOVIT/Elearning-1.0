import { Global, Module } from '@nestjs/common';
import { AvisosProgramadosService } from './avisos-programados.service.js';
import { AvisosProgramadosTarea } from './avisos-programados.tarea.js';

/**
 * Avisos programados de las plantillas de correo (RN-NOT-12, T-135 #562). Global: el job de cierre de
 * intentos (evaluacion) encola sus corridas sin importar el módulo de notificaciones.
 */
@Global()
@Module({
  providers: [AvisosProgramadosService, AvisosProgramadosTarea],
  exports: [AvisosProgramadosService, AvisosProgramadosTarea],
})
export class AvisosProgramadosModule {}
