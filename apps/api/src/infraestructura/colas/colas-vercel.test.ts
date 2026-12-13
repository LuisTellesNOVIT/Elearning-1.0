import { describe, expect, it, vi } from 'vitest';
import { ColasVercel } from './colas-vercel.js';

const entorno = { VERCEL: '1' };
const nada = () => Promise.resolve();

function clienteFalso() {
  return {
    send: vi.fn(() => Promise.resolve({ messageId: 'msg_1' })),
  };
}

describe('ColasVercel: no acepta trabajos que nadie entregaría', () => {
  it('registrarProcesador falla mientras el tema no tenga ruta de entrega', () => {
    const colas = new ColasVercel(entorno);
    expect(() => {
      colas.registrarProcesador('correo-envio', nada);
    }).toThrow(/«correo-envio» no tiene ruta de entrega en Vercel/);
  });

  it('encolar falla sin enviar nada mientras el tema no tenga ruta de entrega', async () => {
    const cliente = clienteFalso();
    const colas = new ColasVercel(entorno, new Set(), cliente);
    await expect(colas.encolar('correo-envio', {})).rejects.toThrow(/no tiene ruta de entrega/);
    expect(cliente.send).not.toHaveBeenCalled();
  });

  it('con ruta de entrega encola, y rechaza un segundo procesador del mismo tema', async () => {
    const cliente = clienteFalso();
    const colas = new ColasVercel(entorno, new Set(['correo-envio']), cliente);
    colas.registrarProcesador('correo-envio', nada);
    expect(() => {
      colas.registrarProcesador('correo-envio', nada);
    }).toThrow(/Ya hay un procesador registrado para el tema «correo-envio»/);
    const r = await colas.encolar('correo-envio', { n: 1 }, { claveIdempotencia: 'lote-1' });
    expect(r).toEqual({ id: 'msg_1' });
    expect(cliente.send).toHaveBeenCalledWith(
      'correo-envio',
      { n: 1 },
      { idempotencyKey: 'lote-1' },
    );
  });
});

describe('ColasVercel: entrega al procesador del tema (#141)', () => {
  it('procesar llama al procesador registrado con la carga y los metadatos', async () => {
    const colas = new ColasVercel(entorno, new Set(['correo-envio']), clienteFalso());
    const procesador = vi.fn(() => Promise.resolve());
    colas.registrarProcesador('correo-envio', procesador);
    const meta = { id: 'msg_9', tema: 'correo-envio', intento: 2 };
    await colas.procesar('correo-envio', { dni: '45392423' }, meta);
    expect(procesador).toHaveBeenCalledWith({ dni: '45392423' }, meta);
    expect(colas.temasRegistrados()).toEqual(['correo-envio']);
  });

  it('procesar falla si nadie registró el tema: Vercel reintenta la entrega', async () => {
    const colas = new ColasVercel(entorno, new Set(['correo-envio']), clienteFalso());
    await expect(
      colas.procesar('correo-envio', {}, { id: 'm', tema: 'correo-envio', intento: 1 }),
    ).rejects.toThrow(/No hay procesador registrado para el tema «correo-envio»/);
  });

  it('las tareas periódicas las dispara la plataforma (schedules de vercel.json)', () => {
    expect(new ColasVercel(entorno, new Set(), clienteFalso()).tareasPeriodicasEnPlataforma).toBe(
      true,
    );
  });

  it('pasa el retraso y no envía claves vacías', async () => {
    const cliente = clienteFalso();
    const colas = new ColasVercel(entorno, new Set(['correo-envio']), cliente);
    await colas.encolar('correo-envio', { n: 2 }, { retrasoSegundos: 30 });
    expect(cliente.send).toHaveBeenCalledWith('correo-envio', { n: 2 }, { delaySeconds: 30 });
  });
});
