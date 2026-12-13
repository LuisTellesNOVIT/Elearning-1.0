import { Module } from '@nestjs/common';
import {
  BancosController,
  ImportacionesBancoController,
  PreguntasController,
} from './banco.controller.js';
import { BancoService } from './banco.service.js';
import { ImportacionesBancoService } from './importaciones-banco.service.js';

/**
 * Módulo `evaluacion` (03 §4.5): banco de preguntas por curso e importación desde Excel (HU-A04,
 * #68). La evaluación final y los intentos (HU-A05, HU-T06) se agregan aquí.
 */
@Module({
  controllers: [BancosController, PreguntasController, ImportacionesBancoController],
  providers: [BancoService, ImportacionesBancoService],
  exports: [BancoService],
})
export class EvaluacionModule {}
