import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../../observabilidad/monitor-programaciones.js';
import { diaDeLima } from '@novit/reglas';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import {
  ActivacionAseguradoraService,
  type ResumenSinArranque,
} from './activacion-aseguradora.service.js';

/** Tema (nombre lógico) del job de «sin arranque» (RN-ACT-15). Su consumidor está en consumidores-vercel.ts. */
export const TEMA_SIN_ARRANQUE = 'activacion-sin-arranque';

/** Nombre de la programación diaria (02:00 de Lima, el job diario de RN-ACT-13). */
export const PROGRAMACION_SIN_ARRANQUE = 'activacion-sin-arranque';

export interface CargaSinArranque {
  /** Momento programado (ISO 8601, UTC) en la cola en memoria. */
  programada_para?: string;
}

/** 02:00 de Lima = 07:00 UTC, el siguiente desde `desde`. */
export function siguienteRevision(desde: Date): Date {
  const hoy = diaDeLima(desde).getTime() + 7 * 3_600_000;
  return new Date(hoy > desde.getTime() ? hoy : hoy + 86_400_000);
}

/**
 * Job diario de «sin arranque» (HU-S05 #79; RN-ACT-15, decisión #41). Corre a las 02:00 de Lima, con
 * el recálculo diario de RN-ACT-13; los correos esperan a las 07:00 (RN-NOT-02) y la campana queda al
 * instante. Idempotente: cada póliza avisa una sola vez a cada admin de la aseguradora (P-149 #295),
 * así que una segunda entrega o un día saltado no duplican nada.
 * - En Vercel lo dispara la programación «0 2 * * *» (America/Lima).
 * - En la cola en memoria cada corrida programa la siguiente con clave de idempotencia.
 */
@Injectable()
export class SinArranqueTarea implements OnModuleInit {
  private readonly logger = new Logger('SinArranqueTarea');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly servicio: ActivacionAseguradoraService,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
  ) {}

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaSinArranque>(TEMA_SIN_ARRANQUE, async (carga) => {
      await this.procesar(carga);
    });
    if (!this.colas.tareasPeriodicasEnPlataforma) await this.programarSiguiente(new Date());
  }

  async procesar(carga: CargaSinArranque): Promise<ResumenSinArranque> {
    if (this.colas.tareasPeriodicasEnPlataforma)
      return vigilar(this.monitor, 'activacion-sin-arranque', () =>
        this.servicio.revisarSinArranque(),
      );
    const programada = new Date(carga.programada_para ?? Date.now());
    const ahora = new Date();
    try {
      return await vigilar(this.monitor, 'activacion-sin-arranque', () =>
        this.servicio.revisarSinArranque(ahora),
      );
    } finally {
      await this.programarSiguiente(programada > ahora ? programada : ahora).catch(
        (error: unknown) => {
          this.logger.error('No se pudo programar la siguiente revisión de «sin arranque».', error);
        },
      );
    }
  }

  private async programarSiguiente(desde: Date): Promise<void> {
    const cuando = siguienteRevision(desde);
    const programada_para = cuando.toISOString();
    await this.colas.encolar(TEMA_SIN_ARRANQUE, { programada_para } satisfies CargaSinArranque, {
      claveIdempotencia: `${PROGRAMACION_SIN_ARRANQUE}:${programada_para}`,
      retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
      periodica: true,
    });
  }
}
