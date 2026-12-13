import { Inject, Injectable } from '@nestjs/common';
import {
  type ClienteAuditoria,
  type ContextoRls,
  type EntradaAuditoria,
  normalizarIp,
  registrarAuditoria,
} from '@novit/db';
import type { Request } from 'express';
import { BaseDatos } from '../base-datos/base-datos.js';

/**
 * Lo que la auditoría usa de `BaseDatos`: transacciones con la RLS de un contexto (#52, #142). El
 * cliente de Prisma se crea al primer uso, así la API arranca aunque no haya DATABASE_URL.
 */
export type BaseAuditoria = Pick<BaseDatos, 'conContexto' | 'conSistema'>;

/**
 * Registro de acciones sensibles (RN-SEG-12, #53): inicios de sesión, cambios de rol,
 * importaciones, exportaciones, cambios en integraciones y eliminaciones. Solo inserta: no hay
 * consulta ni pantalla de auditoría en esta versión (#102). La depuración a los 2 años la hace
 * DepuracionAuditoriaTarea.
 *
 * Siempre se escribe con alcance (RLS de #52): `novit_app` solo inserta registros de la empresa
 * del contexto, o sin empresa.
 */
@Injectable()
export class AuditoriaService {
  constructor(@Inject(BaseDatos) private readonly bd: BaseAuditoria) {}

  /**
   * Inserta el registro en la transacción de la acción, que ya corre dentro de
   * `ejecutarConAlcance`: la acción y su auditoría se confirman o se deshacen juntas. Si la
   * inserción falla, el error se propaga y la acción no se da por hecha.
   */
  async registrar(entrada: EntradaAuditoria, tx: ClienteAuditoria): Promise<void> {
    await registrarAuditoria(tx, entrada);
  }

  /**
   * Inserta el registro en una transacción propia con el alcance del contexto. Para acciones que
   * no escriben otra cosa (p. ej. una exportación o un login): usa el contexto de la sesión, o
   * CONTEXTO_SISTEMA en los flujos públicos que ya identificaron la cuenta.
   */
  async registrarEnAlcance(contexto: ContextoRls, entrada: EntradaAuditoria): Promise<void> {
    await this.bd.conContexto(contexto, (tx) => registrarAuditoria(tx, entrada));
  }
}

/**
 * IP del cliente para la auditoría. Usa `req.ip`, que respeta `trust proxy` (configurado en
 * aplicacion.ts para Vercel); un valor que no es IP queda nulo.
 */
export function ipDeSolicitud(req: Pick<Request, 'ip'>): string | null {
  return normalizarIp(req.ip);
}
