import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import {
  type OpcionesEncolado,
  type Procesador,
  type ServicioColas,
  validarTema,
} from '../infraestructura/colas/servicio-colas.js';
import type { RelojNotificaciones } from '../notificaciones/notificaciones.service.js';

interface Trabajo {
  id: string;
  tema: string;
  carga: unknown;
  /** Momento (ms del reloj controlable) desde el que se puede entregar. */
  vence: number;
}

/** Trabajo pendiente, para que la e2e vea qué sigue en cola y cuándo sale. */
export interface TrabajoPendiente {
  tema: string;
  carga: unknown;
  vence: string;
}

/**
 * Cola de la e2e (T-55 #374) que sigue al reloj controlable y no a la hora real: un trabajo con
 * `retrasoSegundos` se entrega cuando el reloj llega a su hora (RN-NOT-02: de noche los avisos
 * esperan a las 07:00; RN-NOT-03: reintentos al minuto, a los 5 y a los 30). Se puede pausar para
 * dejar mensajes «en cola» (CP-NOT-02, CP-INT-05). Respeta la clave de idempotencia como las demás.
 *
 * No reprograma tareas periódicas (`tareasPeriodicasEnPlataforma`): la API controlada comparte la
 * base de la e2e y no debe correr los jobs diarios por su cuenta.
 */
export class ColasControladas implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = true;
  private readonly logger = new Logger('ColasControladas');
  private readonly procesadores = new Map<string, Procesador<unknown>>();
  private readonly claves = new Set<string>();
  private readonly enCurso = new Set<Promise<void>>();
  private trabajos: Trabajo[] = [];
  private pausada = false;
  /** Trabajos cuyo procesador lanzó un error (para diagnóstico). */
  readonly fallidos: { tema: string; error: string }[] = [];

  constructor(private readonly reloj: RelojNotificaciones) {}

  encolar(
    tema: string,
    carga: unknown,
    opciones: OpcionesEncolado = {},
  ): Promise<{ id: string | null }> {
    validarTema(tema);
    if (opciones.periodica === true) return Promise.resolve({ id: null });
    if (opciones.claveIdempotencia !== undefined) {
      const clave = `${tema}:${opciones.claveIdempotencia}`;
      if (this.claves.has(clave)) return Promise.resolve({ id: null });
      this.claves.add(clave);
    }
    const trabajo: Trabajo = {
      id: randomUUID(),
      tema,
      carga: structuredClone(carga),
      vence: this.reloj.ahora().getTime() + (opciones.retrasoSegundos ?? 0) * 1000,
    };
    this.trabajos.push(trabajo);
    setImmediate(() => {
      this.despachar();
    });
    return Promise.resolve({ id: trabajo.id });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    validarTema(tema);
    if (this.procesadores.has(tema)) {
      throw new Error(`Ya hay un procesador registrado para el tema «${tema}».`);
    }
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }

  pausar(): void {
    this.pausada = true;
  }

  reanudar(): void {
    this.pausada = false;
    this.despachar();
  }

  /** Trabajos que siguen en cola (de un tema, si se indica), con la hora a la que salen. */
  pendientes(tema?: string): TrabajoPendiente[] {
    return this.trabajos
      .filter((t) => tema === undefined || t.tema === tema)
      .map((t) => ({ tema: t.tema, carga: t.carga, vence: new Date(t.vence).toISOString() }));
  }

  /**
   * Entrega lo que ya venció según el reloj y espera a que termine, también lo que eso encole y
   * venza en el acto. Los trabajos que vencen más tarde (o todos, con la cola pausada) quedan.
   */
  async esperarVacia(): Promise<void> {
    for (;;) {
      this.despachar();
      await Promise.all([...this.enCurso]);
      // Lo que se encoló al procesar se despacha en el siguiente ciclo del evento.
      await new Promise((r) => setImmediate(r));
      if (!this.ocupada()) return;
    }
  }

  private ocupada(): boolean {
    return this.enCurso.size > 0 || this.hayVencidos();
  }

  private hayVencidos(): boolean {
    if (this.pausada) return false;
    const ahora = this.reloj.ahora().getTime();
    return this.trabajos.some((t) => t.vence <= ahora && this.procesadores.has(t.tema));
  }

  private despachar(): void {
    if (this.pausada) return;
    const ahora = this.reloj.ahora().getTime();
    const listos = this.trabajos.filter((t) => t.vence <= ahora && this.procesadores.has(t.tema));
    if (listos.length === 0) return;
    this.trabajos = this.trabajos.filter((t) => !listos.includes(t));
    for (const trabajo of listos) {
      const ejecucion = this.ejecutar(trabajo).finally(() => this.enCurso.delete(ejecucion));
      this.enCurso.add(ejecucion);
    }
  }

  private async ejecutar(trabajo: Trabajo): Promise<void> {
    const procesador = this.procesadores.get(trabajo.tema);
    if (procesador === undefined) return;
    try {
      await procesador(trabajo.carga, { id: trabajo.id, tema: trabajo.tema, intento: 1 });
    } catch (error) {
      const texto = error instanceof Error ? error.message : String(error);
      this.fallidos.push({ tema: trabajo.tema, error: texto });
      this.logger.error(`El trabajo ${trabajo.id} del tema «${trabajo.tema}» falló: ${texto}`);
    }
  }
}
