import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../observabilidad/monitor-programaciones.js';
import { fechaDeLima } from '@novit/reglas';
import {
  type MetadatosTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../infraestructura/colas/servicio-colas.js';
import { ExportacionesReporteService, TEMA_REPORTES } from './exportaciones-reporte.service.js';
import { ProgramadosService } from './programados.service.js';

/**
 * Carga del tema `reportes-avance`. Con `exportacion_id`, el PDF o el Excel pedido por la API; con
 * `ejecucion_id`, una corrida de un envío programado; sin ninguno (la programación diaria de Vercel
 * o la de la cola en memoria), el barrido de las programaciones vencidas.
 */
export interface CargaReportes {
  exportacion_id?: string;
  ejecucion_id?: string;
  /** Momento programado (ISO 8601, UTC) del barrido en la cola en memoria. */
  programada_para?: string;
}

/** Nombre de la programación de vercel.json. */
export const PROGRAMACION_REPORTES = 'reportes-programados';

/** El barrido corre a las 08:00 de Lima (13:00 UTC), la hora de los envíos (RN-REP-02). */
export function siguienteBarrido(desde: Date): Date {
  const hoy = fechaDeLima(desde).getTime() + 13 * 3_600_000;
  return new Date(hoy > desde.getTime() ? hoy : hoy + 86_400_000);
}

/**
 * Tarea de los envíos programados (RN-REP-02, HU-A10 #74) y consumidor del tema `reportes-avance`.
 *
 * Por qué una programación diaria y no cada 15 minutos (#94 B3): los envíos salen solo los lunes o
 * los días 1 a las 08:00 de Lima, así que basta un barrido al día a esa hora que revise
 * `proxima_ejecucion`. Son unas 30 ejecuciones al mes de las 5,000 que da el plan Hobby, frente a
 * unas 3,000 de una cada 15 minutos. Si la plataforma la salta un día, el barrido siguiente corre
 * lo vencido y fija la próxima después de ese momento.
 * - En Vercel la dispara `schedules` de vercel.json («0 8 * * *», America/Lima).
 * - En la cola en memoria cada barrido programa el siguiente con clave de idempotencia.
 */
@Injectable()
export class ReportesProgramadosTarea implements OnModuleInit {
  private readonly logger = new Logger('ReportesProgramados');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly exportaciones: ExportacionesReporteService,
    private readonly programados: ProgramadosService,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
  ) {}

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaReportes>(TEMA_REPORTES, (carga, meta) =>
      this.procesar(carga, meta),
    );
    if (!this.colas.tareasPeriodicasEnPlataforma) await this.programarSiguiente(new Date());
  }

  async procesar(carga: CargaReportes, meta: MetadatosTrabajo): Promise<void> {
    if (carga.exportacion_id !== undefined) {
      await this.exportaciones.procesar(carga.exportacion_id, meta);
      return;
    }
    if (carga.ejecucion_id !== undefined) {
      await this.programados.ejecutar(carga.ejecucion_id, meta);
      return;
    }
    if (this.colas.tareasPeriodicasEnPlataforma) {
      await vigilar(this.monitor, 'reportes-programados', () => this.programados.barrer());
      return;
    }
    const programada = new Date(carga.programada_para ?? Date.now());
    const ahora = new Date();
    try {
      await vigilar(this.monitor, 'reportes-programados', () => this.programados.barrer(ahora));
    } finally {
      await this.programarSiguiente(programada > ahora ? programada : ahora).catch(
        (error: unknown) => {
          this.logger.error('No se pudo programar el siguiente barrido de reportes.', error);
        },
      );
    }
  }

  private async programarSiguiente(desde: Date): Promise<void> {
    const cuando = siguienteBarrido(desde);
    const programada_para = cuando.toISOString();
    await this.colas.encolar(TEMA_REPORTES, { programada_para } satisfies CargaReportes, {
      claveIdempotencia: `${PROGRAMACION_REPORTES}:${programada_para}`,
      retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
      periodica: true,
    });
  }
}
