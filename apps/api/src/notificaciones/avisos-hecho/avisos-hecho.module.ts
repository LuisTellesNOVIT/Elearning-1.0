import { Global, Module } from '@nestjs/common';
import { AvisosHechoService } from './avisos-hecho.service.js';
import { AvisosHechoTarea, AvisosPorHecho } from './avisos-hecho.tarea.js';

/**
 * Avisos por hecho (T-135 #562). Global para que activación, acceso, rutas, evaluación, certificados e
 * importación avisen (AvisosPorHecho) sin importar el módulo de notificaciones.
 */
@Global()
@Module({
  providers: [AvisosHechoService, AvisosPorHecho, AvisosHechoTarea],
  exports: [AvisosPorHecho],
})
export class AvisosHechoModule {}
