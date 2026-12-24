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
    expect(interno.enviados[0]?.asunto).toBe(
      '[PRUEBAS → t***@andina.test] Tu código de verificación',
    );
    expect(interno.enviados[0]?.asunto).not.toContain('trabajador@');
  });

  it('CorreoDestinoPruebas enmascara cada destinatario del asunto', async () => {
    const interno = new CorreoLocal(directorioTemporal('correo'));
    const correo = new CorreoDestinoPruebas(interno, 'pruebas@novit.test');
    await correo.enviar({ ...mensaje, para: ['juan.quispe@empresa.pe', 'r@andina.test'] });
    expect(interno.enviados[0]?.asunto).toBe(
      '[PRUEBAS → j***@empresa.pe, r***@andina.test] Tu código de verificación',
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

  it('la fábrica redirige a CORREO_PRUEBAS fuera de producción', () => {
    const servicio = crearServicioCorreo(
      configuracionDePrueba({ CORREO_PRUEBAS: 'pruebas@novit.test' }),
    );
    expect(servicio).toBeInstanceOf(CorreoDestinoPruebas);
  });

  it('la fábrica exige CORREO_PRUEBAS para un proveedor real fuera de producción', () => {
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

  describe('destinatario según APP_ENTORNO (decisión del issue #2)', () => {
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

    it.each(['local', 'pruebas'])('%s: solo llega a CORREO_PRUEBAS', async (entorno) => {
      const red = interceptarRed();
      const correo = crearServicioCorreo(
        configuracionDePrueba({
          ...resend,
          APP_ENTORNO: entorno,
          CORREO_PRUEBAS: 'pruebas@novit.test',
        }),
      );
      await correo.enviar({ ...mensaje, para: ['uno@andina.test', 'dos@andina.test'] });
      expect(red).toHaveBeenCalledTimes(1);
      expect(destinatarios(red)).toEqual(['pruebas@novit.test']);
    });

    it.each([
      ['pruebas', { APP_ENTORNO: 'pruebas' }, resend.CORREO_REMITENTE],
      ['produccion', produccion, 'Portal <no-responder@portal.test>'],
    ])('%s: remitente del mensaje (RN-NOT-06)', async (_entorno, ambiente, esperado) => {
      const red = interceptarRed();
      const correo = crearServicioCorreo(
        configuracionDePrueba({ ...resend, ...ambiente, CORREO_PRUEBAS: 'pruebas@novit.test' }),
      );
      await correo.enviar({ ...mensaje, de: 'Portal <no-responder@portal.test>' });
      expect(enviado(red).from).toBe(esperado);
    });

    it('pruebas: un proveedor real sin CORREO_PRUEBAS no arranca', () => {
      expect(() =>
        crearServicioCorreo(configuracionDePrueba({ ...resend, APP_ENTORNO: 'pruebas' })),
      ).toThrow(/APP_ENTORNO=pruebas.*exige CORREO_PRUEBAS/);
    });

    it('produccion: llega al destinatario real aunque CORREO_PRUEBAS esté definido', async () => {
      const red = interceptarRed();
      const correo = crearServicioCorreo(
        configuracionDePrueba({ ...resend, ...produccion, CORREO_PRUEBAS: 'pruebas@novit.test' }),
      );
      await correo.enviar(mensaje);
      expect(destinatarios(red)).toEqual(mensaje.para);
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
