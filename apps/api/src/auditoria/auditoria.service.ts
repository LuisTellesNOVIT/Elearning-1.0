import { Inject, Injectable } from '@nestjs/common';
import {
  type ClienteAuditoria,
  type ContextoRls,
  type EntradaAuditoria,
  ejecutarConAlcance,
  normalizarIp,
  type PrismaClient,
  registrarAuditoria,
} from '@novit/db';
import type { Request } from 'express';

/**
 * Cliente de Prisma de la API (el dueño de la conexión; cada consulta de un usuario pasa a
 * `novit_app` con `ejecutarConAlcance`, #52). Lo provee el módulo global que cree ese cliente:
 * #52 todavía no lo agregó, por eso AuditoriaModule aún no se importa en AppModule.
 */
export const CLIENTE_AUDITORIA = Symbol('CLIENTE_AUDITORIA');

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
  constructor(@Inject(CLIENTE_AUDITORIA) private readonly cliente: PrismaClient) {}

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
    await ejecutarConAlcance(this.cliente, contexto, (tx) => registrarAuditoria(tx, entrada));
  }
}

/**
 * IP del cliente para la auditoría. Usa `req.ip`, que respeta `trust proxy` (configurado en
 * aplicacion.ts para Vercel); un valor que no es IP queda nulo.
 */
export function ipDeSolicitud(req: Pick<Request, 'ip'>): string | null {
  return normalizarIp(req.ip);
}
