import { describe, expect, it, vi } from 'vitest';
import { CaptchaDePrueba, CaptchaTurnstile, TOKEN_CAPTCHA_PRUEBA } from './captcha.js';
import { turnoLeads } from './limite-leads.js';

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

  it('RN-LEA-01 / CP-LEA-08 (#358): turnoLeads admite hasta 5 en la hora y da el Retry-After del más antiguo', () => {
    const diez = new Date('2026-12-16T15:00:00Z');
    const minutos = (m: number) => new Date(diez.getTime() + m * 60_000);
    expect(turnoLeads(0, null, diez)).toEqual({ admitida: true });
    expect(turnoLeads(4, diez, minutos(10))).toEqual({ admitida: true });
    // El primero se liberará a los 60 minutos de su envío: a los 10 faltan 50.
    expect(turnoLeads(5, diez, minutos(10))).toEqual({ admitida: false, esperaSegundos: 50 * 60 });
    expect(turnoLeads(7, diez, minutos(59.999))).toEqual({ admitida: false, esperaSegundos: 1 });
  });
});
