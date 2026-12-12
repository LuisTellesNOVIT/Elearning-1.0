import { type DynamicModule, Module } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from './configuracion/configuracion.js';
import { InfraestructuraModule } from './infraestructura/infraestructura.module.js';
import { SaludController } from './salud/salud.controller.js';

@Module({})
export class AppModule {
  static registrar(config: Configuracion): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [InfraestructuraModule.registrar(config)],
      controllers: [SaludController],
      providers: [{ provide: CONFIGURACION, useValue: config }],
      exports: [CONFIGURACION],
    };
  }
}
