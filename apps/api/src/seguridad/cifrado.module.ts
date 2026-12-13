import { type DynamicModule, Global, Module } from '@nestjs/common';
import type { Configuracion } from '../configuracion/configuracion.js';
import { CIFRADO_SECRETOS, crearCifradoSecretos } from './cifrado-secretos.js';

/** Provee CIFRADO_SECRETOS (`CifradoSecretos | null`) a todos los módulos (#61). */
@Global()
@Module({})
export class CifradoModule {
  static registrar(config: Configuracion): DynamicModule {
    return {
      module: CifradoModule,
      providers: [{ provide: CIFRADO_SECRETOS, useFactory: () => crearCifradoSecretos(config) }],
      exports: [CIFRADO_SECRETOS],
    };
  }
}
