import { Inject, Injectable, Logger } from '@nestjs/common';
import { type ContextoRls, CONTEXTO_SISTEMA } from '@novit/db';
import { VIGENCIA_INVITACION_DIAS } from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { idDeClave, Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { emitirInvitacion, enlaceInvitacion, type InvitacionEmitida } from '../../usuarios/alta.js';

/**
 * Correos que salen de la API de Emifast, todos por correo y nunca por WhatsApp (RN-ACT-06,
 * RN-INT-19): la invitación del trabajador o del admin con correo (RN-USR-05), el Kit de arranque
 * (RN-ACT-16) y el aviso de empresa sin admin al admin de la aseguradora y a NOVIT (RN-INT-10,
 * RN-INT-12, RN-USR-09).
 *
 * Se envían después de confirmar la transacción del lote, con una clave de idempotencia por lote y
 * destinatario: si el proceso se corta y el lote se reintenta, cada correo sale una sola vez.
 */
export interface InvitacionPendiente {
  usuarioId: string;
  empresaId: string;
  nombres: string;
  /** La emitida en la transacción del lote; sin ella (reintento) se emite una nueva. */
  invitacion: InvitacionEmitida | null;
}

const fecha = (f: Date): string =>
  f.toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

@Injectable()
export class AvisosEmifast {
  private readonly logger = new Logger(AvisosEmifast.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** ¿Ya existe el envío de esa clave? */
  private async yaEnviado(clave: string): Promise<boolean> {
    const id = idDeClave(clave);
    const fila = await this.bd.conSistema((tx) =>
      tx.envioMensaje.findUnique({ where: { id }, select: { id: true } }),
    );
    return fila !== null;
  }

  /** Invitación de 7 días por correo (RN-USR-05). `clave`: lote y usuario. */
  async invitacion(contexto: ContextoRls, clave: string, p: InvitacionPendiente): Promise<void> {
    if (await this.yaEnviado(clave)) return;
    let inv = p.invitacion;
    if (inv === null) {
      // Reintento del lote: el token de la primera pasada no se guardó en claro (decisión #115).
      inv = await this.bd.conContexto(contexto, async (tx) => {
        const u = await tx.usuario.findFirst({
          where: { id: p.usuarioId, estado: 'invitado', eliminado_en: null },
          select: { id: true, empresa_id: true },
        });
        return u === null ? null : emitirInvitacion(tx, u, null);
      });
      if (inv === null) return;
    }
    await this.notificaciones.enviar({
      plantilla: 'invitacion',
      usuario_id: p.usuarioId,
      empresa_id: p.empresaId,
      origen: 'solicitud',
      clave_idempotencia: clave,
      variables: {
        nombre: p.nombres,
        dias: String(VIGENCIA_INVITACION_DIAS),
        vence_en: fecha(inv.expira_en),
        enlace: enlaceInvitacion(this.config.WEB_ORIGEN, inv.token),
      },
    });
  }

  /** Kit de arranque al admin de la empresa, con el afiche y el QR adjuntos (RN-ACT-16). */
  async kitArranque(d: {
    clave: string;
    empresaId: string;
    razonSocial: string;
    url: string;
    adjuntos: { nombre: string; clave_archivo: string; tipo_contenido: string }[];
  }): Promise<number> {
    const admins = await this.bd.conSistema((tx) =>
      tx.usuario.findMany({
        where: {
          empresa_id: d.empresaId,
          eliminado_en: null,
          estado: { in: ['activo', 'invitado'] },
          email: { not: null },
          roles: { some: { rol: { clave: 'admin_empresa' } } },
        },
        select: { id: true, nombres: true },
        orderBy: { creado_en: 'asc' },
      }),
    );
    for (const a of admins) {
      await this.notificaciones.enviar({
        plantilla: 'kit_arranque',
        usuario_id: a.id,
        empresa_id: d.empresaId,
        origen: 'aviso',
        clave_idempotencia: `${d.clave}:${a.id}`,
        variables: { nombre: a.nombres, empresa: d.razonSocial, enlace: d.url },
        adjuntos: d.adjuntos,
      });
    }
    return admins.length;
  }

  /**
   * La empresa quedó sin admin (al crearla sin uno, o por una baja): correo a los admin de la
   * aseguradora y a NOVIT (superadmin) para que nombren uno (RN-INT-10, RN-INT-12, RN-USR-09).
   */
  async empresaSinAdmin(d: {
    clave: string;
    aseguradoraId: string;
    empresaId: string;
    razonSocial: string;
    ruc: string;
    motivo: string;
  }): Promise<void> {
    const destinatarios = await this.bd.conContexto(CONTEXTO_SISTEMA, (tx) =>
      tx.usuario.findMany({
        where: {
          empresa_id: null,
          eliminado_en: null,
          estado: 'activo',
          email: { not: null },
          OR: [
            {
              aseguradora_id: d.aseguradoraId,
              roles: { some: { rol: { clave: 'admin_aseguradora' } } },
            },
            { roles: { some: { rol: { clave: 'superadmin' } } } },
          ],
        },
        select: { id: true, nombres: true },
        orderBy: { creado_en: 'asc' },
      }),
    );
    const web = this.config.WEB_ORIGEN.replace(/\/$/, '');
    for (const u of destinatarios) {
      try {
        await this.notificaciones.enviar({
          plantilla: 'empresa_sin_admin',
          usuario_id: u.id,
          empresa_id: null,
          origen: 'aviso',
          audiencia: 'administracion',
          clave_idempotencia: `${d.clave}:${u.id}`,
          variables: {
            nombre: u.nombres,
            empresa: d.razonSocial,
            ruc: d.ruc,
            motivo: d.motivo,
            // La consola de clientes (HU-S01) y la de la aseguradora (HU-S05) llegan después: por ahora,
            // el ingreso a la plataforma.
            enlace: `${web}/ingresar`,
          },
        });
      } catch (error) {
        // Un aviso que no se pudo encolar no deshace la baja ni el alta (RN-INT-12: se aplica igual).
        this.logger.error(
          `No se pudo avisar que la empresa ${d.empresaId} quedó sin admin.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}
