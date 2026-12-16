import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  aporteSumaPuntos,
  limitesDiaLima,
  type MotivoPuntos,
  PUNTOS_POR_MOTIVO,
} from '@novit/reglas';

/** Lo que se otorga: el motivo, su referencia (lección, matrícula, publicación o comentario) o la semana. */
export type OtorgamientoPuntos =
  | { motivo: Exclude<MotivoPuntos, 'racha'>; referenciaId: string }
  | { motivo: 'racha'; semana: string };

export interface ResultadoPuntos {
  otorgados: boolean;
  puntos: number;
}

/**
 * Libro de puntos (HU-T10 #88, T-33 #262; RN-LOG-01 a RN-LOG-04 y RN-LOG-07, P-133 #254). Lo llaman
 * HU-T09 (comunidad), HU-T10 (lección, curso, racha) y el proceso retroactivo, dentro de su propia
 * transacción:
 * - Idempotente: los únicos parciales de registro_puntos (usuario, motivo, referencia) y (usuario,
 *   semana) de la racha hacen que un segundo otorgamiento no sume (ON CONFLICT DO NOTHING).
 * - RN-LOG-03: los aportes de comunidad suman solo los 5 primeros de cada día de Lima. Un candado por
 *   usuario y día pone en fila a los aportes simultáneos para que el sexto no se cuele.
 * - RN-LOG-08: la RLS deja escribir solo los puntos propios; los que causa otra persona (la mejor
 *   respuesta que marca el autor) o un job se otorgan con el contexto del sistema.
 */
@Injectable()
export class PuntosService {
  async otorgarPuntos(
    tx: TransaccionPrisma,
    usuarioId: string,
    otorgamiento: OtorgamientoPuntos,
    ahora: Date = new Date(),
  ): Promise<ResultadoPuntos> {
    const puntos = PUNTOS_POR_MOTIVO[otorgamiento.motivo];
    if (otorgamiento.motivo === 'comunidad') {
      const { desde, hasta } = limitesDiaLima(ahora);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`puntos-comunidad:${usuarioId}:${desde.toISOString()}`}))`;
      const hoy = await tx.registroPuntos.count({
        where: { usuario_id: usuarioId, motivo: 'comunidad', creado_en: { gte: desde, lt: hasta } },
      });
      if (!aporteSumaPuntos(hoy)) return { otorgados: false, puntos: 0 };
    }
    const r = await tx.registroPuntos.createMany({
      data: [
        {
          usuario_id: usuarioId,
          puntos,
          motivo: otorgamiento.motivo,
          referencia_id: otorgamiento.motivo === 'racha' ? null : otorgamiento.referenciaId,
          semana:
            otorgamiento.motivo === 'racha' ? new Date(`${otorgamiento.semana}T00:00:00Z`) : null,
          creado_en: ahora,
        },
      ],
      skipDuplicates: true,
    });
    return r.count === 1 ? { otorgados: true, puntos } : { otorgados: false, puntos: 0 };
  }

  /** RN-LOG-05: puntos acumulados de la persona (la RLS limita a los propios o al sistema). */
  async total(tx: TransaccionPrisma, usuarioId: string): Promise<number> {
    const r = await tx.registroPuntos.aggregate({
      where: { usuario_id: usuarioId },
      _sum: { puntos: true },
    });
    return r._sum.puntos ?? 0;
  }
}
