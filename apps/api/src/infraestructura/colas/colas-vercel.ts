import { QueueClient } from '@vercel/queue';
import {
  type OpcionesEncolado,
  type Procesador,
  type ServicioColas,
  validarTema,
} from './servicio-colas.js';

/**
 * Temas con una ruta HTTP que usa `manejadorHttp(tema)` y un disparador `queue/v2beta`
 * en vercel.json. Vercel solo entrega los mensajes por esa vía. Agrega aquí el tema
 * al crear ambas cosas; hasta entonces la cola lo rechaza para no perder trabajos.
 */
export const TEMAS_CON_RUTA_DE_ENTREGA: ReadonlySet<string> = new Set();

type ClienteColas = Pick<QueueClient, 'send' | 'handleNodeCallback'>;

/**
 * Colas con Vercel Queues (@vercel/queue), escrita contra la documentación oficial del SDK.
 *
 * NO PROBADA CONTRA EL SERVICIO REAL: el proyecto aún no tiene cuenta de Vercel.
 * - Encolar usa `QueueClient.send`, que se autentica con OIDC (VERCEL_OIDC_TOKEN).
 * - La entrega es por empuje y todavía no hay ninguna ruta (ver TEMAS_CON_RUTA_DE_ENTREGA),
 *   así que por ahora encolar y registrar procesadores fallan con un mensaje explícito.
 */
export class ColasVercel implements ServicioColas {
  private readonly cliente: ClienteColas;
  private readonly procesadores = new Map<string, Procesador<unknown>>();

  constructor(
    entorno: NodeJS.ProcessEnv = process.env,
    private readonly temasConRuta: ReadonlySet<string> = TEMAS_CON_RUTA_DE_ENTREGA,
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
    this.exigirRuta(tema);
    const resultado = await this.cliente.send(tema, carga, {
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

  private exigirRuta(tema: string): void {
    if (!this.temasConRuta.has(tema)) {
      throw new Error(
        `El tema «${tema}» no tiene ruta de entrega en Vercel: sus trabajos nunca se procesarían. ` +
          'Crea la ruta con manejadorHttp, su disparador en vercel.json y agrégalo a TEMAS_CON_RUTA_DE_ENTREGA.',
      );
    }
  }

  /** Manejador (req, res) que Vercel invoca con los mensajes del tema. */
  manejadorHttp(tema: string): ReturnType<QueueClient['handleNodeCallback']> {
    return this.cliente.handleNodeCallback(async (mensaje, metadatos) => {
      const procesador = this.procesadores.get(tema);
      if (!procesador) {
        throw new Error(`No hay procesador registrado para el tema «${tema}».`);
      }
      await procesador(mensaje, {
        id: metadatos.messageId,
        tema: metadatos.topicName,
        intento: metadatos.deliveryCount,
      });
    });
  }
}
