import { describe, expect, it } from 'vitest';
import { cargarConfiguracion } from '../configuracion/configuracion.js';
import { hashCodigo } from './criptografia.js';
import { crearSecretosAcceso, derivarClaveCodigos } from './secretos.js';

const JWT = 'secreto-jwt-de-prueba-con-32-caracteres-o-mas';

describe('B5 (#143): clave propia de los códigos 2FA (RN-SEG-05)', () => {
  it('la clave de los códigos se deriva del secreto de los JWT, pero es otra', () => {
    const secretos = crearSecretosAcceso(
      cargarConfiguracion({
        APP_ENTORNO: 'local',
        JWT_SECRETO: JWT,
        TOTP_CLAVE_CIFRADO: 'clave-totp-de-prueba-con-32-caracteres-o-mas',
      }),
    );
    expect(secretos.jwt).toBe(JWT);
    expect(secretos.codigos).not.toBe(secretos.jwt);
    expect(secretos.codigos).toBe(derivarClaveCodigos(JWT));
    expect(secretos.codigos).toMatch(/^[0-9a-f]{64}$/);
  });

  it('un hash de código calculado con la clave de los JWT no sirve', () => {
    const clave = derivarClaveCodigos(JWT);
    expect(hashCodigo(clave, 'desafio', '123456')).not.toBe(hashCodigo(JWT, 'desafio', '123456'));
    expect(derivarClaveCodigos('otro-secreto-jwt-de-32-caracteres-o-mas')).not.toBe(clave);
  });
});
