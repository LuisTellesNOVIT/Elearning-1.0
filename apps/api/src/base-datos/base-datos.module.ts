import { type DynamicModule, Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Configuracion } from '../configuracion/configuracion.js';
import { BaseDatos } from './base-datos.js';

/** Provee `BaseDatos` (cliente de Prisma de la API) a todos los módulos. */
@Global()
@Module({})
export class BaseDatosModule implements OnApplicationShutdown {
  constructor(private readonly baseDatos: BaseDatos) {}

  static registrar(config: Configuracion): DynamicModule {
    return {
      module: BaseDatosModule,
      providers: [{ provide: BaseDatos, useValue: BaseDatos.desdeConfiguracion(config) }],
      exports: [BaseDatos],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.baseDatos.cerrar();
  }
}
