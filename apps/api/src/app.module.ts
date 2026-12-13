import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccesoModule } from './acceso/acceso.module.js';
import { BaseDatosModule } from './base-datos/base-datos.module.js';
import { CONFIGURACION, type Configuracion } from './configuracion/configuracion.js';
import { InfraestructuraModule } from './infraestructura/infraestructura.module.js';
import { OrganizacionModule } from './organizacion/organizacion.module.js';
import { SaludController } from './salud/salud.controller.js';
import { CifradoModule } from './seguridad/cifrado.module.js';
import { GuardAlcance } from './seguridad/guard-alcance.js';
import { SsoModule } from './sso/sso.module.js';
import { SesionPruebaModule } from './seguridad/sesion-prueba.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';

@Module({})
export class AppModule {
  static registrar(config: Configuracion): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        InfraestructuraModule.registrar(config),
        BaseDatosModule.registrar(config),
        CifradoModule.registrar(config),
        SsoModule,
        AccesoModule,
        OrganizacionModule,
        UsuariosModule,
        // Sesión de pruebas (#60): solo con SESION_PRUEBAS=habilitada, nunca en producción ni en Vercel.
        ...(config.SESION_PRUEBAS === 'habilitada' ? [SesionPruebaModule] : []),
      ],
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
