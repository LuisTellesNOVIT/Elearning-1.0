import { Module } from '@nestjs/common';
import { ComunidadesModule } from '../comunidades/comunidades.module.js';
import { LogrosTareas } from './logros.tarea.js';
import { PuntosService } from './puntos.service.js';

/**
 * Logros (03 §4.9; T-33 #262): insignias, insignias obtenidas y libro de puntos. Los endpoints («Mis
 * logros», «Mi rendimiento») y los ganchos en progreso y evaluación los agrega HU-T10 (#88). Expone
 * el servicio de puntos y corre la racha de los lunes y el job diario de las 00:30 (P-159 #323).
 */
@Module({
  imports: [ComunidadesModule],
  providers: [PuntosService, LogrosTareas],
  exports: [PuntosService],
})
export class LogrosModule {}
