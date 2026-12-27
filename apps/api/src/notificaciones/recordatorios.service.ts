import { Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria } from '@novit/db';
import {
  ACCION_RECORDATORIO,
  claveRecordatorio,
  enlaceDelCorreo,
  ESTADOS_MATRICULA_PENDIENTE,
  fechaDeLima,
  MENSAJES_RECORDATORIO,
  motivoSinRecordatorio,
  PLANTILLA_RECORDATORIO,
  validarDestinatariosRecordatorio,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { errorValidacion } from '../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { filtroDeAlcance, noEncontrado, sinPermiso } from '../seguridad/alcance.js';
import { privacidadDe, sinOcultos } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  Notificaciones,
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from './notificaciones.service.js';
import { esHorarioNocturno } from './reglas-envio.js';

/** Lima es UTC−5 todo el año: su medianoche es las 05:00 UTC. */
const DESFASE_LIMA_MS = 5 * 3_600_000;

export interface OmitidoRecordatorio {
  usuario_id: string;
  nombre: string;
  motivo: string;
}

export interface ResultadoRecordatorios {
  enviados: number;
  omitidos: OmitidoRecordatorio[];
  /** De 21:00 a 07:00 de Lima los recordatorios esperan a las 07:00 (RN-NOT-02). */
  en_espera: boolean;
}

const nombreCompleto = (u: {
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
}): string => [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');

/**
 * POST /recordatorios (RN-NOT-07; T-79 #434; P-178 #433 punto 1; P-180 #443): el admin de empresa
 * (su empresa) y el superadmin envían a los trabajadores elegidos el recordatorio fijo del catálogo.
 *
 * - Un usuario fuera del alcance (otra empresa, inexistente o sin empresa) responde 404 y no se
 *   envía nada: la RLS y el filtro de alcance lo dejan fuera (RN-SEG-08).
 * - Solo a usuarios activos con matrícula pendiente; nunca a quien no activó su cuenta (la
 *   activación va solo por correo, RN-ACT-06, CP-ACT-16).
 * - Uno al día de Lima por trabajador: las filas de usuario se bloquean, se cuenta la auditoría del
 *   día y cada envío queda auditado (usuario.recordatorio) en la misma transacción.
 * - El canal lo decide RN-NOT-01 en `Notificaciones.enviar`, con la clave de idempotencia del día.
 */
@Injectable()
export class RecordatoriosService {
  private readonly logger = new Logger('Recordatorios');

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
  ) {}

  async enviar(
    alcance: AlcanceSolicitud,
    usuarioIds: readonly string[],
    ip: string | null,
  ): Promise<ResultadoRecordatorios> {
    // Solo el admin de empresa y el superadmin (automatizacion.gestionar); el guard ya filtra.
    if (alcance.alcance !== 'empresa' && alcance.alcance !== 'todo') throw sinPermiso();
    const validos = validarDestinatariosRecordatorio(usuarioIds);
    if (!validos.ok) {
      throw errorValidacion([{ campo: 'usuario_ids', codigo: 'rango', mensaje: validos.mensaje }]);
    }
    const ids = validos.ids;
    const ahora = this.reloj.ahora();
    const diaLima = fechaDeLima(ahora);
    const inicioDia = new Date(diaLima.getTime() + DESFASE_LIMA_MS);
    const dia = diaLima.toISOString().slice(0, 10);

    const { enviar, omitidos } = await this.bd.conAlcance(alcance, async (tx) => {
      const usuarios = await tx.usuario.findMany({
        where: {
          id: { in: ids },
          empresa_id: { not: null },
          eliminado_en: null,
          ...filtroDeAlcance(alcance, { campoUsuario: 'id' }),
        },
        select: {
          id: true,
          empresa_id: true,
          estado: true,
          nombres: true,
          apellido_paterno: true,
          apellido_materno: true,
          empresa: { select: { razon_social: true } },
        },
      });
      // Todo o nada: un solo usuario fuera del alcance responde 404 (RN-SEG-08, P-180 punto 2).
      if (usuarios.length !== ids.length) throw noEncontrado();

      // Bloquea las filas en orden: dos pedidos a la vez no pasan juntos el límite del día.
      const ordenados = [...ids].sort();
      await tx.$queryRaw`SELECT id FROM usuario WHERE id = ANY(${ordenados}::uuid[]) ORDER BY id FOR UPDATE`;

      // RN-SEG-15: que se envíe o se omita no revela un curso reservado pendiente.
      const privados = sinOcultos(await privacidadDe(tx, alcance));
      const [pendientes, recordadosHoy] = await Promise.all([
        tx.matricula.groupBy({
          by: ['usuario_id'],
          where: {
            usuario_id: { in: ids },
            estado: { in: [...ESTADOS_MATRICULA_PENDIENTE] },
            ...privados,
          },
          _count: { _all: true },
        }),
        tx.registroAuditoria.findMany({
          where: {
            accion: ACCION_RECORDATORIO,
            entidad_id: { in: ids },
            creado_en: { gte: inicioDia },
          },
          select: { entidad_id: true },
        }),
      ]);
      const conPendientes = new Map(pendientes.map((p) => [p.usuario_id, p._count._all]));
      const hoy = new Set(recordadosHoy.map((r) => r.entidad_id));
      const porId = new Map(usuarios.map((u) => [u.id, u]));

      const enviar: { id: string; empresa_id: string; nombres: string; empresa: string }[] = [];
      const omitidos: OmitidoRecordatorio[] = [];
      for (const id of ids) {
        const u = porId.get(id);
        if (u === undefined || u.empresa_id === null) continue;
        const motivo = motivoSinRecordatorio({
          estado: u.estado,
          pendientes: conPendientes.get(id) ?? 0,
          recordadoHoy: hoy.has(id),
        });
        if (motivo !== null) {
          omitidos.push({
            usuario_id: id,
            nombre: nombreCompleto(u),
            motivo: MENSAJES_RECORDATORIO[motivo],
          });
          continue;
        }
        await registrarAuditoria(tx, {
          usuario_id: alcance.usuario_id,
          empresa_id: u.empresa_id,
          accion: ACCION_RECORDATORIO,
          entidad: 'usuario',
          entidad_id: id,
          despues: { plantilla: PLANTILLA_RECORDATORIO, dia },
          ip,
        });
        enviar.push({
          id,
          empresa_id: u.empresa_id,
          nombres: u.nombres,
          empresa: u.empresa?.razon_social ?? '',
        });
      }
      return { enviar, omitidos };
    });

    // Después de confirmar: si la transacción fallara, no sale ningún mensaje (#149). Un fallo de
    // la cola en un envío no detiene a los demás; se registra y se informa al final.
    let primerError: Error | null = null;
    for (const u of enviar) {
      try {
        await this.notificaciones.enviar({
          plantilla: PLANTILLA_RECORDATORIO,
          usuario_id: u.id,
          empresa_id: u.empresa_id,
          variables: {
            nombre: u.nombres,
            empresa: u.empresa,
            enlace: enlaceDelCorreo('recordatorio_manual', this.config.WEB_ORIGEN),
          },
          origen: 'aviso',
          audiencia: 'trabajador',
          campana: {
            tipo: 'recordatorio',
            titulo: MENSAJES_RECORDATORIO.campana,
            enlace: '/mis-cursos',
          },
          clave_idempotencia: claveRecordatorio(u.id, dia),
        });
      } catch (error) {
        this.logger.error(`No se pudo encolar el recordatorio de ${u.id}.`, error);
        primerError ??= error instanceof Error ? error : new Error(String(error));
      }
    }
    if (primerError !== null) throw primerError;

    return { enviados: enviar.length, omitidos, en_espera: esHorarioNocturno(ahora) };
  }
}
