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
import type { RolConexion } from './rol-conexion.js';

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

  /** ¿Hay base? Sin DATABASE_URL la API arranca, pero no puede consultar. */
  get configurada(): boolean {
    return this.url !== undefined;
  }

  /**
   * Privado (#142): fuera de esta clase nadie consulta sin pasar por `ejecutarConAlcance`. La regla
   * de lint de eslint.config.mjs prohíbe además `.cliente` y el SQL armado con texto en la API.
   */
  private get cliente(): PrismaClient {
    this.instancia ??= crearClientePrisma(this.url);
    return this.instancia;
  }

  /** Transacción con la RLS del alcance de la solicitud (RN-SEG-08). */
  async conAlcance<T>(
    alcance: AlcanceSolicitud,
    trabajo: (tx: TransaccionPrisma) => Promise<T>,
    opciones?: { timeout?: number },
  ): Promise<T> {
    return await ejecutarConAlcance(this.cliente, contextoRls(alcance), trabajo, opciones);
  }

  /** Transacción con un contexto explícito (procesos en cola). */
  async conContexto<T>(
    contexto: ContextoRls,
    trabajo: (tx: TransaccionPrisma) => Promise<T>,
    opciones?: { timeout?: number },
  ): Promise<T> {
    return await ejecutarConAlcance(this.cliente, contexto, trabajo, opciones);
  }

  /** Contexto del sistema (nivel «todo»): solo para lo que la API ya autorizó. */
  async conSistema<T>(trabajo: (tx: TransaccionPrisma) => Promise<T>): Promise<T> {
    return await ejecutarConAlcance(this.cliente, CONTEXTO_SISTEMA, trabajo);
  }

  /**
   * Usuario con el que conecta la API y si es dueño de las tablas o salta la RLS (#149). Solo lee
   * catálogos de PostgreSQL, sin datos de ninguna empresa. Sin DATABASE_URL devuelve `null`.
   */
  async rolDeConexion(): Promise<RolConexion | null> {
    if (this.url === undefined) return null;
    const [fila] = await this.cliente.$queryRaw<RolConexion[]>`
      SELECT current_user::text AS usuario,
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = current_schema() AND c.relkind IN ('r', 'p')
            AND pg_catalog.pg_has_role(current_user, c.relowner, 'MEMBER')
        ) AS dueno,
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_roles r
          WHERE (r.rolsuper OR r.rolbypassrls)
            AND pg_catalog.pg_has_role(current_user, r.oid, 'MEMBER')
        ) AS "saltaRls"`;
    if (fila === undefined) throw new Error('La base no devolvió el usuario conectado.');
    return fila;
  }

  async cerrar(): Promise<void> {
    await this.instancia?.$disconnect();
    this.instancia = undefined;
  }
}
