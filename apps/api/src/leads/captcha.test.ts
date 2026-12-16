import { describe, expect, it, vi } from 'vitest';
import { LimitePorIp } from '../comun/limite-por-ip.js';
import { CaptchaDePrueba, CaptchaTurnstile, TOKEN_CAPTCHA_PRUEBA } from './captcha.js';

describe('HU-S03 · captcha del formulario de leads (RN-LEA-01, CP-LEA-08)', () => {
  it('CP-LEA-08: el captcha de prueba acepta solo su token', async () => {
    const c = new CaptchaDePrueba();
    expect(await c.verificar(TOKEN_CAPTCHA_PRUEBA)).toBe(true);
    expect(await c.verificar('')).toBe(false);
    expect(await c.verificar('otro')).toBe(false);
  });

  it('RN-LEA-01: Turnstile sin clave rechaza sin llamar al servicio', async () => {
    const pedir = vi.fn<typeof fetch>();
    expect(await new CaptchaTurnstile(undefined, pedir).verificar('x', null)).toBe(false);
    expect(pedir).not.toHaveBeenCalled();
  });

  it('RN-LEA-01: Turnstile envía la clave, la respuesta y la IP, y acepta solo success=true', async () => {
    const pedir = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 })),
    );
    const c = new CaptchaTurnstile('clave-de-prueba', pedir);
    expect(await c.verificar('respuesta', '10.0.0.1')).toBe(true);
    const cuerpo = pedir.mock.calls[0]?.[1]?.body as URLSearchParams;
    expect(cuerpo.get('secret')).toBe('clave-de-prueba');
    expect(cuerpo.get('response')).toBe('respuesta');
    expect(cuerpo.get('remoteip')).toBe('10.0.0.1');

    pedir.mockResolvedValueOnce(new Response(JSON.stringify({ success: false }), { status: 200 }));
    expect(await c.verificar('respuesta', null)).toBe(false);
    pedir.mockResolvedValueOnce(new Response('error', { status: 500 }));
    expect(await c.verificar('respuesta', null)).toBe(false);
    pedir.mockRejectedValueOnce(new Error('sin red'));
    expect(await c.verificar('respuesta', null)).toBe(false);
  });

  it('CP-LEA-08: disponible() consulta sin gastar el cupo; registrar() lo gasta', () => {
    let ahora = 0;
    const limite = new LimitePorIp(2, 60_000, () => ahora);
    expect(limite.disponible('ip')).toEqual({ admitida: true });
    expect(limite.disponible('ip')).toEqual({ admitida: true });
    limite.registrar('ip');
    ahora = 10_000;
    limite.registrar('ip');
    expect(limite.disponible('ip')).toEqual({ admitida: false, esperaSegundos: 50 });
    ahora = 60_001;
    expect(limite.disponible('ip')).toEqual({ admitida: true });
  });
});
