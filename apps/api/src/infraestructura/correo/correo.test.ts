import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configuracionDePrueba, directorioTemporal } from '../../../test/utilidades.js';
import { crearServicioCorreo } from '../fabricas.js';
import { CorreoDestinoPruebas, enmascararCorreo } from './correo-destino-pruebas.js';
import { CorreoLocal } from './correo-local.js';
import { CorreoResend } from './correo-resend.js';

const mensaje = {
  para: ['trabajador@andina.test'],
  asunto: 'Tu código de verificación',
  texto: 'Tu código es 123456.',
};

describe('Correo', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('CorreoLocal guarda el mensaje en disco y no usa la red', async () => {
    const red = vi.spyOn(globalThis, 'fetch');
    const directorio = directorioTemporal('correo');
    const correo = new CorreoLocal(directorio);
    const { id } = await correo.enviar(mensaje);
    expect(red).not.toHaveBeenCalled();
    const archivos = readdirSync(directorio);
    expect(archivos).toEqual([`${id}.json`]);
    const guardado = JSON.parse(
      readFileSync(join(directorio, `${id}.json`), 'utf8'),
    ) as typeof mensaje;
    expect(guardado.asunto).toBe(mensaje.asunto);
    expect(correo.enviados).toHaveLength(1);
  });

  it('valida destinatarios, asunto y contenido', async () => {
    const correo = new CorreoLocal(directorioTemporal('correo'));
    await expect(correo.enviar({ ...mensaje, para: [] })).rejects.toThrow(
      /al menos un destinatario/,
    );
    await expect(correo.enviar({ ...mensaje, para: ['malo'] })).rejects.toThrow(/inválido/);
    await expect(correo.enviar({ ...mensaje, asunto: ' ' })).rejects.toThrow(/asunto/);
    await expect(correo.enviar({ para: mensaje.para, asunto: 'x' })).rejects.toThrow(/contenido/);
  });

  it('CorreoDestinoPruebas redirige todo al buzón de pruebas con el destinatario enmascarado', async () => {
    const interno = new CorreoLocal(directorioTemporal('correo'));
    const correo = new CorreoDestinoPruebas(interno, 'pruebas@novit.test');
    await correo.enviar(mensaje);
    expect(interno.enviados[0]?.para).toEqual(['pruebas@novit.test']);
    // T-150 (#585): el asunto se ve igual que en producción; el destinatario va al final.
    expect(interno.enviados[0]?.asunto).toBe(mensaje.asunto);
    expect(interno.enviados[0]?.texto).toBe(
      `${mensaje.texto}\n\nCorreo de prueba. En producción le llega a t***@andina.test.`,
    );
    expect(interno.enviados[0]?.texto).not.toContain('trabajador@');
  });

  it('CorreoDestinoPruebas enmascara cada destinatario y pone la nota al final del HTML', async () => {
    const interno = new CorreoLocal(directorioTemporal('correo'));
    const correo = new CorreoDestinoPruebas(interno, 'pruebas@novit.test');
    await correo.enviar({
      ...mensaje,
      html: '<html><body><p>Hola</p></body></html>',
      para: ['juan.quispe@empresa.pe', 'r@andina.test'],
    });
    expect(interno.enviados[0]?.html).toMatch(
      /^<html><body><p>Hola<\/p><p style="[^"]+">Correo de prueba\. En producción le llega a j\*\*\*@empresa\.pe, r\*\*\*@andina\.test\.<\/p><\/body><\/html>$/,
    );
  });

  it.each([
    ['juan.quispe@empresa.pe', 'j***@empresa.pe'],
    ['a@b.pe', 'a***@b.pe'],
    ['maria@correo.sub.empresa.com.pe', 'm***@correo.sub.empresa.com.pe'],
  ])('enmascararCorreo(%s) = %s', (correo, esperado) => {
    expect(enmascararCorreo(correo)).toBe(esperado);
  });

  it('CorreoResend arma la petición según la referencia de la API', async () => {
    const fetchFalso = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 })),
    );
    const correo = new CorreoResend('re_prueba', 'Escuela <no-responder@novit.test>', fetchFalso);
    expect(await correo.enviar(mensaje)).toEqual({ id: 'msg_1' });
    const [url, init] = fetchFalso.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer re_prueba');
    expect(JSON.parse(init?.body as string)).toEqual({
      from: 'Escuela <no-responder@novit.test>',
      to: mensaje.para,
      subject: mensaje.asunto,
      text: mensaje.texto,
    });
  });

  it('CorreoResend falla de forma explícita si el proveedor rechaza el envío', async () => {
    const fetchFalso = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('{"message":"invalid"}', { status: 422 })),
    );
    const correo = new CorreoResend('re_prueba', 'Escuela <no-responder@novit.test>', fetchFalso);
    await expect(correo.enviar(mensaje)).rejects.toThrow(/rechazó el envío \(HTTP 422\)/);
  });

  it('RN-NOT-10: la fábrica redirige a CORREO_PRUEBAS sin configuración guardada', async () => {
    const directorio = directorioTemporal('correo');
    const servicio = crearServicioCorreo(
      configuracionDePrueba({
        CORREO_PRUEBAS: 'pruebas@novit.test',
        CORREO_LOCAL_DIRECTORIO: directorio,
      }),
    );
    const { id } = await servicio.enviar(mensaje);
    const guardado = JSON.parse(
      readFileSync(join(directorio, `${id}.json`), 'utf8'),
    ) as typeof mensaje;
    expect(guardado.para).toEqual(['pruebas@novit.test']);
  });

  it('la fábrica exige CORREO_PRUEBAS para un proveedor real', () => {
    expect(() =>
      crearServicioCorreo(
        configuracionDePrueba({
          CORREO_DRIVER: 'resend',
          RESEND_API_KEY: 're_prueba',
          CORREO_REMITENTE: 'Escuela <no-responder@novit.test>',
        }),
      ),
    ).toThrow(/exige CORREO_PRUEBAS/);
  });

  describe('RN-NOT-10: modo de pruebas (#562, decisión del issue #2)', () => {
    const resend = {
      CORREO_DRIVER: 'resend',
      RESEND_API_KEY: 're_prueba',
      CORREO_REMITENTE: 'Escuela <no-responder@novit.test>',
    };
    // En producción ningún servicio puede ser local.
    const produccion = { APP_ENTORNO: 'produccion', COLAS_DRIVER: 'vercel', ARCHIVOS_DRIVER: 's3' };

    function interceptarRed() {
      return vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(() => Promise.resolve(new Response('{"id":"msg_1"}')));
    }

    function enviado(red: ReturnType<typeof interceptarRed>): { to: unknown; from: unknown } {
      return JSON.parse(red.mock.calls[0]?.[1]?.body as string) as { to: unknown; from: unknown };
    }

    function destinatarios(red: ReturnType<typeof interceptarRed>): unknown {
      return enviado(red).to;
    }

    const APAGADO = { modo_pruebas: false };
    const VERIFICADO = { CORREO_DOMINIO_VERIFICADO: '1' };

    it.each([
      ['local', { APP_ENTORNO: 'local' }],
      ['pruebas', { APP_ENTORNO: 'pruebas' }],
      ['produccion', produccion],
    ])('%s: sin configuración solo llega a CORREO_PRUEBAS', async (_entorno, ambiente) => {
      const red = interceptarRed();
      const correo = crearServicioCorreo(
        configuracionDePrueba({
          ...resend,
          ...ambiente,
          CORREO_PRUEBAS: 'pruebas@novit.test',
        }),
      );
      await correo.enviar({ ...mensaje, para: ['uno@andina.test', 'dos@andina.test'] });
      expect(red).toHaveBeenCalledTimes(1);
      expect(destinatarios(red)).toEqual(['pruebas@novit.test']);
    });

    const LEER = (config: unknown) => () => Promise.resolve(config);

    it.each<[string, Record<string, string>, () => Promise<unknown>]>([
      ['no hay fila', VERIFICADO, LEER(null)],
      ['falta el valor', VERIFICADO, LEER({ dominio: 'novit.test' })],
      ['el valor no es booleano', VERIFICADO, LEER({ modo_pruebas: 'false' })],
      ['la configuración es una lista', VERIFICADO, LEER([])],
      ['no se puede leer', VERIFICADO, () => Promise.reject(new Error('base caída'))],
      ['el dominio no está verificado', {}, LEER(APAGADO)],
    ])('RN-NOT-10: en producción sigue encendido si %s', async (_caso, entorno, leer) => {
      const red = interceptarRed();
      const correo = crearServicioCorreo(
        configuracionDePrueba({
          ...resend,
          ...produccion,
          ...entorno,
          CORREO_PRUEBAS: 'pruebas@novit.test',
        }),
        leer,
      );
      await correo.enviar({ ...mensaje, de: 'Portal <no-responder@portal.test>' });
      expect(destinatarios(red)).toEqual(['pruebas@novit.test']);
      // T-134: en pruebas, el remitente es CORREO_REMITENTE.
      expect(enviado(red).from).toBe(resend.CORREO_REMITENTE);
    });

    it('RN-NOT-10: va al buzón que guardó NOVIT; uno mal escrito no se usa', async () => {
      const red = interceptarRed();
      const config = configuracionDePrueba({ ...resend, CORREO_PRUEBAS: 'pruebas@novit.test' });
      await crearServicioCorreo(config, LEER({ correo_pruebas: 'buzon@novit.test' })).enviar(
        mensaje,
      );
      expect(destinatarios(red)).toEqual(['buzon@novit.test']);
      red.mockClear();
      await crearServicioCorreo(config, LEER({ correo_pruebas: 'buzon' })).enviar(mensaje);
      expect(destinatarios(red)).toEqual(['pruebas@novit.test']);
    });

    it('pruebas: un proveedor real sin CORREO_PRUEBAS no arranca', () => {
      expect(() =>
        crearServicioCorreo(configuracionDePrueba({ ...resend, APP_ENTORNO: 'pruebas' })),
      ).toThrow(/APP_ENTORNO=pruebas.*exige CORREO_PRUEBAS/);
    });

    it('RN-NOT-10, RN-NOT-06: apagado con el dominio verificado, llega al destinatario y sale del remitente del mensaje', async () => {
      const red = interceptarRed();
      const correo = crearServicioCorreo(
        configuracionDePrueba({
          ...resend,
          ...produccion,
          ...VERIFICADO,
          CORREO_PRUEBAS: 'pruebas@novit.test',
        }),
        LEER(APAGADO),
      );
      await correo.enviar({ ...mensaje, de: 'Escuela de Prevención <no-responder@novit.pe>' });
      expect(destinatarios(red)).toEqual(mensaje.para);
      expect(enviado(red).from).toBe('Escuela de Prevención <no-responder@novit.pe>');
      expect(JSON.stringify(enviado(red))).not.toContain('PRUEBAS');
    });

    it('RN-NOT-10: el cambio rige desde el siguiente correo', async () => {
      const red = interceptarRed();
      let config: unknown = APAGADO;
      const correo = crearServicioCorreo(
        configuracionDePrueba({ ...resend, ...VERIFICADO, CORREO_PRUEBAS: 'pruebas@novit.test' }),
        () => Promise.resolve(config),
      );
      await correo.enviar(mensaje);
      config = { modo_pruebas: true };
      await correo.enviar(mensaje);
      const a = red.mock.calls.map((c) => (JSON.parse(c[1]?.body as string) as { to: unknown }).to);
      expect(a).toEqual([mensaje.para, ['pruebas@novit.test']]);
    });
  });

  describe('los registros no llevan datos personales', () => {
    it('CorreoLocal registra solo el id, también con el asunto de pruebas', async () => {
      const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const correo = new CorreoDestinoPruebas(
        new CorreoLocal(directorioTemporal('correo')),
        'pruebas@novit.test',
      );
      const { id } = await correo.enviar(mensaje);
      const registrado = JSON.stringify(log.mock.calls);
      expect(registrado).toContain(id);
      expect(registrado).not.toContain('@');
      expect(registrado).not.toContain(mensaje.asunto);
    });

    it('un destinatario inválido se informa por posición, sin la dirección', async () => {
      const correo = new CorreoLocal(directorioTemporal('correo'));
      const error = await correo
        .enviar({ ...mensaje, para: [...mensaje.para, 'trabajador@sin-dominio'] })
        .catch((e: unknown) => String(e));
      expect(error).toMatch(/Destinatario de correo inválido \(posición 2\)/);
      expect(error).not.toContain('trabajador');
    });

    it('CorreoResend no copia la respuesta del proveedor en el error', async () => {
      const fetchFalso = vi.fn<typeof fetch>(() =>
        Promise.resolve(
          new Response('{"message":"trabajador@andina.test bloqueado"}', { status: 403 }),
        ),
      );
      const correo = new CorreoResend('re_prueba', 'no-responder@novit.test', fetchFalso);
      const error = await correo.enviar(mensaje).catch((e: unknown) => String(e));
      expect(error).toContain('HTTP 403');
      expect(error).not.toContain('trabajador');
    });
  });

  it.each([
    ['sin destinatarios', [], /al menos un destinatario/],
    ['con un destinatario mal escrito', ['malo'], /inválido \(posición 1\)/],
  ])(
    'CorreoDestinoPruebas rechaza un mensaje %s antes de redirigir',
    async (_caso, para, motivo) => {
      const interno = new CorreoLocal(directorioTemporal('correo'));
      const correo = new CorreoDestinoPruebas(interno, 'pruebas@novit.test');
      const error = await correo.enviar({ ...mensaje, para }).catch((e: unknown) => String(e));
      expect(error).toMatch(motivo);
      expect(error).not.toContain('malo');
      expect(interno.enviados).toHaveLength(0);
    },
  );
});
