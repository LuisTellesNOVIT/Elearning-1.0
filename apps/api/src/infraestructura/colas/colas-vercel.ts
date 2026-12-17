import { Logger } from '@nestjs/common';
import { QueueClient } from '@vercel/queue';
import { conRequestId } from '../../comun/contexto-solicitud.js';
import { CONSUMIDORES_VERCEL, RUTAS_DE_ENTREGA } from './consumidores-vercel.js';
import {
  type MetadatosTrabajo,
  type ObservadorColas,
  requestIdDeTrabajo,
  type OpcionesEncolado,
  type Procesador,
  type ServicioColas,
  validarTema,
} from './servicio-colas.js';

export { RUTAS_DE_ENTREGA, TEMAS_CON_RUTA_DE_ENTREGA } from './consumidores-vercel.js';

type ClienteColas = Pick<QueueClient, 'send'>;

/**
 * Colas con Vercel Queues (@vercel/queue 0.12), escrita contra el SDK y la documentación oficial.
 *
 * - Encolar usa `QueueClient.send` (OIDC con VERCEL_OIDC_TOKEN) con el nombre físico del tema,
 *   `<perfil>-<tema>` (RUTAS_DE_ENTREGA, T-36 #266). El mensaje queda fijado al despliegue que lo
 *   envió, así lo procesa el mismo código.
 * - La entrega es por empuje: Vercel invoca el servicio `cola-<perfil>` (consumidores-vercel.ts y
 *   consumidor-colas.ts), que levanta la API sin HTTP y llama a `procesar` con el nombre lógico.
 * - Un tema sin consumidor se rechaza al encolar y al registrar su procesador: sus trabajos nunca
 *   se entregarían.
 *
 * NO PROBADA CONTRA EL SERVICIO REAL: el proyecto aún no tiene cuenta de Vercel (#141).
 */
export class ColasVercel implements ServicioColas {
  private readonly cliente: ClienteColas;
  private readonly procesadores = new Map<string, Procesador<unknown>>();
  private readonly logger = new Logger('ColasVercel');
  private observador: ObservadorColas | undefined;
  /** La depuración diaria la dispara `schedules` de vercel.json (PROGRAMACIONES_VERCEL). */
  readonly tareasPeriodicasEnPlataforma = true;

  constructor(
    entorno: NodeJS.ProcessEnv = process.env,
    /** Nombre lógico → nombre físico en Vercel de cada tema con consumidor. */
    private readonly rutas: ReadonlyMap<string, string> = RUTAS_DE_ENTREGA,
    cliente?: ClienteColas,
  ) {
    const enVercel = entorno.VERCEL === '1';
    const tieneOidc = (entorno.VERCEL_OIDC_TOKEN ?? '').trim() !== '';
    if (!enVercel && !tieneOidc) {
      throw new Error(
        'COLAS_DRIVER=vercel requiere ejecutarse en Vercel o tener VERCEL_OIDC_TOKEN (vercel env pull). ' +
          'En local usa COLAS_DRIVER=local.',
      );
    }
    this.cliente = cliente ?? new QueueClient();
  }

  async encolar(
    tema: string,
    carga: unknown,
    opciones: OpcionesEncolado = {},
  ): Promise<{ id: string | null }> {
    validarTema(tema);
    const fisico = this.exigirRuta(tema);
    const resultado = await this.cliente.send(fisico, carga, {
      ...(opciones.claveIdempotencia !== undefined
        ? { idempotencyKey: opciones.claveIdempotencia }
        : {}),
      ...(opciones.retrasoSegundos !== undefined ? { delaySeconds: opciones.retrasoSegundos } : {}),
    });
    return { id: resultado.messageId };
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    validarTema(tema);
    this.exigirRuta(tema);
    if (this.procesadores.has(tema)) {
      throw new Error(`Ya hay un procesador registrado para el tema «${tema}».`);
    }
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }

  observar(observador: ObservadorColas): void {
    this.observador = observador;
  }

  /** Temas con procesador registrado (para comprobar que todos tienen consumidor). */
  temasRegistrados(): string[] {
    return [...this.procesadores.keys()];
  }

  /**
   * Entrega un mensaje al procesador de su tema. Lo llama el consumidor de Vercel; si lanza, el
   * mensaje no se confirma y Vercel lo reintenta (`retryAfterSeconds`, hasta `maxDeliveries`).
   */
  async procesar(tema: string, carga: unknown, metadatos: MetadatosTrabajo): Promise<void> {
    const procesador = this.procesadores.get(tema);
    if (!procesador) {
      throw new Error(`No hay procesador registrado para el tema «${tema}».`);
    }
    // Los registros del trabajo llevan su id como request_id (T-61 #380).
    await conRequestId(requestIdDeTrabajo(metadatos.id), async () => {
      try {
        await procesador(carga, metadatos);
      } catch (error) {
        const entregasMaximas =
          CONSUMIDORES_VERCEL.find((c) => c.tema === tema)?.entregasMaximas ?? 1;
        if (metadatos.intento >= entregasMaximas) {
          this.logger.error(
            `Trabajo ${metadatos.id} del tema «${tema}» falló en su entrega ${metadatos.intento} de ${entregasMaximas} y se descarta.`,
            error instanceof Error ? error.stack : String(error),
          );
          await this.observador
            ?.agotado({ ...metadatos, entregasMaximas }, error)
            .catch(() => undefined);
        }
        throw error;
      }
    });
  }

  /** Nombre físico del tema; lanza si no tiene consumidor en Vercel. */
  private exigirRuta(tema: string): string {
    const fisico = this.rutas.get(tema);
    if (fisico === undefined) {
      throw new Error(
        `El tema «${tema}» no tiene ruta de entrega en Vercel: sus trabajos nunca se procesarían. ` +
          'Agrégalo a CONSUMIDORES_VERCEL (consumidores-vercel.ts) con uno de sus perfiles.',
      );
    }
    return fisico;
  }
}
