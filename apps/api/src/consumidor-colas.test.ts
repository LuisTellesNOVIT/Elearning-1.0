import { createServer } from 'node:http';
import type { MessageHandler, MessageMetadata } from '@vercel/queue';
import { QueueClient } from '@vercel/queue';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { adaptarANode, crearConsumidorVercel } from './consumidor-colas.js';
import {
  CONSUMIDORES_VERCEL,
  GRUPOS_CONSUMIDORES,
} from './infraestructura/colas/consumidores-vercel.js';

// Consumidor de Vercel Queues de cada grupo de temas, una función por grupo (#141, T-36 #266). La entrega real necesita una cuenta de Vercel;
// aquí se prueba el despacho al procesador y la traducción entre la función Node y el SDK.

function metadatos(extra: Partial<MessageMetadata> = {}): MessageMetadata {
  return {
    messageId: 'msg_1',
    deliveryCount: 1,
    createdAt: new Date('2026-12-12T15:00:00.000Z'),
    expiresAt: new Date('2026-12-13T15:00:00.000Z'),
    topicName: 'notificaciones-envio',
    consumerGroup: 'colas-plataforma~**_S*_Dindex_Djs',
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
    crearConsumidorVercel('plataforma', {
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

  it.each(CONSUMIDORES_VERCEL)(
    'T-36 (#266): la función de «$grupo» despacha el tema «$tema» según metadata.topicName',
    async ({ tema, grupo }) => {
      const { cliente, manejador } = clienteFalso();
      const procesar = vi.fn(() => Promise.resolve());
      crearConsumidorVercel(grupo, {
        clienteColas: cliente,
        obtenerColas: () => Promise.resolve({ procesar }),
      });
      await manejador()?.({ n: 1 }, metadatos({ topicName: tema, messageId: `msg_${tema}` }));
      expect(procesar).toHaveBeenCalledTimes(1);
      expect(procesar).toHaveBeenCalledWith(
        tema,
        { n: 1 },
        {
          id: `msg_${tema}`,
          tema,
          intento: 1,
        },
      );
    },
  );

  it('T-36 (#266): mensajes de temas distintos llegan cada uno a su procesador', async () => {
    const { cliente, manejador } = clienteFalso();
    const procesar = vi.fn((_tema: string, _mensaje: unknown, _meta: unknown) => Promise.resolve());
    crearConsumidorVercel('formacion', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    await manejador()?.({ a: 1 }, metadatos({ topicName: 'certificados-pdf' }));
    await manejador()?.({ b: 2 }, metadatos({ topicName: 'cursos-scorm' }));
    expect(procesar.mock.calls.map(([tema]) => tema)).toEqual(['certificados-pdf', 'cursos-scorm']);
  });

  it('T-36 (#266): rechaza sin procesarlo un mensaje de un tema de otro grupo', async () => {
    const { cliente, manejador } = clienteFalso();
    const procesar = vi.fn(() => Promise.resolve());
    crearConsumidorVercel('plataforma', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    await expect(manejador()?.({}, metadatos({ topicName: 'certificados-pdf' }))).rejects.toThrow(
      /«plataforma» recibió un mensaje del tema «certificados-pdf»/,
    );
    expect(procesar).not.toHaveBeenCalled();
  });

  it('rechaza un mensaje de un tema sin ruta de entrega sin procesarlo', async () => {
    const { cliente, manejador } = clienteFalso();
    const procesar = vi.fn(() => Promise.resolve());
    crearConsumidorVercel('formacion', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    await expect(
      manejador()?.({}, metadatos({ topicName: 'certificados-emision' })),
    ).rejects.toThrow(/tema «certificados-emision», que no es de su grupo/);
    expect(procesar).not.toHaveBeenCalled();
  });

  it('no crea consumidores para grupos que no existen', () => {
    expect(GRUPOS_CONSUMIDORES).toEqual(['plataforma', 'formacion']);
    expect(() =>
      // @ts-expect-error: grupo inexistente a propósito
      crearConsumidorVercel('certificados', { clienteColas: clienteFalso().cliente }),
    ).toThrow(/no está en GRUPOS_CONSUMIDORES/);
  });

  it('si el procesador falla, el error sube para que Vercel reintente', async () => {
    const { cliente, manejador } = clienteFalso();
    crearConsumidorVercel('plataforma', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar: () => Promise.reject(new Error('caído')) }),
    });
    await expect(
      manejador()?.({}, metadatos({ topicName: 'usuarios-importacion' })),
    ).rejects.toThrow('caído');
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
    const manejador = crearConsumidorVercel('plataforma', {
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
