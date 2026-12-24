import { Module } from '@nestjs/common';
import { CertificadosModule } from '../certificacion/certificados/certificados.module.js';
import { EncuestasModule } from '../encuestas/encuestas.module.js';
import { LogrosModule } from '../logros/logros.module.js';
import {
  BancosController,
  ImportacionesBancoController,
  PreguntasController,
} from './banco.controller.js';
import { BancoService } from './banco.service.js';
import { CierreIntentosTarea } from './cierre-intentos.tarea.js';
import { CantidadPreguntasController, EvaluacionController } from './evaluacion.controller.js';
import { EvaluacionService } from './evaluacion.service.js';
import { ImportacionesBancoService } from './importaciones-banco.service.js';
import { IntentosController } from './intentos.controller.js';
import { IntentosService } from './intentos.service.js';

/**
 * Módulo `evaluacion` (03 §4.5): banco de preguntas por curso e importación desde Excel (HU-A04,
 * #68), configuración de la evaluación final (HU-A05, #69) y rendirla: intentos, intento extra,
 * anulación y el job de cierre de intentos vencidos (HU-T06, #66).
 */
@Module({
  // HU-A11 (#82): la encuesta «al aprobar el examen» y «al emitir el certificado».
  imports: [CertificadosModule, EncuestasModule, LogrosModule],
  controllers: [
    BancosController,
    PreguntasController,
    ImportacionesBancoController,
    EvaluacionController,
    CantidadPreguntasController,
    IntentosController,
  ],
  providers: [
    BancoService,
    ImportacionesBancoService,
    EvaluacionService,
    IntentosService,
    CierreIntentosTarea,
  ],
  exports: [BancoService],
})
export class EvaluacionModule {}
