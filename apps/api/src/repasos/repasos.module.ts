import { Global, Module } from '@nestjs/common';
import { ConfiguracionRepasoService } from './configuracion-repaso.service.js';
import { CreacionRepasosService } from './creacion-repasos.service.js';
import { MisRepasosService } from './mis-repasos.service.js';
import { MisRepasosController, RepasosController } from './repasos.controller.js';
import { RepasosTarea } from './repasos.tarea.js';
import { ResultadosRepasoService } from './resultados-repaso.service.js';

/**
 * Repaso configurable después de aprobar (T-160 #601, RN-RPS-01 a RN-RPS-07). Global: el job de cierre
 * de intentos (evaluacion) encola su corrida, como la de los avisos programados.
 */
@Global()
@Module({
  controllers: [RepasosController, MisRepasosController],
  providers: [
    ConfiguracionRepasoService,
    CreacionRepasosService,
    MisRepasosService,
    ResultadosRepasoService,
    RepasosTarea,
  ],
  // MisRepasosService: Inicio muestra los pendientes (GET /me/inicio).
  exports: [CreacionRepasosService, MisRepasosService, RepasosTarea],
})
export class RepasosModule {}
