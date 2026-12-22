import { Module } from '@nestjs/common';
import { ArchivosMuestra } from '../infraestructura/archivos/muestras.js';
import { LogrosModule } from '../logros/logros.module.js';
import { ComunidadesController } from './comunidades.controller.js';
import { ComunidadesModule } from './comunidades.module.js';
import { ComunidadesService } from './comunidades.service.js';
import { ModeracionService } from './moderacion.service.js';
import { PublicacionesController } from './publicaciones.controller.js';
import { PublicacionesService } from './publicaciones.service.js';

/**
 * Endpoints de las comunidades (07 §11; HU-T09 #87). Módulo aparte de ComunidadesModule (la
 * membresía, que usa Logros) para no crear una dependencia circular: las publicaciones usan el libro
 * de puntos y la insignia «Mentor» de LogrosModule (RN-LOG-03, RN-LOG-06).
 */
@Module({
  imports: [ComunidadesModule, LogrosModule],
  controllers: [ComunidadesController, PublicacionesController],
  providers: [ComunidadesService, PublicacionesService, ModeracionService, ArchivosMuestra],
})
export class ComunidadesPortalModule {}
