import { Module } from '@nestjs/common';
import { ActivacionAseguradoraController } from './activacion-aseguradora.controller.js';
import { ActivacionAseguradoraService } from './activacion-aseguradora.service.js';
import { COTIZACION_INCLUSIONES, CotizacionPorExcel } from './cotizacion-inclusiones.js';
import { SinArranqueTarea } from './sin-arranque.tarea.js';

/**
 * Activación vista por la aseguradora (HU-S05 #79): % por empresa (RN-ACT-13), bandeja de inclusión
 * SCTR (RN-ACT-11), «sin arranque» (RN-ACT-15) y «Reenviar kit» (RN-ACT-16). La cotización de
 * inclusiones queda detrás de COTIZACION_INCLUSIONES: un Excel mientras no haya API de Emifast
 * (RN-INT-14, decisión #33, P-120 #219).
 */
@Module({
  controllers: [ActivacionAseguradoraController],
  providers: [
    ActivacionAseguradoraService,
    SinArranqueTarea,
    { provide: COTIZACION_INCLUSIONES, useClass: CotizacionPorExcel },
  ],
  exports: [ActivacionAseguradoraService],
})
export class ActivacionAseguradoraModule {}
