import { createServer } from 'node:http';
import type { MessageHandler, MessageMetadata } from '@vercel/queue';
import { QueueClient } from '@vercel/queue';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { adaptarANode, crearConsumidorVercel } from './consumidor-colas.js';
import {
  CONSUMIDORES_VERCEL,
  PERFILES,
  temaFisico,
} from './infraestructura/colas/consumidores-vercel.js';

// Consumidor de Vercel Queues de cada perfil de reintento, una función por perfil (#141, T-36 #266). La entrega real necesita una cuenta de Vercel;
// aquí se prueba el despacho al procesador y la traducción entre la función Node y el SDK.

function metadatos(extra: Partial<MessageMetadata> = {}): MessageMetadata {
  return {
    messageId: 'msg_1',
    deliveryCount: 1,
    createdAt: new Date('2026-12-12T15:00:00.000Z'),
    expiresAt: new Date('2026-12-13T15:00:00.000Z'),
    topicName: 'r60-notificaciones-envio',
    consumerGroup: 'cola-r60~**_S*_Dindex_Djs',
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
    crearConsumidorVercel('r60', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    const carga = { email: 'rosa.quispe@andina.pe', nombres: 'Rosa' };
    await manejador()?.(carga, metadatos({ deliveryCount: 3 }));
    // Llega el nombre físico (r60-notificaciones-envio); el procesador recibe el lógico.
    expect(procesar).toHaveBeenCalledWith('notificaciones-envio', carga, {
      id: 'msg_1',
      tema: 'notificaciones-envio',
      intento: 3,
    });
  });

  it.each(CONSUMIDORES_VERCEL)(
    'T-36 (#266): la función de «$perfil» traduce y despacha el tema «$tema»',
    async ({ tema, perfil }) => {
      const { cliente, manejador } = clienteFalso();
      const procesar = vi.fn(() => Promise.resolve());
      crearConsumidorVercel(perfil, {
        clienteColas: cliente,
        obtenerColas: () => Promise.resolve({ procesar }),
      });
      const fisico = temaFisico(tema);
      expect(fisico).toBe(`${perfil}-${tema}`);
      await manejador()?.({ n: 1 }, metadatos({ topicName: fisico, messageId: `msg_${tema}` }));
      expect(procesar).toHaveBeenCalledTimes(1);
      expect(procesar).toHaveBeenCalledWith(
        tema,
        { n: 1 },
        { id: `msg_${tema}`, tema, intento: 1 },
      );
    },
  );

  it('T-36 (#266): mensajes de temas distintos del perfil llegan cada uno a su procesador', async () => {
    const { cliente, manejador } = clienteFalso();
    const procesar = vi.fn((_tema: string, _mensaje: unknown, _meta: unknown) => Promise.resolve());
    crearConsumidorVercel('r120', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    await manejador()?.({ a: 1 }, metadatos({ topicName: 'r120-certificados-pdf' }));
    await manejador()?.({ b: 2 }, metadatos({ topicName: 'r120-cursos-scorm' }));
    expect(procesar.mock.calls.map(([tema]) => tema)).toEqual(['certificados-pdf', 'cursos-scorm']);
  });

  it('T-36 (#266): rechaza sin procesarlo un mensaje de un tema de otro perfil', async () => {
    const { cliente, manejador } = clienteFalso();
    const procesar = vi.fn(() => Promise.resolve());
    crearConsumidorVercel('r60', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    await expect(
      manejador()?.({}, metadatos({ topicName: 'r120-certificados-pdf' })),
    ).rejects.toThrow(/«r60» recibió un mensaje del tema «r120-certificados-pdf»/);
    // El nombre lógico sin prefijo tampoco es un tema de Vercel.
    await expect(
      manejador()?.({}, metadatos({ topicName: 'notificaciones-envio' })),
    ).rejects.toThrow(/no es de un consumidor de su perfil/);
    expect(procesar).not.toHaveBeenCalled();
  });

  it('rechaza un mensaje de un tema sin consumidor que calce con el comodín', async () => {
    const { cliente, manejador } = clienteFalso();
    const procesar = vi.fn(() => Promise.resolve());
    crearConsumidorVercel('r120', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar }),
    });
    await expect(
      manejador()?.({}, metadatos({ topicName: 'r120-certificados-emision' })),
    ).rejects.toThrow(/tema «r120-certificados-emision», que no es de un consumidor de su perfil/);
    expect(procesar).not.toHaveBeenCalled();
  });

  it('no crea consumidores para perfiles que no existen', () => {
    expect(PERFILES).toEqual(['r60', 'r120', 'r300']);
    expect(() =>
      // @ts-expect-error: perfil inexistente a propósito
      crearConsumidorVercel('r90', { clienteColas: clienteFalso().cliente }),
    ).toThrow(/no está en PERFILES_COLAS/);
  });

  it('si el procesador falla, el error sube para que Vercel reintente', async () => {
    const { cliente, manejador } = clienteFalso();
    crearConsumidorVercel('r120', {
      clienteColas: cliente,
      obtenerColas: () => Promise.resolve({ procesar: () => Promise.reject(new Error('caído')) }),
    });
    await expect(
      manejador()?.({}, metadatos({ topicName: 'r120-usuarios-importacion' })),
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
    const manejador = crearConsumidorVercel('r60', {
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
