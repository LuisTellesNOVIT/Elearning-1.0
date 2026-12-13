import type { OnApplicationShutdown } from '@nestjs/common';
import {
  type ContextoRls,
  crearClientePrisma,
  ejecutarConAlcance,
  type PrismaClient,
  type TransaccionPrisma,
} from '@novit/db';

/**
 * Cliente de Prisma de la API (#59). Se crea en la primera consulta: la API arranca sin
 * DATABASE_URL (salud, pruebas sin base) y las rutas con datos fallan con un mensaje claro.
 * Toda consulta de negocio pasa por `conAlcance`, que abre la transacción con la RLS (#52).
 */
export class BaseDatos implements OnApplicationShutdown {
  private instancia: PrismaClient | null = null;

  constructor(private readonly url: string | undefined) {}

  get cliente(): PrismaClient {
    this.instancia ??= crearClientePrisma(this.url);
    return this.instancia;
  }

  /** Ejecuta `trabajo` en una transacción con el contexto de la RLS (`ejecutarConAlcance`). */
  conAlcance<T>(contexto: ContextoRls, trabajo: (tx: TransaccionPrisma) => Promise<T>): Promise<T> {
    return ejecutarConAlcance(this.cliente, contexto, trabajo);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.instancia?.$disconnect();
  }
}
