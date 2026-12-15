import { Module } from '@nestjs/common';
import { ActivacionEmpresaModule } from '../empresa/activacion-empresa.module.js';
import { CharlasController } from './charlas.controller.js';
import { CharlasService } from './charlas.service.js';

/**
 * Modo charla (HU-A14 #78, 03 §4.13 charla y charla_asistente): registro de asistentes por el admin o
 * el supervisor de la sede (RN-ACT-12, decisión #58).
 */
@Module({
  imports: [ActivacionEmpresaModule],
  controllers: [CharlasController],
  providers: [CharlasService],
})
export class CharlasModule {}
