import type { Logger } from '@nestjs/common';

/**
 * Encola un trabajo después de que la transacción que lo origina ya confirmó (#149, hallazgo N1 de
 * la revisión de calidad de la etapa 0, #93). Así el trabajo nunca lleva datos que no llegaron a
 * guardarse: si la transacción falla, no se encola nada.
 *
 * Si encolar falla, `compensar` deshace en otra transacción lo que se confirmó, para que no queden
 * datos a medias (lo que ya resolvía #141), y se relanza el error de la cola. Si la compensación
 * también falla, se registra con `descripcion` y se relanza igual el error de la cola.
 */
export async function encolarTrasConfirmar(
  encolar: () => Promise<unknown>,
  compensar: () => Promise<void>,
  logger: Logger,
  descripcion: string,
): Promise<void> {
  try {
    await encolar();
  } catch (error) {
    try {
      await compensar();
    } catch (fallo) {
      logger.error(
        `No se pudo encolar ${descripcion} y tampoco deshacer lo guardado. Revísalo a mano.`,
        fallo instanceof Error ? fallo.stack : String(fallo),
      );
    }
    throw error;
  }
}
