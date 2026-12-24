import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../../observabilidad/monitor-programaciones.js';
import {
  enlaceConCanal,
  enlaceDelCorreo,
  LIMITES_PANEL,
  lunesDeLima,
  mensajeSeguimiento,
  siguienteCorridaActivacion,
  siguienteSeguimiento,
  venceSolicitud,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { recalcularSello } from './panel-activacion.js';

/** Temas de cola (nombres lógicos de CONSUMIDORES_VERCEL y PROGRAMACIONES_VERCEL). */
export const TEMA_ACTIVACION_DIARIA = 'activacion-diaria';
export const TEMA_ACTIVACION_SEGUIMIENTO = 'activacion-seguimiento';

export interface CargaTareaActivacion {
  programada_para?: string;
}

export interface ResumenActivacionDiaria {
  empresas: number;
  sellos_otorgados: number;
  sellos_perdidos: number;
  solicitudes_vencidas: number;
  recordatorios: number;
}

export interface ResumenSeguimiento {
  empresas: number;
  correos: number;
}

export interface OpcionesTarea {
  empresa_ids?: string[];
}

const fechaLima = (f: Date): string =>
  f.toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/**
 * Jobs de la activación del lado de la empresa (HU-A14 #78):
 * - 02:00 de Lima (RN-ACT-13, RN-ACT-14, RN-ACT-09): recalcula el % y el sello de cada empresa con
 *   póliza vigente sumando un día bajo el 80 % (lo pierde al séptimo, CP-ACT-32), vence las
 *   solicitudes de 7 días (CP-ACT-31) y envía el recordatorio de las 48 h al admin.
 * - Lunes 08:00 de Lima (RN-ACT-15): el avance por correo a cada admin de la empresa con el mensaje
 *   listo para reenviar a los pendientes. La parte «sin arranque» de RN-ACT-15 es de HU-S05 (#79).
 *
 * Ambos son idempotentes: el sello no suma dos días el mismo día de Lima y cada correo lleva clave de
 * idempotencia. Todo sale por correo, nunca por WhatsApp (RN-ACT-06, CP-ACT-16).
 */
@Injectable()
export class ActivacionTareas implements OnModuleInit {
  private readonly logger = new Logger('ActivacionTareas');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
  ) {}

  private get panelUrl(): string {
    return enlaceDelCorreo('activacion_seguimiento', this.config.WEB_ORIGEN);
  }

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaTareaActivacion>(TEMA_ACTIVACION_DIARIA, async (carga) => {
      await this.correr(
        TEMA_ACTIVACION_DIARIA,
        carga,
        (a) => this.diaria(a),
        siguienteCorridaActivacion,
      );
    });
    this.colas.registrarProcesador<CargaTareaActivacion>(
      TEMA_ACTIVACION_SEGUIMIENTO,
      async (carga) => {
        await this.correr(
          TEMA_ACTIVACION_SEGUIMIENTO,
          carga,
          (a) => this.seguimiento(a),
          siguienteSeguimiento,
        );
      },
    );
    if (!this.colas.tareasPeriodicasEnPlataforma) {
      await this.programar(TEMA_ACTIVACION_DIARIA, siguienteCorridaActivacion(new Date()));
      await this.programar(TEMA_ACTIVACION_SEGUIMIENTO, siguienteSeguimiento(new Date()));
    }
  }

  private async correr(
    tema: string,
    carga: CargaTareaActivacion,
    tarea: (ahora: Date) => Promise<unknown>,
    siguiente: (desde: Date) => Date,
  ): Promise<void> {
    if (this.colas.tareasPeriodicasEnPlataforma) {
      await vigilar(this.monitor, tema, () => tarea(new Date()));
      return;
    }
    const programada = new Date(carga.programada_para ?? Date.now());
    const ahora = new Date();
    try {
      await vigilar(this.monitor, tema, () => tarea(ahora));
    } finally {
      await this.programar(tema, siguiente(programada > ahora ? programada : ahora)).catch(
        (e: unknown) => {
          this.logger.error(`No se pudo programar la siguiente corrida de ${tema}.`, e);
        },
      );
    }
  }

  private async programar(tema: string, cuando: Date): Promise<void> {
    const programada_para = cuando.toISOString();
    await this.colas.encolar(tema, { programada_para } satisfies CargaTareaActivacion, {
      claveIdempotencia: `${tema}:${programada_para}`,
      retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
      periodica: true,
    });
  }

  /** Empresas con enlace de activación (las que llegaron con póliza SCTR). */
  private async empresas(o: OpcionesTarea): Promise<{ id: string; nombre: string; url: string }[]> {
    const filas = await this.bd.conSistema((tx) =>
      tx.enlaceActivacion.findMany({
        where: {
          empresa: { eliminado_en: null },
          ...(o.empresa_ids === undefined ? {} : { empresa_id: { in: o.empresa_ids } }),
        },
        select: {
          empresa_id: true,
          url: true,
          empresa: { select: { razon_social: true, nombre_portal: true } },
        },
      }),
    );
    return filas.map((f) => ({
      id: f.empresa_id,
      nombre: f.empresa.nombre_portal?.trim() || f.empresa.razon_social,
      url: f.url,
    }));
  }

  /** Admins activos con correo de la empresa (RN-ACT-09, RN-ACT-15). */
  private async admins(empresaId: string): Promise<{ id: string; nombre: string }[]> {
    const filas = await this.bd.conSistema((tx) =>
      tx.usuario.findMany({
        where: {
          empresa_id: empresaId,
          estado: 'activo',
          eliminado_en: null,
          email: { not: null },
          correo_invalido_en: null,
          roles: { some: { rol: { clave: 'admin_empresa' } } },
        },
        select: { id: true, nombres: true },
        orderBy: { creado_en: 'asc' },
      }),
    );
    return filas.map((a) => ({ id: a.id, nombre: a.nombres.split(/\s+/)[0] ?? '' }));
  }

  /** Corrida de las 02:00 (RN-ACT-13, RN-ACT-14, RN-ACT-09). */
  async diaria(ahora: Date, o: OpcionesTarea = {}): Promise<ResumenActivacionDiaria> {
    const r: ResumenActivacionDiaria = {
      empresas: 0,
      sellos_otorgados: 0,
      sellos_perdidos: 0,
      solicitudes_vencidas: 0,
      recordatorios: 0,
    };
    for (const e of await this.empresas(o)) {
      try {
        const sello = await this.bd.conSistema((tx) =>
          recalcularSello(tx, e.id, ahora, { nuevoDia: true }),
        );
        if (sello !== null) r.empresas += 1;
        if (sello?.transicion === 'otorgado') r.sellos_otorgados += 1;
        if (sello?.transicion === 'perdido') r.sellos_perdidos += 1;
      } catch (error) {
        this.logger.error(`No se pudo recalcular el sello de ${e.id}.`, error);
      }
    }
    const limite = new Date(ahora.getTime() - LIMITES_PANEL.vencimientoSolicitudMs);
    r.solicitudes_vencidas = await this.bd.conSistema(async (tx) => {
      const vencidas = await tx.solicitudAcceso.updateMany({
        where: {
          estado: 'pendiente',
          creado_en: { lte: limite },
          ...(o.empresa_ids === undefined ? {} : { empresa_id: { in: o.empresa_ids } }),
        },
        data: { estado: 'vencida' },
      });
      return vencidas.count;
    });
    const recordar = await this.bd.conSistema((tx) =>
      tx.solicitudAcceso.findMany({
        where: {
          estado: 'pendiente',
          creado_en: {
            lte: new Date(ahora.getTime() - LIMITES_PANEL.recordatorioSolicitudMs),
            gt: limite,
          },
          ...(o.empresa_ids === undefined ? {} : { empresa_id: { in: o.empresa_ids } }),
        },
        select: {
          id: true,
          empresa_id: true,
          nombres: true,
          apellido_paterno: true,
          apellido_materno: true,
          tipo_documento: true,
          nro_documento: true,
          creado_en: true,
        },
      }),
    );
    const enlace = enlaceDelCorreo('solicitud_recordatorio', this.config.WEB_ORIGEN);
    for (const s of recordar) {
      for (const admin of await this.admins(s.empresa_id)) {
        try {
          const nombre = [s.nombres, s.apellido_paterno, s.apellido_materno]
            .filter(Boolean)
            .join(' ');
          await this.notificaciones.enviar({
            plantilla: 'solicitud_recordatorio',
            usuario_id: admin.id,
            empresa_id: s.empresa_id,
            origen: 'aviso',
            audiencia: 'administracion',
            variables: {
              nombre,
              documento: `${s.tipo_documento.toUpperCase()} ${s.nro_documento}`,
              vence_en: fechaLima(venceSolicitud(s.creado_en)),
              enlace,
            },
            campana: {
              tipo: 'activacion',
              titulo: `Solicitud de acceso por revisar: ${nombre}`.slice(0, 120),
              enlace: '/admin/activacion',
            },
            // Una sola vez por solicitud y admin, aunque el job corra varios días (RN-ACT-09).
            clave_idempotencia: `solicitud-recordatorio:${s.id}:${admin.id}`,
          });
          r.recordatorios += 1;
        } catch (error) {
          this.logger.error('No se pudo enviar el recordatorio de la solicitud.', error);
        }
      }
    }
    this.logger.log(`Activación diaria: ${JSON.stringify(r)}`);
    return r;
  }

  /** Seguimiento de los lunes (RN-ACT-15). */
  async seguimiento(ahora: Date, o: OpcionesTarea = {}): Promise<ResumenSeguimiento> {
    const r: ResumenSeguimiento = { empresas: 0, correos: 0 };
    const semana = lunesDeLima(ahora);
    for (const e of await this.empresas(o)) {
      try {
        const sello = await this.bd.conSistema((tx) =>
          recalcularSello(tx, e.id, ahora, { nuevoDia: false }),
        );
        if (sello === null || sello.total === 0) continue;
        r.empresas += 1;
        const pendientes = sello.total - sello.activados;
        const enlace = enlaceConCanal(e.url, 'enlace_empresa');
        for (const admin of await this.admins(e.id)) {
          await this.notificaciones.enviar({
            plantilla: 'activacion_seguimiento',
            usuario_id: admin.id,
            empresa_id: e.id,
            origen: 'aviso',
            audiencia: 'administracion',
            variables: {
              nombre: admin.nombre,
              empresa: e.nombre,
              activados: String(sello.activados),
              total: String(sello.total),
              porcentaje: String(sello.porcentaje),
              faltan: String(pendientes),
              enlace: this.panelUrl,
              // RN-ACT-15 (P-150 #303): al 100 % no dice «Faltan 0», solo «¡Todo tu equipo…!».
              mensaje: mensajeSeguimiento(pendientes, enlace),
            },
            clave_idempotencia: `activacion-seguimiento:${e.id}:${semana}:${admin.id}`,
          });
          r.correos += 1;
        }
      } catch (error) {
        this.logger.error(`No se pudo enviar el seguimiento de ${e.id}.`, error);
      }
    }
    this.logger.log(`Seguimiento de activación: ${JSON.stringify(r)}`);
    return r;
  }
}
