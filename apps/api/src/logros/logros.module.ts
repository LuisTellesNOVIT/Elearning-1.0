import { Module } from '@nestjs/common';
import { ComunidadesModule } from '../comunidades/comunidades.module.js';
import { MatriculaModule } from '../matricula/matricula.module.js';
import { InsigniasService } from './insignias.service.js';
import { LogrosController } from './logros.controller.js';
import { LogrosService } from './logros.service.js';
import { LogrosTareas } from './logros.tarea.js';
import { PuntosService } from './puntos.service.js';
import { RendimientoService } from './rendimiento.service.js';

/**
 * Logros (03 §4.9; T-33 #262, HU-T10 #88): insignias, insignias obtenidas y libro de puntos.
 * «Logros» y «Mi rendimiento» del trabajador (GET /me/logros y /me/rendimiento), los ganchos que
 * usan progreso y evaluación (LogrosService), la racha de los lunes y el job diario de las 00:30
 * (P-159 #323).
 */
@Module({
  imports: [ComunidadesModule, MatriculaModule],
  controllers: [LogrosController],
  providers: [PuntosService, InsigniasService, LogrosService, RendimientoService, LogrosTareas],
  exports: [PuntosService, LogrosService],
})
export class LogrosModule {}
