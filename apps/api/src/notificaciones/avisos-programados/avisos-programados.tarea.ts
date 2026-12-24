import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import { esHorarioNocturno } from '../reglas-envio.js';
import { AvisosProgramadosService } from './avisos-programados.service.js';

/** Tema de los avisos programados (RN-NOT-12, T-135 #562). */
export const TEMA_AVISOS = 'avisos-programados';

const CUARTO_MS = 15 * 60_000;

/**
 * Consumidor del tema `avisos-programados`. No tiene programación propia: lo encola el job
 * `evaluacion-cierre`, que ya corre cada 15 minutos, en `alCorrer`. Así una hora configurada (RN-NOT-09) se
 * atiende a más tardar 15 minutos después, sin ejecuciones programadas nuevas (límite del plan Hobby) ni
 * despertar otra vez la base. Si ese job no corre, lo avisa su propio monitor.
 */
@Injectable()
export class AvisosProgramadosTarea implements OnModuleInit {
  private readonly logger = new Logger('AvisosProgramadosTarea');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly avisos: AvisosProgramadosService,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador(TEMA_AVISOS, async () => {
      await this.avisos.correr();
    });
  }

  /** Encola una corrida por cuarto de hora, de 07:00 a 21:00 de Lima. Nunca lanza. */
  async alCorrer(ahora: Date = new Date()): Promise<void> {
    if (esHorarioNocturno(ahora)) return;
    const cuarto = new Date(Math.floor(ahora.getTime() / CUARTO_MS) * CUARTO_MS).toISOString();
    try {
      await this.colas.encolar(TEMA_AVISOS, {}, { claveIdempotencia: `${TEMA_AVISOS}:${cuarto}` });
    } catch (error) {
      // La corrida siguiente atiende los turnos de esta.
      this.logger.error('No se pudo encolar la corrida de avisos programados.', error);
    }
  }
}
