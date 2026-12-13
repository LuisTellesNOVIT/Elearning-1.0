import { Inject, Injectable } from '@nestjs/common';
import { CONTEXTO_SISTEMA, ejecutarConAlcance } from '@novit/db';
import { BaseDatos } from '../base-datos/base-datos.js';
import { registrarAuditoriaSso } from './auditoria-sso.js';
import { dominioDelCorreo, type ProveedorSso } from './dominio.js';
import type { CuentaSso } from './iniciador-sesion-sso.js';

/**
 * RN-SEG-10: el SSO solo vale si el dominio del correo está en una conexión activa de ese
 * proveedor y el usuario ya existe en esa empresa. Nunca crea usuarios. Corre en el contexto del
 * sistema porque aún no hay sesión, como los demás flujos públicos que identifican la cuenta.
 */
@Injectable()
export class IngresoSsoService {
  constructor(@Inject(BaseDatos) private readonly baseDatos: BaseDatos) {}

  async cuentasParaSso(proveedor: ProveedorSso, email: string): Promise<CuentaSso[]> {
    const dominio = dominioDelCorreo(email);
    if (dominio === null) return [];
    const correo = email.trim().toLowerCase();
    return ejecutarConAlcance(this.baseDatos.cliente, CONTEXTO_SISTEMA, async (tx) => {
      const conexiones = await tx.conexionSso.findMany({
        where: {
          proveedor,
          activa: true,
          dominio_permitido: dominio,
          empresa: { eliminado_en: null },
        },
        select: { empresa_id: true },
      });
      if (conexiones.length === 0) return [];
      const usuarios = await tx.usuario.findMany({
        where: {
          empresa_id: { in: [...new Set(conexiones.map((c) => c.empresa_id))] },
          email: correo,
          eliminado_en: null,
        },
        select: { id: true, empresa_id: true, estado: true, empresa: { select: { estado: true } } },
        orderBy: { creado_en: 'asc' },
      });
      return usuarios.flatMap((u) =>
        u.empresa_id === null || u.empresa === null
          ? []
          : [
              {
                usuario_id: u.id,
                empresa_id: u.empresa_id,
                estado: u.estado,
                empresa_estado: u.empresa.estado,
              },
            ],
      );
    });
  }

  /** RN-SEG-12: el intento rechazado queda auditado, sin el correo (solo el dominio). */
  async auditarRechazo(proveedor: ProveedorSso, email: string, ip: string | undefined) {
    await ejecutarConAlcance(this.baseDatos.cliente, CONTEXTO_SISTEMA, (tx) =>
      registrarAuditoriaSso(tx, {
        accion: 'sso.ingreso_rechazado',
        entidad: 'conexion_sso',
        despues: { proveedor, dominio: dominioDelCorreo(email) },
        ip,
      }),
    );
  }
}
