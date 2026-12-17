import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../../observabilidad/monitor-programaciones.js';
import { fechaDeLima } from '@novit/reglas';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import {
  EjecucionAutomatizacionesService,
  type ResumenAutomatizaciones,
} from './ejecucion-automatizaciones.service.js';

/**
 * Tema (nombre lógico) de las automatizaciones (HU-A08 #81): los eventos de matricula_creada y
 * curso_desaprobado y la evaluación diaria de las 07:00 de Lima. Su consumidor de Vercel está en
 * consumidores-vercel.ts.
 */
export const TEMA_AUTOMATIZACIONES = 'automatizaciones';

/** Nombre de la programación diaria (07:00 de Lima, P-112 #211 y decisión #32). */
export const PROGRAMACION_AUTOMATIZACIONES = 'automatizaciones-diarias';

export type EventoInmediato = 'matricula_creada' | 'curso_desaprobado';

/**
 * Carga del tema. Con `evento`, las matrículas que lo produjeron; sin él (la programación de Vercel
 * o la cola en memoria), la evaluación diaria.
 */
export interface CargaAutomatizaciones {
  evento?: EventoInmediato;
  matricula_ids?: string[];
  /** Momento programado (ISO 8601, UTC) de la evaluación en la cola en memoria. */
  programada_para?: string;
}

/** La evaluación corre a las 07:00 de Lima (12:00 UTC): la hora en que pueden salir (RN-NOT-02). */
export function siguienteEvaluacion(desde: Date): Date {
  const hoy = fechaDeLima(desde).getTime() + 12 * 3_600_000;
  return new Date(hoy > desde.getTime() ? hoy : hoy + 86_400_000);
}

/**
 * Tarea y consumidor del tema `automatizaciones`.
 *
 * Por qué una evaluación diaria (P-112 #211, punto 4; #94 B3): curso_por_vencer,
 * certificado_por_vencer e inactividad cuentan días, y todo aviso espera a las 07:00 (RN-NOT-02,
 * decisión #32). Basta una corrida al día, a esa hora: unas 30 ejecuciones al mes. Si la plataforma
 * salta un día, la siguiente envía lo pendiente (la condición se mide con «al menos N días»).
 * - En Vercel la dispara una programación diaria («0 7 * * *», America/Lima).
 * - En la cola en memoria cada evaluación programa la siguiente con clave de idempotencia.
 */
@Injectable()
export class AutomatizacionesTarea implements OnModuleInit {
  private readonly logger = new Logger('AutomatizacionesTarea');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly ejecucion: EjecucionAutomatizacionesService,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
  ) {}

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaAutomatizaciones>(TEMA_AUTOMATIZACIONES, async (carga) => {
      await this.procesar(carga);
    });
    if (!this.colas.tareasPeriodicasEnPlataforma) await this.programarSiguiente(new Date());
  }

  async procesar(carga: CargaAutomatizaciones): Promise<ResumenAutomatizaciones> {
    if (carga.evento !== undefined) {
      return this.ejecucion.alEvento(carga.evento, carga.matricula_ids ?? []);
    }
    if (this.colas.tareasPeriodicasEnPlataforma)
      return vigilar(this.monitor, 'automatizaciones-diarias', () => this.ejecucion.barrer());
    const programada = new Date(carga.programada_para ?? Date.now());
    const ahora = new Date();
    try {
      return await vigilar(this.monitor, 'automatizaciones-diarias', () =>
        this.ejecucion.barrer(ahora),
      );
    } finally {
      await this.programarSiguiente(programada > ahora ? programada : ahora).catch(
        (error: unknown) => {
          this.logger.error(
            'No se pudo programar la siguiente evaluación de automatizaciones.',
            error,
          );
        },
      );
    }
  }

  private async programarSiguiente(desde: Date): Promise<void> {
    const cuando = siguienteEvaluacion(desde);
    const programada_para = cuando.toISOString();
    await this.colas.encolar(
      TEMA_AUTOMATIZACIONES,
      { programada_para } satisfies CargaAutomatizaciones,
      {
        claveIdempotencia: `${PROGRAMACION_AUTOMATIZACIONES}:${programada_para}`,
        retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
        periodica: true,
      },
    );
  }
}

/**
 * Avisa a las automatizaciones de un hecho (P-112, punto 4): lo llaman la matrícula (POST
 * /matriculas y la autoinscripción) y la evaluación (al quedar desaprobado), después de confirmar.
 * Nunca hace fallar a quien llama: si la cola no responde, se registra y la evaluación diaria de las
 * 07:00 lo recupera.
 */
@Injectable()
export class EventosAutomatizacion {
  private readonly logger = new Logger('EventosAutomatizacion');

  constructor(@Inject(SERVICIO_COLAS) private readonly colas: ServicioColas) {}

  async matriculasCreadas(ids: readonly string[]): Promise<void> {
    await this.avisar('matricula_creada', ids);
  }

  async matriculasDesaprobadas(ids: readonly string[]): Promise<void> {
    await this.avisar('curso_desaprobado', ids);
  }

  private async avisar(evento: EventoInmediato, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    const matricula_ids = [...new Set(ids)].sort();
    const huella = createHash('sha256').update(matricula_ids.join(',')).digest('hex').slice(0, 32);
    try {
      await this.colas.encolar(
        TEMA_AUTOMATIZACIONES,
        { evento, matricula_ids } satisfies CargaAutomatizaciones,
        { claveIdempotencia: `${evento}:${huella}` },
      );
    } catch (error) {
      this.logger.warn(
        `No se pudo avisar ${evento} a las automatizaciones; la evaluación de las 07:00 lo recupera. ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
