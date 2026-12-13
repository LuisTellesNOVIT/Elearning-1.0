import type { PrismaClient } from './generado/client.js';

/**
 * Aislamiento por empresa con Row Level Security (issue #52, RN-SEG-08, RN-ORG-02).
 *
 * La migración `20261213010000_rls_alcance` crea el rol `novit_app` y las políticas. Toda consulta
 * hecha en nombre de un usuario corre con `ejecutarConAlcance`: una transacción que pasa a
 * `novit_app` y fija el contexto. Sin contexto, la base no devuelve ni acepta ninguna fila.
 */

/** Rol de PostgreSQL con el que la API consulta los datos de negocio (CP-SEG-09). */
export const ROL_APP = 'novit_app';

/**
 * Rol con el que la API inicia sesión en la base (#142, migración `20261214010000_rol_api`): LOGIN,
 * miembro de `novit_app`, sin BYPASSRLS y sin ser dueño de nada. Su contraseña la asigna cada
 * ambiente; nunca está en el repositorio. Las migraciones y las semillas no usan este rol.
 */
export const ROL_API = 'novit_api';

/**
 * Nivel de aislamiento en la base. La sede del supervisor y «lo propio» del trabajador los filtra
 * la API; en la base ambos son «empresa».
 */
export type NivelRls = 'todo' | 'aseguradora' | 'empresa';

export interface ContextoRls {
  nivel: NivelRls;
  /** Obligatorio en el nivel «empresa». */
  empresaId?: string | null;
  /** Obligatorio en el nivel «aseguradora». */
  aseguradoraId?: string | null;
  /** Usuario de la sesión; permite leer su propia cuenta aunque no tenga empresa. */
  usuarioId?: string | null;
}

/** Contexto de los procesos del sistema y de los flujos públicos que ya identificaron la cuenta. */
export const CONTEXTO_SISTEMA: ContextoRls = Object.freeze({ nivel: 'todo' });

const NIVELES: readonly NivelRls[] = ['todo', 'aseguradora', 'empresa'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cliente de una transacción interactiva de Prisma. */
export type TransaccionPrisma = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

function uuidOpcional(valor: string | null | undefined, campo: string): string {
  if (valor === undefined || valor === null) return '';
  if (!UUID.test(valor)) throw new Error(`Contexto de alcance inválido: ${campo} no es un UUID.`);
  return valor;
}

/**
 * Valida el contexto y lo convierte en los valores de `app.*`. Lanza si falta la empresa o la
 * aseguradora que el nivel exige: nunca se ejecuta una consulta con un contexto incompleto.
 */
export function valoresDelContexto(contexto: ContextoRls): {
  nivel: NivelRls;
  empresaId: string;
  aseguradoraId: string;
  usuarioId: string;
} {
  const { nivel } = contexto;
  // El tipo ya lo limita, pero el contexto puede venir de datos sin tipar: se comprueba igual.
  if (!(NIVELES as readonly string[]).includes(nivel)) {
    throw new Error('Contexto de alcance inválido: nivel desconocido.');
  }
  const valores = {
    nivel,
    empresaId: uuidOpcional(contexto.empresaId, 'empresaId'),
    aseguradoraId: uuidOpcional(contexto.aseguradoraId, 'aseguradoraId'),
    usuarioId: uuidOpcional(contexto.usuarioId, 'usuarioId'),
  };
  if (nivel === 'empresa' && valores.empresaId === '') {
    throw new Error('Contexto de alcance inválido: el nivel «empresa» exige empresaId.');
  }
  if (nivel === 'aseguradora' && valores.aseguradoraId === '') {
    throw new Error('Contexto de alcance inválido: el nivel «aseguradora» exige aseguradoraId.');
  }
  return valores;
}

/**
 * Pasa la transacción a `novit_app` y fija el contexto, ambos solo hasta el fin de la transacción
 * (SET LOCAL y set_config con is_local = true): la conexión vuelve al pool sin rastro del usuario.
 */
export async function aplicarAlcance(tx: TransaccionPrisma, contexto: ContextoRls): Promise<void> {
  const v = valoresDelContexto(contexto);
  await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
  await tx.$queryRaw`
    SELECT set_config('app.nivel', ${v.nivel}, true),
           set_config('app.empresa_id', ${v.empresaId}, true),
           set_config('app.aseguradora_id', ${v.aseguradoraId}, true),
           set_config('app.usuario_id', ${v.usuarioId}, true)`;
}

/** Ejecuta `trabajo` en una transacción con el alcance del contexto. */
export async function ejecutarConAlcance<T>(
  cliente: PrismaClient,
  contexto: ContextoRls,
  trabajo: (tx: TransaccionPrisma) => Promise<T>,
  opciones?: { timeout?: number; maxWait?: number },
): Promise<T> {
  // Se valida antes de abrir la transacción, para no pedir una conexión en vano.
  valoresDelContexto(contexto);
  return cliente.$transaction(async (tx) => {
    await aplicarAlcance(tx, contexto);
    return trabajo(tx);
  }, opciones);
}
