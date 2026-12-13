import { Inject, Injectable } from '@nestjs/common';
import {
  type ClienteAuditoria,
  type ClienteDepuracion,
  type EntradaAuditoria,
  normalizarIp,
  registrarAuditoria,
} from '@novit/db';
import type { Request } from 'express';

/**
 * Cliente de Prisma con el que se escribe la auditoría. Lo provee el módulo que crea el cliente de
 * la API (punto de integración con #52: RLS y guard de alcance).
 */
export const CLIENTE_AUDITORIA = Symbol('CLIENTE_AUDITORIA');

/** Lo que la auditoría usa del cliente de Prisma: insertar registros y depurar los antiguos. */
export type ClientePrismaAuditoria = ClienteAuditoria & ClienteDepuracion;

/**
 * Registro de acciones sensibles (RN-SEG-12, #53): inicios de sesión, cambios de rol,
 * importaciones, exportaciones, cambios en integraciones y eliminaciones. Solo inserta: no hay
 * consulta ni pantalla de auditoría en esta versión (#102). La depuración a los 2 años la hace
 * DepuracionAuditoriaTarea.
 */
@Injectable()
export class AuditoriaService {
  constructor(@Inject(CLIENTE_AUDITORIA) private readonly cliente: ClientePrismaAuditoria) {}

  /**
   * Inserta el registro. Pasa `tx` para que la acción y su auditoría se confirmen o se deshagan
   * juntas; si la inserción falla, el error se propaga y la acción no debe darse por hecha.
   */
  async registrar(entrada: EntradaAuditoria, tx?: ClienteAuditoria): Promise<void> {
    await registrarAuditoria(tx ?? this.cliente, entrada);
  }
}

/**
 * IP del cliente para la auditoría. Usa `req.ip`, que respeta `trust proxy` (configurado en
 * aplicacion.ts para Vercel); un valor que no es IP queda nulo.
 */
export function ipDeSolicitud(req: Pick<Request, 'ip'>): string | null {
  return normalizarIp(req.ip);
}
