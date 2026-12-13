import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CifradoSecretos } from '../seguridad/cifrado-secretos.js';
import {
  abrirEstado,
  desafioPkce,
  leerCookie,
  nuevoEstado,
  sellarEstado,
  VIGENCIA_ESTADO_SSO_MS,
} from './estado-sso.js';

const cifrado = CifradoSecretos.desdeClave(Buffer.alloc(32, 9).toString('base64'));

describe('Estado del ingreso con SSO (RN-SEG-10)', () => {
  it('el estado viaja cifrado y se abre solo para el mismo proveedor y antes de 10 minutos', () => {
    const ahora = Date.UTC(2026, 11, 12, 15);
    const estado = nuevoEstado('microsoft', ahora);
    const sello = sellarEstado(cifrado, estado);
    expect(sello).not.toContain(estado.state);
    expect(abrirEstado(cifrado, sello, 'microsoft', ahora + 1000)).toEqual(estado);
    expect(abrirEstado(cifrado, sello, 'google', ahora + 1000)).toBeNull();
    expect(abrirEstado(cifrado, sello, 'microsoft', ahora + VIGENCIA_ESTADO_SSO_MS)).toBeNull();
  });

  it('una cookie alterada, de otra clave o vacía no sirve', () => {
    const sello = sellarEstado(cifrado, nuevoEstado('google'));
    const otra = CifradoSecretos.desdeClave(Buffer.alloc(32, 8).toString('base64'));
    expect(abrirEstado(otra, sello, 'google')).toBeNull();
    expect(abrirEstado(cifrado, `${sello.slice(0, -2)}AA`, 'google')).toBeNull();
    expect(abrirEstado(cifrado, '', 'google')).toBeNull();
    expect(abrirEstado(cifrado, undefined, 'google')).toBeNull();
    const incompleto = cifrado.cifrarJson({ proveedor: 'google' }, 'sso:estado');
    expect(abrirEstado(cifrado, incompleto.toString('base64url'), 'google')).toBeNull();
  });

  it('cada estado es distinto y el desafío PKCE es S256', () => {
    const a = nuevoEstado('google');
    const b = nuevoEstado('google');
    expect(a.state).not.toBe(b.state);
    expect(a.nonce).not.toBe(a.state);
    expect(desafioPkce(a.verificador)).toBe(
      createHash('sha256').update(a.verificador).digest('base64url'),
    );
  });

  it('lee la cookie del encabezado', () => {
    expect(leerCookie('a=1; novit_sso=x%3Dy; b=2', 'novit_sso')).toBe('x=y');
    expect(leerCookie('a=1', 'novit_sso')).toBeUndefined();
    expect(leerCookie(undefined, 'novit_sso')).toBeUndefined();
  });
});
