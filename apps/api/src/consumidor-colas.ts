import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { NestFactory } from '@nestjs/core';
import { type MessageHandler, QueueClient } from '@vercel/queue';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasVercel } from './infraestructura/colas/colas-vercel.js';
import { TEMAS_CON_RUTA_DE_ENTREGA } from './infraestructura/colas/consumidores-vercel.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';

/**
 * Consumidor de Vercel Queues de todos los temas (#141, T-36 #266). scripts/empaquetar-vercel.mjs
 * genera un `index.js` que exporta `crearConsumidorVercel()`; Vercel lo publica como la única
 * función del servicio `colas` y la invoca con cada mensaje de cualquiera de sus disparadores
 * `queue/v2beta` (uno por tema en vercel.json). Esa función no tiene URL pública.
 *
 * El tema llega en `metadata.topicName` (SDK @vercel/queue). Levanta la API como contexto de Nest
 * (sin HTTP) una vez por instancia y entrega el mensaje al procesador que registró el módulo dueño
 * del tema. Si el tema no está en CONSUMIDORES_VERCEL o el procesador lanza, responde 500 y Vercel
 * reintenta la entrega hasta el `maxDeliveries` del disparador.
 */

/** Manejador de Web API (Request → Response), como el de `QueueClient.handleCallback`. */
export type ManejadorWeb = (solicitud: Request) => Promise<Response>;

/** Manejador Node `(req, res)`, el que espera la función de Vercel con `export default`. */
export type ManejadorNode = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

export interface DependenciasConsumidor {
  clienteColas?: Pick<QueueClient, 'handleCallback'>;
  obtenerColas?: () => Promise<Pick<ColasVercel, 'procesar'>>;
}

export function crearConsumidorVercel(dependencias: DependenciasConsumidor = {}): ManejadorNode {
  const clienteColas = dependencias.clienteColas ?? new QueueClient();
  const obtenerColas = dependencias.obtenerColas ?? colasDeLaApi();
  const manejador: MessageHandler = async (mensaje, metadatos) => {
    const tema = metadatos.topicName;
    if (!TEMAS_CON_RUTA_DE_ENTREGA.has(tema)) {
      throw new Error(
        `El consumidor recibió un mensaje del tema «${tema}», que no está en CONSUMIDORES_VERCEL.`,
      );
    }
    const colas = await obtenerColas();
    await colas.procesar(tema, mensaje, {
      id: metadatos.messageId,
      tema,
      intento: metadatos.deliveryCount,
    });
  };
  // La versión Web del SDK lee el cuerpo crudo y lo deserializa; la de Node espera el cuerpo ya
  // interpretado y `res.status().json()` de Express, que la función de Vercel no trae.
  return adaptarANode(clienteColas.handleCallback(manejador));
}

/** Contexto de la API, creado al primer mensaje y reutilizado por la instancia. */
function colasDeLaApi(): () => Promise<ColasVercel> {
  let pendiente: Promise<ColasVercel> | undefined;
  return () => {
    pendiente ??= iniciarApi().catch((error: unknown) => {
      pendiente = undefined; // el próximo mensaje lo vuelve a intentar
      throw error;
    });
    return pendiente;
  };
}

async function iniciarApi(): Promise<ColasVercel> {
  const config = cargarConfiguracion();
  const app = await NestFactory.createApplicationContext(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  const colas = app.get<ServicioColas>(SERVICIO_COLAS);
  if (!(colas instanceof ColasVercel)) {
    await app.close();
    throw new Error('El consumidor de Vercel Queues requiere COLAS_DRIVER=vercel.');
  }
  return colas;
}

/** Atiende una solicitud de Node con un manejador de Web API. */
export function adaptarANode(web: ManejadorWeb): ManejadorNode {
  return async (req, res) => {
    const encabezados = new Headers();
    for (const [clave, valor] of Object.entries(req.headers)) {
      if (valor === undefined) continue;
      for (const v of Array.isArray(valor) ? valor : [valor]) encabezados.append(clave, v);
    }
    const metodo = req.method ?? 'GET';
    const conCuerpo = metodo !== 'GET' && metodo !== 'HEAD';
    const solicitud = new Request(new URL(req.url ?? '/', 'http://consumidor.local'), {
      method: metodo,
      headers: encabezados,
      ...(conCuerpo
        ? { body: Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex: 'half' as const }
        : {}),
    });
    const respuesta = await web(solicitud);
    res.statusCode = respuesta.status;
    respuesta.headers.forEach((valor, clave) => {
      res.setHeader(clave, valor);
    });
    res.end(Buffer.from(await respuesta.arrayBuffer()));
  };
}
