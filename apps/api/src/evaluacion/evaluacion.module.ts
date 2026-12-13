import { Module } from '@nestjs/common';
import {
  BancosController,
  ImportacionesBancoController,
  PreguntasController,
} from './banco.controller.js';
import { BancoService } from './banco.service.js';
import { EvaluacionController } from './evaluacion.controller.js';
import { EvaluacionService } from './evaluacion.service.js';
import { ImportacionesBancoService } from './importaciones-banco.service.js';

/**
 * Módulo `evaluacion` (03 §4.5): banco de preguntas por curso e importación desde Excel (HU-A04,
 * #68), configuración de la evaluación final (HU-A05, #69). Los intentos (HU-T06) se agregan aquí.
 */
@Module({
  controllers: [
    BancosController,
    PreguntasController,
    ImportacionesBancoController,
    EvaluacionController,
  ],
  providers: [BancoService, ImportacionesBancoService, EvaluacionService],
  exports: [BancoService],
})
export class EvaluacionModule {}
