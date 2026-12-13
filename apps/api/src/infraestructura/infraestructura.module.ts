import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Configuracion } from '../configuracion/configuracion.js';
import { ALMACEN_ARCHIVOS } from './archivos/almacen-archivos.js';
import { ArchivosLocalesController } from './archivos/archivos-locales.controller.js';
import { BaseDatos } from './base-datos/base-datos.js';
import { ColasMemoria } from './colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './colas/servicio-colas.js';
import { SERVICIO_CORREO } from './correo/servicio-correo.js';
import { crearAlmacenArchivos, crearServicioColas, crearServicioCorreo } from './fabricas.js';

/**
 * Colas, archivos y correo detrás de interfaces propias (decisión de NOVIT en el issue #2).
 * Los demás módulos inyectan SERVICIO_COLAS, ALMACEN_ARCHIVOS, SERVICIO_CORREO y BaseDatos,
 * nunca una implementación concreta.
 */
@Global()
@Module({})
export class InfraestructuraModule implements OnApplicationShutdown {
  constructor(@Inject(SERVICIO_COLAS) private readonly colas: ServicioColas) {}

  static registrar(config: Configuracion): DynamicModule {
    return {
      module: InfraestructuraModule,
      controllers: config.ARCHIVOS_DRIVER === 'local' ? [ArchivosLocalesController] : [],
      providers: [
        { provide: SERVICIO_COLAS, useFactory: () => crearServicioColas(config) },
        { provide: ALMACEN_ARCHIVOS, useFactory: () => crearAlmacenArchivos(config) },
        { provide: SERVICIO_CORREO, useFactory: () => crearServicioCorreo(config) },
        // PostgreSQL con Prisma (#59). Las consultas de negocio usan BaseDatos.conAlcance (RLS, #52).
        { provide: BaseDatos, useFactory: () => new BaseDatos(config.DATABASE_URL) },
      ],
      exports: [SERVICIO_COLAS, ALMACEN_ARCHIVOS, SERVICIO_CORREO, BaseDatos],
    };
  }

  onApplicationShutdown(): void {
    if (this.colas instanceof ColasMemoria) this.colas.detener();
  }
}
