import { Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria } from '@novit/db';
import { BaseDatos } from '../base-datos/base-datos.js';
import {
  PROGRAMACIONES_VERCEL,
  type ProgramacionVercel,
} from '../infraestructura/colas/consumidores-vercel.js';
import { ServicioAlertas } from './alertas.service.js';

/**
 * Schedules que fallan o no corren (T-61 #380, P-174 #406).
 *
 * - Cada tarea programada corre su trabajo con `ejecutar(nombre, …)`. Si lanza, sale la alerta
 *   «programacion_fallida» y el error sigue su curso (la cola lo reintenta).
 * - Cada corrida correcta deja `programacion.ejecutar` en registro_auditoria con el nombre de
 *   PROGRAMACIONES_VERCEL (precedente: ruta.asignacion_matricular, P-143). No hay tabla de
 *   ejecuciones en 03-modelo-de-datos.md.
 * - `revisarAtrasos` alerta «programacion_atrasada» por cada schedule sin corrida correcta en su
 *   periodo (según su cron) más TOLERANCIA_ATRASO_MS. La hacen las propias corridas y, de respaldo,
 *   las solicitudes a la API (una vez cada INTERVALO_REVISION_MS por instancia): así se nota también
 *   si dejan de correr todos los schedules.
 *
 * Solo con ALERTAS_CORREO: sin destinatarios no registra corridas ni revisa atrasos.
 */

export const ACCION_PROGRAMACION = 'programacion.ejecutar';
export const TOLERANCIA_ATRASO_MS = 60 * 60_000;
export const INTERVALO_REVISION_MS = 30 * 60_000;
const MINUTO_MS = 60_000;
const DIA_MS = 24 * 60 * MINUTO_MS;
/** Lo más atrás que se busca la última corrida (el periodo más largo es una semana). */
const HISTORIA_MS = 8 * DIA_MS;

/**
 * Lo más que puede pasar entre dos corridas según el cron de 5 campos de PROGRAMACIONES_VERCEL:
 * «*\/N» en los minutos → N minutos; «*\/N» en las horas → N horas; con día de la semana → una
 * semana; si no, un día. Lanza con otra forma, para que una programación nueva no quede sin revisar.
 */
export function periodoMaximoMs(cron: string): number {
  const campos = cron.trim().split(/\s+/);
  if (campos.length !== 5) throw new Error(`Cron inválido «${cron}».`);
  const [minuto, hora, diaMes, mes, diaSemana] = campos as [string, string, string, string, string];
  const cada = (campo: string) => /^\*\/(\d+)$/.exec(campo)?.[1];
  const minutos = cada(minuto);
  if (minutos !== undefined && hora === '*') return Number(minutos) * MINUTO_MS;
  if (!/^\d+$/.test(minuto)) throw new Error(`Cron sin periodo conocido «${cron}».`);
  const horas = cada(hora);
  if (horas !== undefined) return Number(horas) * 60 * MINUTO_MS;
  if (!/^\d+$/.test(hora) || diaMes !== '*' || mes !== '*') {
    throw new Error(`Cron sin periodo conocido «${cron}».`);
  }
  if (diaSemana === '*') return DIA_MS;
  if (/^\d$/.test(diaSemana)) return 7 * DIA_MS;
  throw new Error(`Cron sin periodo conocido «${cron}».`);
}

/** Nombre de una programación de PROGRAMACIONES_VERCEL (lanza si no existe). */
export function programacion(nombre: string): ProgramacionVercel {
  const p = PROGRAMACIONES_VERCEL.find((x) => x.nombre === nombre);
  if (p === undefined)
    throw new Error(`La programación «${nombre}» no está en PROGRAMACIONES_VERCEL.`);
  return p;
}

/**
 * Schedules atrasados: los que no tienen corrida correcta desde hace más de su periodo y la
 * tolerancia. Sin corrida registrada se mide desde la primera corrida de cualquier schedule (cuando
 * empezó el registro); sin ninguna, no hay nada que medir.
 */
export function programacionesAtrasadas(
  ultimas: ReadonlyMap<string, Date>,
  primera: Date | null,
  ahora: Date,
  programaciones: readonly ProgramacionVercel[] = PROGRAMACIONES_VERCEL,
): { nombre: string; desde: Date }[] {
  if (primera === null) return [];
  const atrasadas: { nombre: string; desde: Date }[] = [];
  for (const p of programaciones) {
    const desde = ultimas.get(p.nombre) ?? primera;
    if (ahora.getTime() - desde.getTime() > periodoMaximoMs(p.cron) + TOLERANCIA_ATRASO_MS) {
      atrasadas.push({ nombre: p.nombre, desde });
    }
  }
  return atrasadas;
}

@Injectable()
export class MonitorProgramaciones {
  private readonly logger = new Logger('Programaciones');
  private ultimaRevision = -Infinity;
  private revisando: Promise<unknown> | undefined;
  /** Reloj de la instancia (las pruebas lo adelantan). */
  ahora: () => Date = () => new Date();

  constructor(
    private readonly bd: BaseDatos,
    private readonly alertas: ServicioAlertas,
  ) {}

  /** Corre el trabajo de una programación: alerta si falla y registra la corrida correcta. */
  async ejecutar<T>(nombre: string, trabajo: () => Promise<T>): Promise<T> {
    const p = programacion(nombre);
    const inicio = Date.now();
    let resultado: T;
    try {
      resultado = await trabajo();
    } catch (error) {
      await this.alertas.avisar({
        tipo: 'programacion_fallida',
        clave: `programacion_fallida:${nombre}`,
        titulo: `Falló el schedule ${nombre}`,
        detalle: {
          Schedule: nombre,
          Cron: `${p.cron} (${p.zonaHoraria})`,
          Error:
            error instanceof Error
              ? `${error.name}: ${error.message}`.slice(0, 300)
              : 'desconocido',
          'Qué pasa ahora':
            'La cola vuelve a intentarlo; si agota los reintentos llega otra alerta.',
        },
      });
      throw error;
    }
    if (this.alertas.activas) {
      const ms = Date.now() - inicio;
      await this.bd
        .conSistema((tx) =>
          registrarAuditoria(tx, {
            accion: ACCION_PROGRAMACION,
            entidad: 'programacion',
            despues: { nombre, ms },
          }),
        )
        .catch((error: unknown) => {
          this.logger.error(`No se pudo registrar la corrida de ${nombre}.`, error);
        });
      await this.revisarSiCorresponde();
    }
    return resultado;
  }

  /**
   * Revisa los atrasos si pasó INTERVALO_REVISION_MS desde la última revisión de esta instancia.
   * Nunca lanza.
   */
  async revisarSiCorresponde(): Promise<void> {
    if (!this.alertas.activas) return;
    const ahora = this.ahora();
    if (this.revisando !== undefined) return;
    if (ahora.getTime() - this.ultimaRevision < INTERVALO_REVISION_MS) return;
    this.ultimaRevision = ahora.getTime();
    this.revisando = this.revisarAtrasos(ahora)
      .catch((error: unknown) => {
        this.logger.error('No se pudo revisar si los schedules corrieron.', error);
      })
      .finally(() => {
        this.revisando = undefined;
      });
    await this.revisando;
  }

  /** Alerta por cada schedule atrasado y devuelve sus nombres. */
  async revisarAtrasos(ahora: Date = this.ahora()): Promise<string[]> {
    const desde = new Date(ahora.getTime() - HISTORIA_MS);
    const { ultimas, primera } = await this.bd.conSistema(async (tx) => {
      const filas = await tx.$queryRaw<{ nombre: string | null; ultima: Date }[]>`
        SELECT despues->>'nombre' AS nombre, max(creado_en) AS ultima
        FROM registro_auditoria
        WHERE accion = ${ACCION_PROGRAMACION} AND creado_en > ${desde}
        GROUP BY 1`;
      const [inicio] = await tx.$queryRaw<{ primera: Date | null }[]>`
        SELECT min(creado_en) AS primera FROM registro_auditoria
        WHERE accion = ${ACCION_PROGRAMACION}`;
      return {
        ultimas: new Map(
          filas.filter((f) => f.nombre !== null).map((f) => [f.nombre as string, f.ultima]),
        ),
        primera: inicio?.primera ?? null,
      };
    });
    const atrasadas = programacionesAtrasadas(ultimas, primera, ahora);
    for (const { nombre, desde: ultima } of atrasadas) {
      const p = programacion(nombre);
      await this.alertas.avisar({
        tipo: 'programacion_atrasada',
        clave: `programacion_atrasada:${nombre}`,
        titulo: `El schedule ${nombre} no corrió`,
        detalle: {
          Schedule: nombre,
          Cron: `${p.cron} (${p.zonaHoraria})`,
          'Última corrida correcta': ultimas.has(nombre)
            ? ultima.toISOString()
            : `ninguna registrada (registro desde ${ultima.toISOString()})`,
          'Qué revisar':
            'Logs de los servicios cola-r60, cola-r120 y cola-r300 en el panel de Vercel y los schedules de vercel.json.',
        },
      });
    }
    return atrasadas.map((a) => a.nombre);
  }
}

/**
 * Corre el trabajo de la programación con el monitor si lo hay (en las pruebas que arman la tarea a
 * mano no hay).
 */
export function vigilar<T>(
  monitor: MonitorProgramaciones | undefined,
  nombre: string,
  trabajo: () => Promise<T>,
): Promise<T> {
  return monitor === undefined ? trabajo() : monitor.ejecutar(nombre, trabajo);
}
