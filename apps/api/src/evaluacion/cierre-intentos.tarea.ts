import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../observabilidad/monitor-programaciones.js';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { AvisosProgramadosTarea } from '../notificaciones/avisos-programados/avisos-programados.tarea.js';
import { RepasosTarea } from '../repasos/repasos.tarea.js';
import { IntentosService } from './intentos.service.js';

/** Tema de la cola del job que cierra los intentos vencidos (RN-EVA-06, HU-T06 #66). */
export const TEMA_CIERRE_INTENTOS = 'evaluacion-cierre';

/** Cada cuántos minutos corre. La especificación no lo fija; el cierre también ocurre al consultar. */
export const MINUTOS_CIERRE_INTENTOS = 15;

export interface CargaCierreIntentos {
  /** Momento programado (ISO 8601, UTC) cuando la tarea se reprograma sola (cola en memoria). */
  programada_para?: string;
}

/** Siguiente múltiplo de MINUTOS_CIERRE_INTENTOS estrictamente después de `desde`. */
export function siguienteCierre(desde: Date): Date {
  const paso = MINUTOS_CIERRE_INTENTOS * 60_000;
  return new Date((Math.floor(desde.getTime() / paso) + 1) * paso);
}

/**
 * Job de RN-EVA-06 (decisión #22): cierra y califica los intentos en curso vencidos, los de tiempo
 * límite al vencer y los sin límite a las 24 horas de iniciados; quedan `expirado` y consumen
 * intento. Igual que la depuración de la auditoría:
 * - En Vercel lo dispara `schedules` de vercel.json cada 15 minutos; la tarea no se reprograma.
 * - En la cola en memoria cada ejecución programa la siguiente con clave de idempotencia.
 * Las consultas y acciones del intento también cierran el suyo si venció (el servidor mide el
 * tiempo; no se confía en el cliente), así el resultado no depende de cuándo corra el job.
 */
@Injectable()
export class CierreIntentosTarea implements OnModuleInit {
  private readonly logger = new Logger('CierreIntentos');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly intentos: IntentosService,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
    // T-135 (#562): los avisos programados se revisan con la misma programación de 15 minutos.
    @Optional() private readonly avisos?: AvisosProgramadosTarea,
    // T-160 (#601): los repasos del día, una vez por hora, con la misma programación.
    @Optional() private readonly repasos?: RepasosTarea,
  ) {}

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaCierreIntentos>(TEMA_CIERRE_INTENTOS, async (carga) => {
      await this.procesar(carga);
    });
    if (!this.colas.tareasPeriodicasEnPlataforma) await this.programarSiguiente(new Date());
  }

  async procesar(carga: CargaCierreIntentos): Promise<number> {
    await this.avisos?.alCorrer();
    await this.repasos?.alCorrer();
    if (this.colas.tareasPeriodicasEnPlataforma)
      return vigilar(this.monitor, 'evaluacion-cierre', () =>
        this.intentos.cerrarIntentosVencidos(),
      );
    const programada = new Date(carga.programada_para ?? Date.now());
    const ahora = new Date();
    try {
      return await vigilar(this.monitor, 'evaluacion-cierre', () =>
        this.intentos.cerrarIntentosVencidos(ahora),
      );
    } finally {
      await this.programarSiguiente(programada > ahora ? programada : ahora).catch(
        (error: unknown) => {
          this.logger.error('No se pudo programar el siguiente cierre de intentos.', error);
        },
      );
    }
  }

  private async programarSiguiente(desde: Date): Promise<void> {
    const cuando = siguienteCierre(desde);
    const programada_para = cuando.toISOString();
    await this.colas.encolar(
      TEMA_CIERRE_INTENTOS,
      { programada_para } satisfies CargaCierreIntentos,
      {
        claveIdempotencia: `${TEMA_CIERRE_INTENTOS}:${programada_para}`,
        retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
        periodica: true,
      },
    );
  }
}
