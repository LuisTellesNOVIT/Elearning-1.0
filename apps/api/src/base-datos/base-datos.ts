import {
  type ContextoRls,
  crearClientePrisma,
  ejecutarConAlcance,
  type PrismaClient,
  type TransaccionPrisma,
} from '@novit/db';
import type { Configuracion } from '../configuracion/configuracion.js';

/**
 * Cliente de Prisma de la API (#61). Se crea en la primera consulta: sin DATABASE_URL la API
 * arranca igual (salud, OpenAPI, pruebas sin base) y solo fallan las rutas que consultan datos.
 * Toda consulta en nombre de un usuario pasa por `ejecutarConAlcance` con `contextoRls` (#52).
 */
export class BaseDatos {
  private instancia: PrismaClient | undefined;

  constructor(private readonly url: string | undefined) {}

  static desdeConfiguracion(config: Configuracion): BaseDatos {
    return new BaseDatos(config.DATABASE_URL);
  }

  get cliente(): PrismaClient {
    this.instancia ??= crearClientePrisma(this.url);
    return this.instancia;
  }

  /** Ejecuta `trabajo` en una transacción con el contexto de la RLS (`ejecutarConAlcance`, #59). */
  conAlcance<T>(contexto: ContextoRls, trabajo: (tx: TransaccionPrisma) => Promise<T>): Promise<T> {
    return ejecutarConAlcance(this.cliente, contexto, trabajo);
  }

  async cerrar(): Promise<void> {
    await this.instancia?.$disconnect();
    this.instancia = undefined;
  }
}
