import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../../../pruebas/api-falsa';
import { enlaceWhatsapp, PestanaKit } from './pantalla-activacion';

afterEach(() => {
  vi.unstubAllGlobals();
});

const MENSAJE =
  '👷 ¡Atención equipo de Constructora Andina!\n1️⃣ Entra aquí: https://escuela.test/a/andina\n¿Dudas? Escribe a ayuda.escuela@fesegurosperu.com';

describe('Kit de arranque · «Abrir en WhatsApp» (T-78 #423, RN-ACT-16, P-116 #215)', () => {
  it('RN-ACT-16 · el enlace wa.me lleva el mensaje completo codificado y sin número de destino', () => {
    const url = new URL(enlaceWhatsapp(MENSAJE));
    expect(url.origin).toBe('https://wa.me');
    expect(url.pathname).toBe('/');
    expect(url.searchParams.get('text')).toBe(MENSAJE);
  });

  it('CP-ACT-16 · el botón abre el WhatsApp del propio admin y no llama a la API para enviar', async () => {
    const espia = apiConError(403, {
      '/activacion/kit': {
        empresa: 'Constructora Andina S.A.C.',
        poliza: null,
        enlace: 'https://escuela.test/a/andina',
        mensaje: MENSAJE,
        qr_svg: '<svg></svg>',
        trabajadores: 3,
      },
    });
    render(<PestanaKit empresa={null} soloLectura={false} avisar={() => undefined} />);
    const enlace = await screen.findByRole('link', { name: 'Abrir en WhatsApp' });
    expect(enlace.getAttribute('href')).toBe(enlaceWhatsapp(MENSAJE));
    expect(enlace.getAttribute('target')).toBe('_blank');
    expect(enlace.getAttribute('rel')).toContain('noopener');
    expect(screen.getByRole('button', { name: 'Copiar mensaje' })).toBeTruthy();
    // Fuera de la sesión (POST /auth/refresh), solo se pidió el kit: nada se envía por WhatsApp.
    const llamadas = espia.mock.calls
      .map(([u, o]): [string, string] => [
        String(u),
        (o as RequestInit | undefined)?.method ?? 'GET',
      ])
      .filter(([u]) => !u.startsWith('/v1/auth/'));
    expect(llamadas).toEqual([['/v1/activacion/kit', 'GET']]);
  });
});
