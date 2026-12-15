import { Module } from '@nestjs/common';
import { ColaEncuestas } from './cola-encuestas.js';
import { ConfiguracionEncuestaService } from './configuracion.service.js';
import { EncuestasController } from './encuestas.controller.js';
import { EnviosEncuestaService } from './envios.service.js';
import { InformeEncuestaService } from './informe.service.js';
import { ResultadosEncuestaService } from './resultados.service.js';

/**
 * Encuestas de satisfacción (03 §4.7): configuración, categorías, resultados e informe PDF de la
 * empresa (HU-A11 #82) y los envíos que crean los disparadores (RN-ENC-04, RN-ENC-05, RN-ENC-07,
 * RN-ENC-12), con el promedio por categoría y el NPS de @novit/reglas (RN-ENC-09, RN-ENC-10).
 * HU-T07 (#84) reutiliza EnviosEncuestaService (y `cambiarEstadoEnvio`) para responder por enlace o
 * dentro de la plataforma. Progreso y evaluación llaman a `disparar` al confirmar su transacción.
 */
@Module({
  controllers: [EncuestasController],
  providers: [
    ConfiguracionEncuestaService,
    ResultadosEncuestaService,
    EnviosEncuestaService,
    InformeEncuestaService,
    ColaEncuestas,
  ],
  exports: [EnviosEncuestaService, ConfiguracionEncuestaService, ResultadosEncuestaService],
})
export class EncuestasModule {}
