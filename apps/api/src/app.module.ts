import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccesoModule } from './acceso/acceso.module.js';
import { AuditoriaModule } from './auditoria/auditoria.module.js';
import { CLIENTE_AUDITORIA } from './auditoria/auditoria.service.js';
import { BaseDatos } from './base-datos/base-datos.js';
import { BaseDatosModule } from './base-datos/base-datos.module.js';
import { CONFIGURACION, type Configuracion } from './configuracion/configuracion.js';
import { InfraestructuraModule } from './infraestructura/infraestructura.module.js';
import { OrganizacionModule } from './organizacion/organizacion.module.js';
import { SaludController } from './salud/salud.controller.js';
import { CifradoModule } from './seguridad/cifrado.module.js';
import { GuardAlcance } from './seguridad/guard-alcance.js';
import { SsoModule } from './sso/sso.module.js';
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
        // RN-SEG-12: registro y depuración diaria a los 2 años (decisión #102, #141).
        AuditoriaModule,
        SsoModule,
        AccesoModule,
        OrganizacionModule,
        UsuariosModule,
      ],
      controllers: [SaludController],
      providers: [
        { provide: CONFIGURACION, useValue: config },
        // Cliente de Prisma de la auditoría: el de la API, creado al primer uso.
        { provide: CLIENTE_AUDITORIA, useExisting: BaseDatos },
        // Toda ruta exige sesión y permiso salvo @Publico() (RN-SEG-08, #52).
        { provide: APP_GUARD, useClass: GuardAlcance },
      ],
      exports: [CONFIGURACION, CLIENTE_AUDITORIA],
    };
  }
}
