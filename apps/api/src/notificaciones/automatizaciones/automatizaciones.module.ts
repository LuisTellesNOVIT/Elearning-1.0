import { Global, Module } from '@nestjs/common';
import { AutomatizacionesController, EnviosController } from './automatizaciones.controller.js';
import { AutomatizacionesService } from './automatizaciones.service.js';
import { AutomatizacionesTarea, EventosAutomatizacion } from './automatizaciones.tarea.js';
import { EjecucionAutomatizacionesService } from './ejecucion-automatizaciones.service.js';

/**
 * Automatizaciones de recordatorio (03 §4.10 automatizacion; HU-A08 #81): reglas por evento con un
 * mensaje del catálogo del evento (P-112 #211, P-113 #212), su ejecución diaria y por evento, y la
 * bitácora de envíos (07 §12). Global para que la matrícula y la evaluación avisen sus eventos
 * (EventosAutomatizacion) sin importar el módulo de notificaciones.
 */
@Global()
@Module({
  controllers: [AutomatizacionesController, EnviosController],
  providers: [
    AutomatizacionesService,
    EjecucionAutomatizacionesService,
    AutomatizacionesTarea,
    EventosAutomatizacion,
  ],
  exports: [EventosAutomatizacion, EjecucionAutomatizacionesService],
})
export class AutomatizacionesModule {}
