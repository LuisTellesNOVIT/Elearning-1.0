import { Module } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import {
  crearFirmaContenidoScorm,
  FIRMA_CONTENIDO_SCORM,
} from '../cursos/gestion/contenido-scorm.js';
import { EncuestasModule } from '../encuestas/encuestas.module.js';
import { ArchivosMuestra } from '../infraestructura/archivos/muestras.js';
import { LogrosModule } from '../logros/logros.module.js';
import { NotasService } from './notas.service.js';
import { LeccionesController, ProgresoController } from './progreso.controller.js';
import { ProgresoService } from './progreso.service.js';
import { ReproductorService } from './reproductor.service.js';

/**
 * Reproductor de lecciones y avance (03 §4.4 progreso_leccion, scorm_ejecucion y nota_personal;
 * HU-T05 #65). La firma del contenido SCORM es la misma de HU-A03 (mismo secreto), así la URL que
 * entrega el reproductor la verifica `GET /scorm-contenido` de cursos/gestion.
 */
@Module({
  // HU-A11 (#82): la encuesta «al terminar el curso».
  imports: [EncuestasModule, LogrosModule],
  controllers: [LeccionesController, ProgresoController],
  providers: [
    ReproductorService,
    ArchivosMuestra,
    ProgresoService,
    NotasService,
    {
      provide: FIRMA_CONTENIDO_SCORM,
      useFactory: (config: Configuracion) => crearFirmaContenidoScorm(config),
      inject: [CONFIGURACION],
    },
  ],
})
export class ProgresoModule {}
