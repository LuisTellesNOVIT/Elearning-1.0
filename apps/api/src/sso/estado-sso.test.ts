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
    const estado = nuevoEstado('microsoft', null, ahora);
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
    const alterado = `${sello.slice(0, -2)}${sello.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(alterado).not.toBe(sello);
    expect(abrirEstado(cifrado, alterado, 'google')).toBeNull();
    expect(abrirEstado(cifrado, '', 'google')).toBeNull();
    expect(abrirEstado(cifrado, undefined, 'google')).toBeNull();
    const incompleto = cifrado.cifrarJson({ proveedor: 'google' }, 'sso:estado');
    expect(abrirEstado(cifrado, incompleto.toString('base64url'), 'google')).toBeNull();
  });

  it('#139 · decisiones #4 y #116: la empresa elegida en el selector viaja en el estado sellado', () => {
    const empresa = '7d1c1f0e-1b2a-4c3d-8e9f-0a1b2c3d4e5f';
    const estado = nuevoEstado('google', empresa);
    const sello = sellarEstado(cifrado, estado);
    expect(sello).not.toContain(empresa);
    expect(abrirEstado(cifrado, sello, 'google')?.empresa_id).toBe(empresa);
    expect(
      abrirEstado(cifrado, sellarEstado(cifrado, nuevoEstado('google')), 'google'),
    ).toMatchObject({ empresa_id: null });
    const alterado = cifrado.cifrarJson({ ...estado, empresa_id: 7 }, 'sso:estado');
    expect(abrirEstado(cifrado, alterado.toString('base64url'), 'google')).toBeNull();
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
