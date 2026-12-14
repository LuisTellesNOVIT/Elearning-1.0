import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { NestFactory } from '@nestjs/core';
import { type MessageHandler, QueueClient } from '@vercel/queue';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasVercel } from './infraestructura/colas/colas-vercel.js';
import {
  GRUPOS_CONSUMIDORES,
  type GrupoConsumidor,
  temasDelGrupo,
} from './infraestructura/colas/consumidores-vercel.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';

/**
 * Consumidor de Vercel Queues de un grupo de temas (#141, T-36 #266). scripts/empaquetar-vercel.mjs
 * genera, para cada grupo de GRUPOS_CONSUMIDORES, un `index.js` que exporta
 * `crearConsumidorVercel(grupo)`; Vercel lo publica como la única función del servicio
 * `colas-<grupo>` y la invoca con cada mensaje de cualquiera de sus disparadores `queue/v2beta`
 * (uno por tema del grupo en vercel.json). Esa función no tiene URL pública.
 *
 * El tema llega en `metadata.topicName` (SDK @vercel/queue). Levanta la API como contexto de Nest
 * (sin HTTP) una vez por instancia y entrega el mensaje al procesador que registró el módulo dueño
 * del tema. Si el tema no es del grupo o el procesador lanza, responde 500 y Vercel reintenta la
 * entrega hasta el `maxDeliveries` del disparador.
 */

/** Manejador de Web API (Request → Response), como el de `QueueClient.handleCallback`. */
export type ManejadorWeb = (solicitud: Request) => Promise<Response>;

/** Manejador Node `(req, res)`, el que espera la función de Vercel con `export default`. */
export type ManejadorNode = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

export interface DependenciasConsumidor {
  clienteColas?: Pick<QueueClient, 'handleCallback'>;
  obtenerColas?: () => Promise<Pick<ColasVercel, 'procesar'>>;
}

export function crearConsumidorVercel(
  grupo: GrupoConsumidor,
  dependencias: DependenciasConsumidor = {},
): ManejadorNode {
  if (!(GRUPOS_CONSUMIDORES as readonly string[]).includes(grupo)) {
    throw new Error(`El grupo de colas «${grupo}» no está en GRUPOS_CONSUMIDORES.`);
  }
  const temas = new Set(temasDelGrupo(grupo).map((c) => c.tema));
  const clienteColas = dependencias.clienteColas ?? new QueueClient();
  const obtenerColas = dependencias.obtenerColas ?? colasDeLaApi();
  const manejador: MessageHandler = async (mensaje, metadatos) => {
    const tema = metadatos.topicName;
    if (!temas.has(tema)) {
      throw new Error(
        `El consumidor de «${grupo}» recibió un mensaje del tema «${tema}», que no es de su grupo.`,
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
