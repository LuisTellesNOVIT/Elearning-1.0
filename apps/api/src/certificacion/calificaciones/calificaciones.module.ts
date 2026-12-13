import { Module } from '@nestjs/common';
import { AvisoExportacion } from './aviso-exportacion.js';
import { CalificacionesController, ExportacionesController } from './calificaciones.controller.js';
import { CalificacionesService } from './calificaciones.service.js';
import { ExportacionesService } from './exportaciones.service.js';

/**
 * Calificaciones y sus exportaciones (03 §4.6 exportacion): pantalla Calificaciones, Excel y CSV
 * (HU-A06 #72, RN-CER-07 a RN-CER-09). GET /exportaciones/{id} y ExportacionesService los reutiliza
 * HU-A10 (#74).
 */
@Module({
  controllers: [CalificacionesController, ExportacionesController],
  providers: [CalificacionesService, ExportacionesService, AvisoExportacion],
  exports: [CalificacionesService, ExportacionesService],
})
export class CalificacionesModule {}
