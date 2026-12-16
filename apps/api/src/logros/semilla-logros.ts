import { CONTEXTO_SISTEMA } from '@novit/db';
import type { BaseDatos } from '../base-datos/base-datos.js';
import { InsigniasService } from './insignias.service.js';
import { LogrosService, type ResumenRetroactivo } from './logros.service.js';
import { PuntosService } from './puntos.service.js';

/**
 * #354 (RN-LOG-07): al terminar de cargar la semilla (fuera de producción), las insignias y los puntos
 * de lo ya hecho, sin avisos, con el mismo proceso retroactivo del job de las 00:30. Deja su marca en
 * registro_auditoria para que el job no lo repita; correrlo otra vez no duplica nada.
 */
export async function logrosDeSemilla(bd: BaseDatos, ahora: Date): Promise<ResumenRetroactivo> {
  const logros = new LogrosService(bd, new PuntosService(), new InsigniasService());
  return bd.conContexto(CONTEXTO_SISTEMA, (tx) => logros.retroactivoEnTransaccion(tx, ahora), {
    timeout: 600_000,
  });
}
