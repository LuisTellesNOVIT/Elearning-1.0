import { Module } from '@nestjs/common';
import { ExportacionesReporteService } from './exportaciones-reporte.service.js';
import { ProgramadosService } from './programados.service.js';
import { ReporteAvanceService } from './reporte-avance.service.js';
import { ReporteCursosService } from './reporte-cursos.service.js';
import { ReportesController } from './reportes.controller.js';
import { ReportesProgramadosTarea } from './reportes-programados.tarea.js';
import { TableroController } from './tablero.controller.js';
import { TableroService } from './tablero.service.js';

/**
 * Reportes (03 §4.11 reporte_programado y ejecucion_reporte): tablero (HU-A01 #71), reporte de avance,
 * su PDF y su Excel, y los envíos programados (HU-A10 #74), con los indicadores de RN-REP-04 de
 * @novit/reglas. El alcance (alcance-reporte.ts) y la lectura de los pares trabajador–curso
 * (pares-cumplimiento.ts) son comunes al tablero y al reporte de avance.
 */
@Module({
  controllers: [TableroController, ReportesController],
  providers: [
    TableroService,
    ReporteAvanceService,
    ReporteCursosService,
    ExportacionesReporteService,
    ProgramadosService,
    ReportesProgramadosTarea,
  ],
  exports: [ReporteAvanceService, ProgramadosService],
})
export class ReportesModule {}
