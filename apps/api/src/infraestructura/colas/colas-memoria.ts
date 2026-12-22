import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { conRequestId } from '../../comun/contexto-solicitud.js';
import {
  type MetadatosTrabajo,
  type ObservadorColas,
  type OpcionesEncolado,
  type Procesador,
  requestIdDeTrabajo,
  type ServicioColas,
  validarTema,
} from './servicio-colas.js';

export interface OpcionesColasMemoria {
  /** Entregas máximas por trabajo antes de descartarlo. */
  intentosMaximos?: number;
  /** Espera base entre reintentos (se duplica en cada intento). */
  esperaBaseMs?: number;
}

interface Trabajo {
  id: string;
  tema: string;
  carga: unknown;
  intento: number;
}

/**
 * Cola en memoria para desarrollo local y pruebas. Procesa en el mismo proceso,
 * reintenta con espera exponencial y respeta la clave de idempotencia.
 * No persiste: si la API se reinicia, los trabajos pendientes se pierden.
 */
export class ColasMemoria implements ServicioColas {
  private readonly logger = new Logger('ColasMemoria');
  private readonly procesadores = new Map<string, Procesador<unknown>>();
  private readonly pendientes = new Map<string, Trabajo[]>();
  private readonly clavesVistas = new Set<string>();
  private readonly enCurso = new Set<Promise<void>>();
  /** Temporizadores pendientes y el momento (ms) en que vencen. */
  private readonly temporizadores = new Map<NodeJS.Timeout, number>();
  /** Temporizadores de tareas periódicas: `esperarVacia` no los espera (#66). */
  private readonly periodicos = new Set<NodeJS.Timeout>();
  private readonly intentosMaximos: number;
  private readonly esperaBaseMs: number;
  private observador: ObservadorColas | undefined;
  /** Trabajos que agotaron sus intentos (para diagnóstico y pruebas). */
  readonly fallidos: { trabajo: Trabajo; error: unknown }[] = [];
  /** En memoria no hay planificador externo: las tareas periódicas se reprograman solas. */
  readonly tareasPeriodicasEnPlataforma = false;

  constructor(opciones: OpcionesColasMemoria = {}) {
    this.intentosMaximos = opciones.intentosMaximos ?? 3;
    this.esperaBaseMs = opciones.esperaBaseMs ?? 1000;
  }

  encolar(
    tema: string,
    carga: unknown,
    opciones: OpcionesEncolado = {},
  ): Promise<{ id: string | null }> {
    validarTema(tema);
    if (opciones.claveIdempotencia !== undefined) {
      const clave = `${tema}:${opciones.claveIdempotencia}`;
      if (this.clavesVistas.has(clave)) {
        return Promise.resolve({ id: null });
      }
      this.clavesVistas.add(clave);
    }
    const trabajo: Trabajo = { id: randomUUID(), tema, carga: structuredClone(carga), intento: 0 };
    this.programar(trabajo, (opciones.retrasoSegundos ?? 0) * 1000, opciones.periodica === true);
    return Promise.resolve({ id: trabajo.id });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    validarTema(tema);
    if (this.procesadores.has(tema)) {
      throw new Error(`Ya hay un procesador registrado para el tema «${tema}».`);
    }
    this.procesadores.set(tema, procesador as Procesador<unknown>);
    const espera = this.pendientes.get(tema) ?? [];
    this.pendientes.delete(tema);
    for (const t of espera) this.programar(t, 0);
  }

  /**
   * Espera a que no queden trabajos en curso ni programados para los próximos 10 segundos (alcanza
   * para los reintentos). No se esperan los trabajos con un retraso mayor (p. ej. la depuración diaria
   * de la auditoría, #141) ni las tareas periódicas que se reprograman solas (el cierre de intentos,
   * #66). Con 5 minutos, las pruebas que corrían entre las 06:55 y las 07:00 de Lima esperaban los
   * avisos retenidos de noche (RN-NOT-02) y fallaban por tiempo (T-109 #515).
   */
  async esperarVacia(horizonteMs = 10_000): Promise<void> {
    const limite = Date.now() + horizonteMs;
    const pendientes = () =>
      [...this.temporizadores].some(([t, vence]) => !this.periodicos.has(t) && vence < limite);
    while (this.enCurso.size > 0 || pendientes()) {
      await Promise.all([...this.enCurso]);
      await new Promise((r) => setImmediate(r));
    }
  }

  observar(observador: ObservadorColas): void {
    this.observador = observador;
  }

  /** Cancela los reintentos programados (al apagar la API). */
  detener(): void {
    for (const t of this.temporizadores.keys()) clearTimeout(t);
    this.temporizadores.clear();
    this.periodicos.clear();
  }

  private programar(trabajo: Trabajo, esperaMs: number, periodica = false): void {
    const temporizador = setTimeout(() => {
      this.temporizadores.delete(temporizador);
      this.periodicos.delete(temporizador);
      const ejecucion = this.ejecutar(trabajo).finally(() => this.enCurso.delete(ejecucion));
      this.enCurso.add(ejecucion);
    }, esperaMs);
    this.temporizadores.set(temporizador, Date.now() + esperaMs);
    if (periodica) this.periodicos.add(temporizador);
  }

  private async ejecutar(trabajo: Trabajo): Promise<void> {
    const procesador = this.procesadores.get(trabajo.tema);
    if (!procesador) {
      // Se entrega cuando alguien registre el procesador del tema.
      const lista = this.pendientes.get(trabajo.tema) ?? [];
      lista.push(trabajo);
      this.pendientes.set(trabajo.tema, lista);
      return;
    }
    trabajo.intento += 1;
    const metadatos: MetadatosTrabajo = {
      id: trabajo.id,
      tema: trabajo.tema,
      intento: trabajo.intento,
    };
    try {
      // Los registros del trabajo llevan su id como request_id (T-61 #380).
      await conRequestId(requestIdDeTrabajo(trabajo.id), () =>
        procesador(trabajo.carga, metadatos),
      );
    } catch (error) {
      if (trabajo.intento >= this.intentosMaximos) {
        this.fallidos.push({ trabajo, error });
        await conRequestId(requestIdDeTrabajo(trabajo.id), async () => {
          this.logger.error(
            `Trabajo ${trabajo.id} del tema «${trabajo.tema}» falló ${trabajo.intento} veces y se descarta.`,
            error instanceof Error ? error.stack : String(error),
          );
          await this.observador
            ?.agotado({ ...metadatos, entregasMaximas: this.intentosMaximos }, error)
            .catch(() => undefined);
        });
        return;
      }
      this.programar(trabajo, this.esperaBaseMs * 2 ** (trabajo.intento - 1));
    }
  }
}
