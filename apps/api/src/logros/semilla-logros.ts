import { CONTEXTO_SISTEMA, type TransaccionPrisma } from '@novit/db';
import { esColaboradorDestacado } from '@novit/reglas';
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

/**
 * T-172 (#625): lo mismo solo para esas empresas, dentro de la transacción de la semilla de la segunda
 * marca, más «Colaborador destacado»: así el job de las 00:30 no reparte de golpe avisos de lo ya hecho.
 * `tx` ya viene con el contexto del sistema, como en el job.
 */
export async function logrosDeEmpresas(
  tx: TransaccionPrisma,
  ahora: Date,
  empresas: readonly string[],
): Promise<ResumenRetroactivo> {
  const insignias = new InsigniasService();
  // Aquí no se usa la conexión del servicio: todo va por `tx`.
  const logros = new LogrosService(
    undefined as unknown as BaseDatos,
    new PuntosService(),
    insignias,
  );
  const r = await logros.retroactivoEnTransaccion(tx, ahora, empresas, false);
  for (const empresa of empresas) {
    const ranking = await tx.$queryRaw<{ posicion: number; usuario_id: string; puntos: number }[]>`
      SELECT posicion, usuario_id, puntos FROM comunidad_ranking(${empresa}::uuid, ${ahora})`;
    for (const x of ranking) {
      if (!esColaboradorDestacado(x.posicion, x.puntos)) continue;
      const nuevas = await insignias.otorgar(tx, x.usuario_id, ['colaborador_destacado'], {
        ahora,
        avisar: false,
      });
      r.insignias += nuevas.length;
    }
  }
  return r;
}
