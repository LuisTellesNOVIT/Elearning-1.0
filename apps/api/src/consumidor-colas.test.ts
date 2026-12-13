import { createServer } from 'node:http';
import type { MessageHandler, MessageMetadata } from '@vercel/queue';
import { QueueClient } from '@vercel/queue';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { adaptarANode, crearConsumidorVercel } from './consumidor-colas.js';

// Consumidor de Vercel Queues de cada tema (#141). La entrega real necesita una cuenta de Vercel;
// aquí se prueba el despacho al procesador y la traducción entre la función Node y el SDK.

function metadatos(extra: Partial<MessageMetadata> = {}): MessageMetadata {
  return {
    messageId: 'msg_1',
    deliveryCount: 1,
    createdAt: new Date('2026-12-12T15:00:00.000Z'),
    expiresAt: new Date('2026-12-13T15:00:00.000Z'),
    topicName: 'notificaciones-envio',
    consumerGroup: 'cola-notificaciones-envio',
    region: 'iad1',
    ...extra,
  };
}

/** Cliente falso: guarda el manejador que el consumidor le pasa a `handleCallback`. */
function clienteFalso() {
  let manejador: MessageHandler | undefined;
  const cliente = {
    handleCallback: (m: MessageHandler) => {
      manejador = m;
      return () => Promise.resolve(new Response(null, { status: 200 }));
    },
  } as unknown as Pick<QueueClient, 'handleCallback'>;
  return { cliente, manejador: () => manejador };
}

describe('Consumidor de Vercel Queues (#141)', () => {
  it('RN-USR-05: entrega el mensaje al procesador de su tema con su número de entrega', async () => {
    const { cliente, manejador } = clienteFalso();
    const procesar = vi.fn(() => Promise.resolve());
    crearConsumidorVercel('notificaciones-envio', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    const carga = { email: 'rosa.quispe@andina.pe', nombres: 'Rosa' };
    await manejador()?.(carga, metadatos({ deliveryCount: 3 }));
    expect(procesar).toHaveBeenCalledWith('notificaciones-envio', carga, {
      id: 'msg_1',
      tema: 'notificaciones-envio',
      intento: 3,
    });
  });

  it('rechaza un mensaje de otro tema sin procesarlo', async () => {
    const { cliente, manejador } = clienteFalso();
    const procesar = vi.fn(() => Promise.resolve());
    crearConsumidorVercel('notificaciones-envio', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    await expect(
      manejador()?.({}, metadatos({ topicName: 'usuarios-importacion' })),
    ).rejects.toThrow(/recibió un mensaje del tema «usuarios-importacion»/);
    expect(procesar).not.toHaveBeenCalled();
  });

  it('si el procesador falla, el error sube para que Vercel reintente', async () => {
    const { cliente, manejador } = clienteFalso();
    crearConsumidorVercel('usuarios-importacion', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar: () => Promise.reject(new Error('caído')) }),
    });
    await expect(
      manejador()?.({}, metadatos({ topicName: 'usuarios-importacion' })),
    ).rejects.toThrow('caído');
  });

  it('no crea consumidores para temas sin ruta de entrega', () => {
    expect(() =>
      crearConsumidorVercel('certificados-emision', { clienteColas: clienteFalso().cliente }),
    ).toThrow(/no está en CONSUMIDORES_VERCEL/);
  });

  it('adaptarANode pasa método, encabezados y cuerpo crudo, y devuelve estado y cuerpo', async () => {
    const manejador = adaptarANode(async (solicitud) =>
      Response.json(
        {
          metodo: solicitud.method,
          tipo: solicitud.headers.get('ce-type'),
          cuerpo: await solicitud.text(),
        },
        { status: 201 },
      ),
    );
    const servidor = createServer((req, res) => {
      void manejador(req, res);
    });
    const r = await request(servidor)
      .post('/')
      .set('ce-type', 'com.vercel.queue.v2beta')
      .set('content-type', 'application/json')
      .send('{"n":1}');
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ metodo: 'POST', tipo: 'com.vercel.queue.v2beta', cuerpo: '{"n":1}' });
  });

  it('con el SDK real, una entrega mal formada responde 400 sin llamar al procesador', async () => {
    const procesar = vi.fn(() => Promise.resolve());
    const manejador = crearConsumidorVercel('notificaciones-envio', {
      clienteColas: new QueueClient({ token: 'token-de-prueba', region: 'iad1' }),
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    const servidor = createServer((req, res) => {
      void manejador(req, res);
    });
    const r = await request(servidor)
      .post('/')
      .set('content-type', 'text/plain')
      .send('no es un CloudEvent');
    expect(r.status).toBe(400);
    expect(procesar).not.toHaveBeenCalled();
  });
});
