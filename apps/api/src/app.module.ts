import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccesoModule } from './acceso/acceso.module.js';
import { CONFIGURACION, type Configuracion } from './configuracion/configuracion.js';
import { InfraestructuraModule } from './infraestructura/infraestructura.module.js';
import { SaludController } from './salud/salud.controller.js';
import { GuardAlcance } from './seguridad/guard-alcance.js';

@Module({})
export class AppModule {
  static registrar(config: Configuracion): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [InfraestructuraModule.registrar(config), AccesoModule],
      controllers: [SaludController],
      providers: [
        { provide: CONFIGURACION, useValue: config },
        // Toda ruta exige sesión y permiso salvo @Publico() (RN-SEG-08, #52).
        { provide: APP_GUARD, useClass: GuardAlcance },
      ],
      exports: [CONFIGURACION],
    };
  }
}
