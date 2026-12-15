import { Module } from '@nestjs/common';
import {
  ActivacionEmpresaController,
  CumplimientoController,
} from './activacion-empresa.controller.js';
import { ActivacionEmpresaService } from './activacion-empresa.service.js';
import { ActivacionTareas } from './activacion.tarea.js';

/**
 * Activación en la empresa (HU-A14 #78): panel con el % de activación y el sello (RN-ACT-13,
 * RN-ACT-14), planilla con desbloqueo y reenvío del enlace (RN-ACT-04, RN-ACT-15), solicitudes de
 * acceso (RN-ACT-09, RN-ACT-10), Kit de arranque (RN-ACT-16), reporte de cumplimiento y los jobs de
 * las 02:00 y de los lunes a las 08:00.
 */
@Module({
  controllers: [ActivacionEmpresaController, CumplimientoController],
  providers: [ActivacionEmpresaService, ActivacionTareas],
  exports: [ActivacionEmpresaService],
})
export class ActivacionEmpresaModule {}
