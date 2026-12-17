import { describe, expect, it, vi } from 'vitest';
import { requestIdActual } from '../../comun/contexto-solicitud.js';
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
    const colas = new ColasVercel(entorno, new Map(), cliente);
    await expect(colas.encolar('correo-envio', {})).rejects.toThrow(/no tiene ruta de entrega/);
    expect(cliente.send).not.toHaveBeenCalled();
  });

  it('con ruta de entrega encola, y rechaza un segundo procesador del mismo tema', async () => {
    const cliente = clienteFalso();
    const colas = new ColasVercel(
      entorno,
      new Map([['correo-envio', 'r60-correo-envio']]),
      cliente,
    );
    colas.registrarProcesador('correo-envio', nada);
    expect(() => {
      colas.registrarProcesador('correo-envio', nada);
    }).toThrow(/Ya hay un procesador registrado para el tema «correo-envio»/);
    const r = await colas.encolar('correo-envio', { n: 1 }, { claveIdempotencia: 'lote-1' });
    expect(r).toEqual({ id: 'msg_1' });
    // T-36 (#266): en Vercel se publica con el nombre físico, el que cubre el comodín del perfil.
    expect(cliente.send).toHaveBeenCalledWith(
      'r60-correo-envio',
      { n: 1 },
      { idempotencyKey: 'lote-1' },
    );
  });
});

describe('ColasVercel: entrega al procesador del tema (#141)', () => {
  it('procesar llama al procesador registrado con la carga y los metadatos', async () => {
    const colas = new ColasVercel(
      entorno,
      new Map([['correo-envio', 'r60-correo-envio']]),
      clienteFalso(),
    );
    const procesador = vi.fn(() => Promise.resolve());
    colas.registrarProcesador('correo-envio', procesador);
    const meta = { id: 'msg_9', tema: 'correo-envio', intento: 2 };
    await colas.procesar('correo-envio', { dni: '45392423' }, meta);
    expect(procesador).toHaveBeenCalledWith({ dni: '45392423' }, meta);
    expect(colas.temasRegistrados()).toEqual(['correo-envio']);
  });

  it('procesar falla si nadie registró el tema: Vercel reintenta la entrega', async () => {
    const colas = new ColasVercel(
      entorno,
      new Map([['correo-envio', 'r60-correo-envio']]),
      clienteFalso(),
    );
    await expect(
      colas.procesar('correo-envio', {}, { id: 'm', tema: 'correo-envio', intento: 1 }),
    ).rejects.toThrow(/No hay procesador registrado para el tema «correo-envio»/);
  });

  it('las tareas periódicas las dispara la plataforma (schedules de vercel.json)', () => {
    expect(new ColasVercel(entorno, new Map(), clienteFalso()).tareasPeriodicasEnPlataforma).toBe(
      true,
    );
  });

  it('pasa el retraso y no envía claves vacías', async () => {
    const cliente = clienteFalso();
    const colas = new ColasVercel(
      entorno,
      new Map([['correo-envio', 'r60-correo-envio']]),
      cliente,
    );
    await colas.encolar('correo-envio', { n: 2 }, { retrasoSegundos: 30 });
    expect(cliente.send).toHaveBeenCalledWith('r60-correo-envio', { n: 2 }, { delaySeconds: 30 });
  });
});

describe('ColasVercel: nombre lógico y nombre físico (T-36 #266)', () => {
  it('con las rutas reales, cada tema se publica como <perfil>-<tema>', async () => {
    const cliente = clienteFalso();
    const colas = new ColasVercel(entorno, undefined, cliente);
    await colas.encolar('banco-importacion', { id: 'i1' });
    await colas.encolar('usuarios-importacion', { id: 'i2' });
    await colas.encolar('certificados-vencimientos', {});
    expect(cliente.send.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      'r60-banco-importacion',
      'r120-usuarios-importacion',
      'r300-certificados-vencimientos',
    ]);
  });

  it('el procesador se registra y se llama con el nombre lógico', async () => {
    const colas = new ColasVercel(entorno, undefined, clienteFalso());
    const procesador = vi.fn(() => Promise.resolve());
    colas.registrarProcesador('banco-importacion', procesador);
    expect(colas.temasRegistrados()).toEqual(['banco-importacion']);
    await colas.procesar(
      'banco-importacion',
      {},
      { id: 'm', tema: 'banco-importacion', intento: 1 },
    );
    expect(procesador).toHaveBeenCalledTimes(1);
  });
});

describe('ColasVercel: mensajes que agotan sus reintentos (T-61 #380)', () => {
  function colasConObservador() {
    const colas = new ColasVercel(
      entorno,
      new Map([['banco-importacion', 'r60-banco-importacion']]),
      clienteFalso(),
    );
    const agotado = vi.fn(() => Promise.resolve());
    colas.observar({ agotado });
    return { colas, agotado };
  }

  it('avisa solo en la última entrega del perfil (r60: 5) y deja que Vercel la descarte', async () => {
    const { colas, agotado } = colasConObservador();
    let requestId: string | undefined;
    colas.registrarProcesador('banco-importacion', () => {
      requestId = requestIdActual();
      return Promise.reject(new Error('falla'));
    });
    const meta = (intento: number) => ({ id: 'msg_7', tema: 'banco-importacion', intento });
    await expect(colas.procesar('banco-importacion', {}, meta(4))).rejects.toThrow('falla');
    expect(agotado).not.toHaveBeenCalled();
    await expect(colas.procesar('banco-importacion', {}, meta(5))).rejects.toThrow('falla');
    expect(agotado).toHaveBeenCalledWith({ ...meta(5), entregasMaximas: 5 }, expect.any(Error));
    // Los registros del trabajo llevan su id como request_id.
    expect(requestId).toBe('trabajo-msg_7');
  });

  it('una entrega correcta no avisa', async () => {
    const { colas, agotado } = colasConObservador();
    colas.registrarProcesador('banco-importacion', nada);
    await colas.procesar(
      'banco-importacion',
      {},
      { id: 'm', tema: 'banco-importacion', intento: 5 },
    );
    expect(agotado).not.toHaveBeenCalled();
  });
});
