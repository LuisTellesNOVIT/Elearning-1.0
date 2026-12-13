import { describe, expect, it } from 'vitest';
import { dominioDelCorreo, esDominioValido, esProveedorSso, normalizarDominio } from './dominio.js';

describe('Dominio permitido del SSO (RN-SEG-10)', () => {
  it('normaliza el dominio a minúsculas y sin «@»', () => {
    expect(normalizarDominio('  @Andina.PE ')).toBe('andina.pe');
  });

  it.each(['andina.pe', 'planta.andina.com.pe', 'mi-empresa.pe', 'a1.io'])('acepta %s', (d) => {
    expect(esDominioValido(d)).toBe(true);
  });

  it.each([
    '',
    'andina',
    'andina.',
    '.andina.pe',
    '-andina.pe',
    'andina-.pe',
    'andina..pe',
    'and ina.pe',
    'andina.p3',
    'rosa@andina.pe',
    'https://andina.pe',
    `${'a'.repeat(64)}.pe`,
    `${'a.'.repeat(60)}pe`,
  ])('rechaza «%s»', (d) => {
    expect(esDominioValido(d)).toBe(false);
  });

  it('RN-SEG-10: el dominio del correo se compara exacto y sin mayúsculas', () => {
    expect(dominioDelCorreo('Rosa.Quispe@ANDINA.pe')).toBe('andina.pe');
    expect(dominioDelCorreo('jefe@planta.andina.pe')).toBe('planta.andina.pe');
    expect(dominioDelCorreo('sin-arroba')).toBeNull();
    expect(dominioDelCorreo('@andina.pe')).toBeNull();
    expect(dominioDelCorreo('rosa@')).toBeNull();
  });

  it('solo hay proveedores Microsoft y Google (sso_proveedor)', () => {
    expect(esProveedorSso('microsoft')).toBe(true);
    expect(esProveedorSso('google')).toBe(true);
    expect(esProveedorSso('saml')).toBe(false);
    expect(esProveedorSso(undefined)).toBe(false);
  });
});
