import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../../observabilidad/monitor-programaciones.js';
import { siguienteCorridaDiaria } from '@novit/reglas';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import { type ResumenVencimientos, VencimientosService } from './vencimientos.service.js';

/** Tema de la cola del job diario de certificados (RN-CER-04, RN-CER-05; HU-T08 #70). */
export const TEMA_VENCIMIENTOS = 'certificados-vencimientos';

export interface CargaVencimientos {
  /** Momento programado (ISO 8601, UTC) cuando la tarea se reprograma sola (cola en memoria). */
  programada_para?: string;
}

/**
 * Job diario de certificados a las 00:05 de Lima, igual que la depuración de la auditoría:
 * - En Vercel lo dispara `schedules` de vercel.json una vez al día (unas 30 ejecuciones al mes del
 *   límite de Hobby, #94 B3); la tarea no se reprograma.
 * - En la cola en memoria cada ejecución programa la siguiente con clave de idempotencia.
 * Es idempotente: si corre dos veces el mismo día, la segunda no cambia nada ni avisa otra vez.
 */
@Injectable()
export class VencimientosTarea implements OnModuleInit {
  private readonly logger = new Logger('VencimientosTarea');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly vencimientos: VencimientosService,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
  ) {}

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaVencimientos>(TEMA_VENCIMIENTOS, async (carga) => {
      await this.procesar(carga);
    });
    if (!this.colas.tareasPeriodicasEnPlataforma) await this.programarSiguiente(new Date());
  }

  async procesar(carga: CargaVencimientos): Promise<ResumenVencimientos> {
    if (this.colas.tareasPeriodicasEnPlataforma)
      return vigilar(this.monitor, 'certificados-vencimientos', () => this.vencimientos.procesar());
    const programada = new Date(carga.programada_para ?? Date.now());
    const ahora = new Date();
    try {
      return await vigilar(this.monitor, 'certificados-vencimientos', () =>
        this.vencimientos.procesar(ahora),
      );
    } finally {
      await this.programarSiguiente(programada > ahora ? programada : ahora).catch(
        (error: unknown) => {
          this.logger.error('No se pudo programar el siguiente job de certificados.', error);
        },
      );
    }
  }

  private async programarSiguiente(desde: Date): Promise<void> {
    const cuando = siguienteCorridaDiaria(desde);
    const programada_para = cuando.toISOString();
    await this.colas.encolar(TEMA_VENCIMIENTOS, { programada_para } satisfies CargaVencimientos, {
      claveIdempotencia: `${TEMA_VENCIMIENTOS}:${programada_para}`,
      retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
      periodica: true,
    });
  }
}
