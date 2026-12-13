import { describe, expect, it } from 'vitest';
import { cargarConfiguracion } from '../configuracion/configuracion.js';
import { CifradoSecretos, crearCifradoSecretos, ErrorDescifrado } from './cifrado-secretos.js';
import {
  dosPasosEsReciente,
  enmascararSecretos,
  MASCARA_SECRETO,
  VIGENCIA_2FA_REVELAR_MS,
} from './secretos-visibles.js';

const CLAVE = Buffer.alloc(32, 3).toString('base64');

describe('Cifrado de secretos en reposo (RN-INT-02, #61)', () => {
  const cifrado = CifradoSecretos.desdeClave(CLAVE);

  it('RN-INT-02: el secreto cifrado no contiene el texto en claro y se recupera con la misma clave', () => {
    const secreto = 're_prueba_1234567890';
    const guardado = cifrado.cifrar(secreto, 'integracion:correo');
    expect(guardado.toString('latin1')).not.toContain(secreto);
    expect(cifrado.descifrar(guardado, 'integracion:correo').toString('utf8')).toBe(secreto);
    // Cada cifrado usa un IV nuevo.
    expect(cifrado.cifrar(secreto, 'integracion:correo').equals(guardado)).toBe(false);
  });

  it('RN-INT-02: otra clave, otro contexto o un byte alterado no descifran', () => {
    const guardado = cifrado.cifrarJson({ api_key: 'clave' }, 'integracion:correo');
    const otra = CifradoSecretos.desdeClave(Buffer.alloc(32, 4).toString('base64'));
    expect(() => otra.descifrar(guardado, 'integracion:correo')).toThrow(ErrorDescifrado);
    expect(() => cifrado.descifrar(guardado, 'integracion:whatsapp')).toThrow(ErrorDescifrado);
    const alterado = Buffer.from(guardado);
    alterado[alterado.length - 1] = (alterado.at(-1) ?? 0) ^ 1;
    expect(() => cifrado.descifrar(alterado, 'integracion:correo')).toThrow(ErrorDescifrado);
    expect(() => cifrado.descifrar(Buffer.from([1, 2, 3]), 'integracion:correo')).toThrow(
      ErrorDescifrado,
    );
    expect(cifrado.descifrarJson(guardado, 'integracion:correo')).toEqual({ api_key: 'clave' });
  });

  it('rechaza una clave que no tiene 32 bytes', () => {
    expect(() => CifradoSecretos.desdeClave('corta')).toThrow(/32 bytes/);
  });

  it('RN-INT-02: fuera de local sin clave no hay cifrado; en local usa una clave temporal', () => {
    expect(crearCifradoSecretos(cargarConfiguracion({}))).toBeInstanceOf(CifradoSecretos);
    expect(crearCifradoSecretos(cargarConfiguracion({ APP_ENTORNO: 'pruebas' }))).toBeNull();
    expect(
      crearCifradoSecretos(
        cargarConfiguracion({ APP_ENTORNO: 'pruebas', SECRETOS_CLAVE_CIFRADO: CLAVE }),
      ),
    ).toBeInstanceOf(CifradoSecretos);
  });
});

describe('Credenciales enmascaradas y 2FA reciente (RN-SEG-11)', () => {
  it('RN-SEG-11: las credenciales se muestran enmascaradas (••••)', () => {
    expect(MASCARA_SECRETO).toBe('••••');
    expect(enmascararSecretos({ api_key: 're_123456', token: '', webhook: null })).toEqual({
      api_key: '••••',
      token: null,
      webhook: null,
    });
  });

  it('RN-SEG-11 (CP-INT-01): un 2FA de hace 30 minutos no basta para «Mostrar»; uno de hace menos de 10, sí', () => {
    const ahora = new Date('2026-12-12T15:00:00Z');
    const hace = (ms: number) => new Date(ahora.getTime() - ms);
    expect(dosPasosEsReciente(hace(30 * 60 * 1000), ahora)).toBe(false);
    expect(dosPasosEsReciente(hace(VIGENCIA_2FA_REVELAR_MS), ahora)).toBe(false);
    expect(dosPasosEsReciente(hace(VIGENCIA_2FA_REVELAR_MS - 1), ahora)).toBe(true);
    expect(dosPasosEsReciente(hace(0).toISOString(), ahora)).toBe(true);
    expect(dosPasosEsReciente(null, ahora)).toBe(false);
    expect(dosPasosEsReciente('no-es-fecha', ahora)).toBe(false);
    expect(dosPasosEsReciente(hace(-1000), ahora)).toBe(false);
  });
});
