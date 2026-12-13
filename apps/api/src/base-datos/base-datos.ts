import {
  CONTEXTO_SISTEMA,
  type ContextoRls,
  crearClientePrisma,
  ejecutarConAlcance,
  type PrismaClient,
  type TransaccionPrisma,
} from '@novit/db';
import type { Configuracion } from '../configuracion/configuracion.js';
import { contextoRls } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';

/**
 * Cliente de Prisma de la API (#61). Se crea en la primera consulta: sin DATABASE_URL la API
 * arranca igual (salud, OpenAPI, pruebas sin base) y solo fallan las rutas que consultan datos.
 * Toda consulta en nombre de un usuario pasa por `ejecutarConAlcance` con `contextoRls` (#52);
 * `conAlcance` lo hace en un paso (#60).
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

  /** Transacción con la RLS del alcance de la solicitud (RN-SEG-08). */
  conAlcance<T>(
    alcance: AlcanceSolicitud,
    trabajo: (tx: TransaccionPrisma) => Promise<T>,
    opciones?: { timeout?: number },
  ): Promise<T> {
    return ejecutarConAlcance(this.cliente, contextoRls(alcance), trabajo, opciones);
  }

  /** Transacción con un contexto explícito (procesos en cola). */
  conContexto<T>(
    contexto: ContextoRls,
    trabajo: (tx: TransaccionPrisma) => Promise<T>,
    opciones?: { timeout?: number },
  ): Promise<T> {
    return ejecutarConAlcance(this.cliente, contexto, trabajo, opciones);
  }

  /** Contexto del sistema (nivel «todo»): solo para lo que la API ya autorizó. */
  conSistema<T>(trabajo: (tx: TransaccionPrisma) => Promise<T>): Promise<T> {
    return ejecutarConAlcance(this.cliente, CONTEXTO_SISTEMA, trabajo);
  }

  async cerrar(): Promise<void> {
    await this.instancia?.$disconnect();
    this.instancia = undefined;
  }
}
