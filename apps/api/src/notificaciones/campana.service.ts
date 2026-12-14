import { Injectable } from '@nestjs/common';
import { BaseDatos } from '../base-datos/base-datos.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  type CampanaRespuesta,
  NOTIFICACIONES_EN_CAMPANA,
  type NotificacionRespuesta,
} from './campana.dto.js';

const CAMPOS = {
  id: true,
  tipo: true,
  titulo: true,
  enlace: true,
  creado_en: true,
  leida_en: true,
} as const;

function respuesta(n: {
  id: string;
  tipo: string;
  titulo: string;
  enlace: string | null;
  creado_en: Date;
  leida_en: Date | null;
}): NotificacionRespuesta {
  return {
    id: n.id,
    tipo: n.tipo,
    titulo: n.titulo,
    enlace: n.enlace,
    creado_en: n.creado_en.toISOString(),
    leida_en: n.leida_en?.toISOString() ?? null,
  };
}

/**
 * Campana (07 §12): cada persona ve y marca solo las suyas. La RLS lo exige para los cuatro roles de
 * empresa y aseguradora; el superadmin (nivel «todo») lo cumple por el filtro de usuario_id.
 */
@Injectable()
export class CampanaService {
  constructor(private readonly bd: BaseDatos) {}

  async listar(alcance: AlcanceSolicitud): Promise<CampanaRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const propias = { usuario_id: alcance.usuario_id };
      // Una consulta tras otra: la transacción usa una sola conexión (#95 B10).
      const lista = await tx.notificacion.findMany({
        where: propias,
        orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
        take: NOTIFICACIONES_EN_CAMPANA,
        select: CAMPOS,
      });
      const noLeidas = await tx.notificacion.count({ where: { ...propias, leida_en: null } });
      return { data: lista.map(respuesta), no_leidas: noLeidas };
    });
  }

  /** Marca como leída una notificación propia. La de otra persona responde 404 (decisión #9). */
  async marcarLeida(alcance: AlcanceSolicitud, id: string): Promise<NotificacionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const n = await tx.notificacion.findFirst({
        where: { id, usuario_id: alcance.usuario_id },
        select: CAMPOS,
      });
      if (n === null) throw noEncontrado();
      // Marcarla otra vez no cambia la fecha de la primera lectura.
      if (n.leida_en !== null) return respuesta(n);
      const marcada = await tx.notificacion.update({
        where: { id },
        data: { leida_en: new Date() },
        select: CAMPOS,
      });
      return respuesta(marcada);
    });
  }
}
