/**
 * Colas de tareas en segundo plano. La lógica de negocio solo conoce esta interfaz:
 * hoy se implementa en memoria (local) o con Vercel Queues; al migrar a AWS (#98)
 * se agrega otra implementación (BullMQ + Redis) sin tocar a quien encola.
 */
export interface OpcionesEncolado {
  /** Evita encolar dos veces el mismo trabajo. */
  claveIdempotencia?: string;
  /** Retrasa la primera entrega. */
  retrasoSegundos?: number;
  /**
   * Siguiente ejecución de una tarea periódica que se reprograma sola (cola en memoria). Las
   * pruebas no la esperan al vaciar la cola: siempre hay una programada (#66).
   */
  periodica?: boolean;
}

export interface MetadatosTrabajo {
  id: string;
  tema: string;
  /** Número de entrega, desde 1. */
  intento: number;
}

export type Procesador<T> = (carga: T, metadatos: MetadatosTrabajo) => Promise<void>;

export interface ServicioColas {
  encolar(
    tema: string,
    carga: unknown,
    opciones?: OpcionesEncolado,
  ): Promise<{ id: string | null }>;
  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void;
  /**
   * Si es la plataforma la que dispara las tareas periódicas (en Vercel, `schedules` de
   * vercel.json publica en el tema a la hora indicada). Si es `false`, cada tarea periódica se
   * reprograma sola con un trabajo retrasado.
   */
  readonly tareasPeriodicasEnPlataforma: boolean;
}

export const SERVICIO_COLAS = Symbol('SERVICIO_COLAS');

const PATRON_TEMA = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** Temas en minúscula con guiones, por ejemplo «correo-envio». */
export function validarTema(tema: string): void {
  if (!PATRON_TEMA.test(tema)) {
    throw new Error(
      `Tema de cola inválido «${tema}». Usa minúsculas, números y guiones (máximo 63 caracteres).`,
    );
  }
}
