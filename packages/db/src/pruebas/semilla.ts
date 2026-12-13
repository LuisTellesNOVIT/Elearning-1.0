// Solo para pruebas: las cargas reales de la semilla (etapas 0, 1 y 2) corren en archivos paralelos
// sobre la misma base y chocan en las mismas claves (RUC, DNI, códigos). Cada una toma este candado
// al empezar su transacción: se ejecutan de a una y el candado se libera al deshacerla (#192).

import type { TransaccionPrisma } from '../alcance.js';

const CANDADO_SEMILLA = 54_164_192;

export async function serializarSemilla(tx: TransaccionPrisma): Promise<void> {
  await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(${CANDADO_SEMILLA})`);
}
