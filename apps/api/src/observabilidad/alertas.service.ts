import { Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria } from '@novit/db';
import { BaseDatos } from '../base-datos/base-datos.js';
import { depurarTexto } from '../comun/depurar-registro.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import {
  SERVICIO_CORREO_ALERTAS,
  type ServicioCorreo,
} from '../infraestructura/correo/servicio-correo.js';

/**
 * Alertas al equipo NOVIT por correo (T-61 #380). El piloto está en Vercel Hobby, sin envío de logs a
 * servicios externos (P-169 #369): la API envía la alerta con su propio proveedor de correo (Resend
 * en Vercel, JSON en local y CI) a ALERTAS_CORREO. Detalles en P-174 (#406).
 *
 * Para no saturar:
 * - La misma alerta (misma `clave`) no se repite en VENTANA_ALERTA_MS; las que se omiten se cuentan y
 *   salen en el siguiente correo de esa clave.
 * - Como máximo MAXIMO_ALERTAS_POR_HORA correos entre todas las claves.
 * La cuenta vive en registro_auditoria (acción `alerta.enviar`), así vale para todas las instancias,
 * como el límite de leads (#358). Si la base no responde (justo cuando más falla), se decide con la
 * memoria de la instancia.
 *
 * Ninguna alerta lleva datos personales ni secretos: todo el texto pasa por depurarTexto.
 */

export type TipoAlerta =
  | 'error_5xx'
  | 'programacion_fallida'
  | 'programacion_atrasada'
  | 'cola_agotada'
  | 'emifast_revision';

export const NOMBRE_TIPO_ALERTA: Record<TipoAlerta, string> = {
  error_5xx: 'Error 5xx en la API',
  programacion_fallida: 'Un schedule falló',
  programacion_atrasada: 'Un schedule no corrió',
  cola_agotada: 'Un mensaje de cola agotó sus reintentos',
  emifast_revision: 'La integración de Emifast requiere revisión',
};

export interface Alerta {
  tipo: TipoAlerta;
  /** Agrupa: la misma clave no se repite dentro de la ventana. */
  clave: string;
  /** Asunto del correo, sin datos personales. */
  titulo: string;
  /** Líneas «campo: valor» del correo. */
  detalle: Record<string, string | number | null | undefined>;
}

export type ResultadoAlerta = 'enviada' | 'agrupada' | 'sin_destinatario' | 'fallida';

export const ACCION_ALERTA = 'alerta.enviar';
export const VENTANA_ALERTA_MS = 30 * 60_000;
export const MAXIMO_ALERTAS_POR_HORA = 20;
/** Lo más que una alerta espera a la base o al proveedor: nunca debe trabar a quien avisa. */
export const ESPERA_MAXIMA_ALERTA_MS = 4_000;

const HORA_MS = 60 * 60_000;

interface EstadoClave {
  ultimoEnvio: number;
  omitidas: number;
}

/** Hora de Lima legible: «16/12/2026 10:15:00». */
export function fechaLima(momento: Date): string {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(momento);
}

/** Texto corto de un error para la alerta: «TypeError: …» o solo el mensaje si es un Error común. */
export function resumenError(error: unknown): string {
  if (!(error instanceof Error)) return 'desconocido';
  const texto = error.name === 'Error' ? error.message : `${error.name}: ${error.message}`;
  return texto.slice(0, 300);
}

class TiempoAgotado extends Error {}

async function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let temporizador: NodeJS.Timeout | undefined;
  const limite = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(() => {
      rechazar(new TiempoAgotado(`Sin respuesta en ${ms} ms.`));
    }, ms);
    temporizador.unref();
  });
  try {
    return await Promise.race([promesa, limite]);
  } finally {
    clearTimeout(temporizador);
  }
}

@Injectable()
export class ServicioAlertas {
  private readonly logger = new Logger('Alertas');
  private readonly porClave = new Map<string, EstadoClave>();
  private enviosRecientes: number[] = [];
  /** Reloj de la instancia (las pruebas lo adelantan). */
  ahora: () => number = Date.now;

  constructor(
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    @Inject(SERVICIO_CORREO_ALERTAS) private readonly correo: ServicioCorreo,
    private readonly bd: BaseDatos,
  ) {}

  /** Destinatarios de ALERTAS_CORREO; sin ellos las alertas solo quedan en el log. */
  get destinatarios(): readonly string[] {
    return this.config.ALERTAS_CORREO;
  }

  get activas(): boolean {
    return this.destinatarios.length > 0;
  }

  /** Registra la alerta y la envía por correo si corresponde. Nunca lanza. */
  async avisar(alerta: Alerta): Promise<ResultadoAlerta> {
    try {
      return await this.procesar(alerta);
    } catch (error) {
      this.logger.error(`No se pudo procesar la alerta ${alerta.tipo}.`, error);
      return 'fallida';
    }
  }

  private async procesar(alerta: Alerta): Promise<ResultadoAlerta> {
    const clave = depurarTexto(alerta.clave).slice(0, 200);
    this.logger.warn(
      `Alerta ${alerta.tipo} (${clave}): ${depurarTexto(alerta.titulo)} ${JSON.stringify(alerta.detalle)}`,
    );
    if (!this.activas) return 'sin_destinatario';

    const ahora = this.ahora();
    const estado = this.porClave.get(clave) ?? { ultimoEnvio: -Infinity, omitidas: 0 };
    this.porClave.set(clave, estado);
    this.enviosRecientes = this.enviosRecientes.filter((t) => ahora - t < HORA_MS);
    if (
      ahora - estado.ultimoEnvio < VENTANA_ALERTA_MS ||
      this.enviosRecientes.length >= MAXIMO_ALERTAS_POR_HORA
    ) {
      estado.omitidas += 1;
      return 'agrupada';
    }

    const enBase = await this.reservarEnBase(alerta.tipo, clave, estado.omitidas);
    if (enBase === false) {
      // Otra instancia ya la envió dentro de la ventana, o se llegó al tope de la hora.
      estado.omitidas += 1;
      estado.ultimoEnvio = ahora;
      return 'agrupada';
    }

    const omitidas = estado.omitidas;
    estado.ultimoEnvio = ahora;
    estado.omitidas = 0;
    this.enviosRecientes.push(ahora);
    try {
      await conLimite(
        this.correo.enviar({
          para: [...this.destinatarios],
          asunto: this.asunto(alerta),
          texto: this.cuerpo(alerta, new Date(ahora), omitidas),
        }),
        ESPERA_MAXIMA_ALERTA_MS,
      );
      return 'enviada';
    } catch (error) {
      this.logger.error(`No se pudo enviar el correo de la alerta ${alerta.tipo}.`, error);
      return 'fallida';
    }
  }

  /**
   * Reserva el envío en registro_auditoria: true si nadie envió la misma clave en la ventana y no se
   * llegó al tope de la hora (y deja su registro); false si no; undefined si la base no respondió.
   */
  private async reservarEnBase(
    tipo: TipoAlerta,
    clave: string,
    omitidas: number,
  ): Promise<boolean | undefined> {
    const ventana = VENTANA_ALERTA_MS / 1000;
    try {
      return await conLimite(
        this.bd.conSistema(async (tx) => {
          const bloqueo = `${ACCION_ALERTA}|${clave}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}, 0))`;
          const [fila] = await tx.$queryRaw<{ misma: number; total: number }[]>`
            SELECT
              count(*) FILTER (
                WHERE despues->>'clave' = ${clave}
                  AND creado_en > clock_timestamp() - make_interval(secs => ${ventana})
              )::int AS misma,
              count(*)::int AS total
            FROM registro_auditoria
            WHERE accion = ${ACCION_ALERTA}
              AND creado_en > clock_timestamp() - interval '1 hour'`;
          if ((fila?.misma ?? 0) > 0 || (fila?.total ?? 0) >= MAXIMO_ALERTAS_POR_HORA) {
            return false;
          }
          await registrarAuditoria(tx, {
            accion: ACCION_ALERTA,
            entidad: 'alerta',
            despues: { tipo, clave, omitidas },
          });
          return true;
        }),
        ESPERA_MAXIMA_ALERTA_MS,
      );
    } catch (error) {
      this.logger.warn(
        `La base no respondió al agrupar la alerta ${tipo}; se decide con la memoria de la instancia. ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return undefined;
    }
  }

  private asunto(alerta: Alerta): string {
    return depurarTexto(`[NOVIT Learning · ${this.config.APP_ENTORNO}] ${alerta.titulo}`).slice(
      0,
      200,
    );
  }

  private cuerpo(alerta: Alerta, momento: Date, omitidas: number): string {
    const lineas = [
      `${NOMBRE_TIPO_ALERTA[alerta.tipo]}.`,
      '',
      `Ambiente: ${this.config.APP_ENTORNO}`,
      `Fecha: ${fechaLima(momento)} (hora de Lima)`,
      ...Object.entries(alerta.detalle)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([campo, v]) => `${campo}: ${String(v)}`),
    ];
    if (omitidas > 0) {
      lineas.push(
        '',
        `Además hubo ${omitidas} ${omitidas === 1 ? 'alerta igual' : 'alertas iguales'} desde el último aviso, que no se enviaron para no saturar.`,
      );
    }
    lineas.push(
      '',
      'Detalle: panel de Vercel › proyecto › Logs, filtrando por el request_id o por el texto de la alerta.',
      `Esta alerta no se repite durante ${VENTANA_ALERTA_MS / 60_000} minutos.`,
    );
    return depurarTexto(lineas.join('\n'));
  }
}
