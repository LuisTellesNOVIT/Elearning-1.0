import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { CreacionRepasosService } from './creacion-repasos.service.js';

/** Tema del repaso (T-160 #601, RN-RPS-03). */
export const TEMA_REPASOS = 'repasos';

const HORA_MS = 3_600_000;

/**
 * Consumidor del tema `repasos`. Sin programación propia: lo encola el job `evaluacion-cierre`, que ya
 * corre cada 15 minutos, una vez por hora.
 */
@Injectable()
export class RepasosTarea implements OnModuleInit {
  private readonly logger = new Logger('RepasosTarea');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly creacion: CreacionRepasosService,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador(TEMA_REPASOS, async () => {
      await this.creacion.correr();
    });
  }

  /** Encola una corrida por hora. Nunca lanza. */
  async alCorrer(ahora: Date = new Date()): Promise<void> {
    const hora = new Date(Math.floor(ahora.getTime() / HORA_MS) * HORA_MS).toISOString();
    try {
      await this.colas.encolar(TEMA_REPASOS, {}, { claveIdempotencia: `${TEMA_REPASOS}:${hora}` });
    } catch (error) {
      this.logger.error('No se pudo encolar la corrida de repasos.', error);
    }
  }
}
