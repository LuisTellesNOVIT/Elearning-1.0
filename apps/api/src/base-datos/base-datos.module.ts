import {
  type DynamicModule,
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Configuracion } from '../configuracion/configuracion.js';
import { BaseDatos } from './base-datos.js';
import { decidirRolConexion, decidirSinRolConexion } from './rol-conexion.js';

const ENTORNO_BASE_DATOS = Symbol('ENTORNO_BASE_DATOS');

/** Provee `BaseDatos` (cliente de Prisma de la API) a todos los módulos. */
@Global()
@Module({})
export class BaseDatosModule implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('BaseDatos');

  constructor(
    private readonly baseDatos: BaseDatos,
    @Inject(ENTORNO_BASE_DATOS) private readonly entorno: Configuracion['APP_ENTORNO'],
  ) {}

  static registrar(config: Configuracion): DynamicModule {
    return {
      module: BaseDatosModule,
      providers: [
        { provide: BaseDatos, useValue: BaseDatos.desdeConfiguracion(config) },
        { provide: ENTORNO_BASE_DATOS, useValue: config.APP_ENTORNO },
      ],
      exports: [BaseDatos],
    };
  }

  /**
   * #149: antes de atender, comprueba con qué usuario conecta. En producción, si es dueño de las
   * tablas o salta la RLS, la API no arranca; en «pruebas» solo avisa (rol-conexion.ts).
   */
  async onApplicationBootstrap(): Promise<void> {
    if (this.entorno === 'local') return;
    let decision;
    try {
      const rol = await this.baseDatos.rolDeConexion();
      if (rol === null) return;
      decision = decidirRolConexion(rol, this.entorno);
    } catch {
      // El error de conexión puede traer el servidor y el usuario: no se muestra (#149).
      decision = decidirSinRolConexion(this.entorno);
    }
    if (decision.tipo === 'ok') return;
    if (decision.tipo === 'aviso') {
      this.logger.warn(decision.mensaje);
      return;
    }
    this.logger.error(decision.mensaje);
    throw new Error(decision.mensaje);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.baseDatos.cerrar();
  }
}
