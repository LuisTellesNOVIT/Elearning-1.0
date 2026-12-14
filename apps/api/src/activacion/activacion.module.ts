import { Module } from '@nestjs/common';
import { ActivacionAseguradoraModule } from './aseguradora/activacion-aseguradora.module.js';
import { CharlasModule } from './charlas/charlas.module.js';
import { ActivacionEmpresaModule } from './empresa/activacion-empresa.module.js';
import { ActivacionPublicoModule } from './publico/activacion-publico.module.js';

/**
 * Módulo «Activación de trabajadores» del modelo de datos (03 §4.13), con un submódulo por pantalla:
 * publico (HU-T14), empresa y charlas (HU-A14) y aseguradora (HU-S05). T-25 (#223).
 */
@Module({
  imports: [
    ActivacionPublicoModule,
    ActivacionEmpresaModule,
    CharlasModule,
    ActivacionAseguradoraModule,
  ],
})
export class ActivacionModule {}
