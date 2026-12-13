import { Module } from '@nestjs/common';
import { TableroController } from './tablero.controller.js';
import { TableroService } from './tablero.service.js';

/**
 * Reportes (03 §4.11 reporte_programado y ejecucion_reporte): tablero (HU-A01 #71), reporte de avance
 * y envíos programados (HU-A10 #74), con los indicadores de RN-REP-04 de @novit/reglas. El alcance
 * (alcance-reporte.ts) y los pares trabajador–curso (pares-cumplimiento.ts) son comunes al tablero y
 * al reporte de avance.
 */
@Module({
  controllers: [TableroController],
  providers: [TableroService],
})
export class ReportesModule {}
