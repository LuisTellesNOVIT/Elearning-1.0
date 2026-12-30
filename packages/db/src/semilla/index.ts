// Punto de entrada `@novit/db/semilla` (#354): la carga completa de la semilla de Empresa Andina
// (etapas 0 a 4) para el comando de la semilla y para los procesos de la API que la completan
// después, como las insignias retroactivas (RN-LOG-07). Solo fuera de producción.

import type { TransaccionPrisma } from '../alcance.js';
import { cargarSemillaEtapa0, type ResumenSemilla } from './semilla.js';
import { cargarSemillaEtapa1, type ResumenSemillaEtapa1 } from './semilla-etapa-1.js';
import { cargarSemillaEtapa2, type ResumenSemillaEtapa2 } from './semilla-etapa-2.js';
import { cargarSemillaEtapa3, type ResumenSemillaEtapa3 } from './semilla-etapa-3.js';
import { cargarSemillaEtapa4, type ResumenSemillaEtapa4 } from './semilla-etapa-4.js';

export { avisoSuperadminSemilla, verificarEntornoSemilla } from './semilla.js';
export { DNI } from './datos-etapa-4.js';
export { ejecutarDemoGrandia, ejecutarDemoMarcas } from './ejecutar-demo-marcas.js';
export { EMPRESA } from './datos-etapa-0.js';

export interface ResumenSemillaCompleta {
  resumen: ResumenSemilla;
  etapa1: ResumenSemillaEtapa1;
  etapa2: ResumenSemillaEtapa2;
  etapa3: ResumenSemillaEtapa3;
  etapa4: ResumenSemillaEtapa4;
}

const CANDADO_SEMILLA = 54_164_192;

/**
 * Solo para pruebas: las cargas reales de la semilla corren en archivos paralelos sobre la misma base
 * y chocan en las mismas claves (RUC, DNI, códigos). Cada una toma este candado al empezar su
 * transacción: se ejecutan de a una y el candado se libera al deshacerla (#192).
 */
export async function serializarSemilla(tx: TransaccionPrisma): Promise<void> {
  await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(${CANDADO_SEMILLA})`);
}

/** Carga las etapas 0 a 4 en la transacción de quien llama. Idempotente. */
export async function cargarSemilla(
  tx: TransaccionPrisma,
  ahora: Date = new Date(),
): Promise<ResumenSemillaCompleta> {
  return {
    resumen: await cargarSemillaEtapa0(tx),
    etapa1: await cargarSemillaEtapa1(tx),
    etapa2: await cargarSemillaEtapa2(tx),
    etapa3: await cargarSemillaEtapa3(tx),
    etapa4: await cargarSemillaEtapa4(tx, ahora),
  };
}
