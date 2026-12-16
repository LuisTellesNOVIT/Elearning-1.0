import { describe, expect, it } from 'vitest';
import {
  cifrar,
  codigoSeisDigitos,
  codigosFijosActivos,
  codigosRecuperacion,
  codigoTotp,
  descifrar,
  firmarJwt,
  hashArgon2,
  type ReclamosAcceso,
  secretoTotp,
  sha256,
  tokenAleatorio,
  verificarArgon2,
  verificarJwt,
  verificarTotp,
} from './criptografia.js';

const SECRETO = 's'.repeat(40);
const ahora = new Date('2026-12-12T15:00:00Z');
const reclamos: ReclamosAcceso = {
  sub: 'f0000000-0000-4000-8000-000000000001',
  sid: 'f0000000-0000-4000-8000-000000000002',
  empresa_id: null,
  aseguradora_id: null,
  roles: [{ clave: 'trabajador', sede_id: null, aprueba_activacion: false }],
  debe_cambiar_password: false,
  iat: ahora.getTime() / 1000,
  exp: ahora.getTime() / 1000 + 900,
};

describe('Criptografía del acceso (#59)', () => {
  it('RN-SEG-02: la contraseña se guarda con argon2id', async () => {
    const hash = await hashArgon2('Planta2026');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verificarArgon2(hash, 'Planta2026')).toBe(true);
    expect(await verificarArgon2(hash, 'planta2026')).toBe(false);
    expect(await verificarArgon2('no-es-un-hash', 'Planta2026')).toBe(false);
  });

  it('RN-SEG-09: el JWT HS256 se rechaza si venció, si cambia la firma o el algoritmo', () => {
    const token = firmarJwt(SECRETO, reclamos);
    expect(verificarJwt(SECRETO, token, ahora)).toEqual(reclamos);
    expect(verificarJwt(SECRETO, token, new Date(ahora.getTime() + 900_000))).toBeNull();
    expect(verificarJwt('otro'.repeat(10), token, ahora)).toBeNull();
    const [, cuerpo, firma] = token.split('.');
    const ninguno = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    expect(verificarJwt(SECRETO, `${ninguno}.${cuerpo}.${firma}`, ahora)).toBeNull();
    const alterado = Buffer.from(JSON.stringify({ ...reclamos, sub: 'otro' })).toString(
      'base64url',
    );
    expect(verificarJwt(SECRETO, `${token.split('.')[0]}.${alterado}.${firma}`, ahora)).toBeNull();
    expect(verificarJwt(SECRETO, 'basura', ahora)).toBeNull();
  });

  it('RN-SEG-13: tokens de 256 bits en base64url; solo se guarda su SHA-256', () => {
    const token = tokenAleatorio();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sha256(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenAleatorio()).not.toBe(token);
  });

  it('códigos fijos 000000 solo con CODIGOS_FIJOS=1 en local o pruebas (pedido de NOVIT)', () => {
    expect(codigosFijosActivos({ CODIGOS_FIJOS: '1' })).toBe(true);
    expect(codigosFijosActivos({ CODIGOS_FIJOS: '1', APP_ENTORNO: 'pruebas', VERCEL: '1' })).toBe(
      true,
    );
    expect(codigosFijosActivos({ CODIGOS_FIJOS: '1', APP_ENTORNO: 'produccion' })).toBe(false);
    expect(codigosFijosActivos({ CODIGOS_FIJOS: '1', VERCEL: '1' })).toBe(false);
    expect(codigosFijosActivos({ APP_ENTORNO: 'local' })).toBe(false);
    expect(codigosFijosActivos({ CODIGOS_FIJOS: '0', APP_ENTORNO: 'local' })).toBe(false);
  });

  it('RN-SEG-05: el código 2FA tiene 6 dígitos', () => {
    for (let i = 0; i < 50; i++) expect(codigoSeisDigitos()).toMatch(/^\d{6}$/);
  });

  it('RN-SEG-04: TOTP según los vectores del RFC 6238 (SHA-1)', () => {
    const rfc = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // «12345678901234567890»
    expect(codigoTotp(rfc, Math.floor(59 / 30))).toBe('287082');
    expect(codigoTotp(rfc, Math.floor(1111111109 / 30))).toBe('081804');
    expect(codigoTotp(rfc, Math.floor(2000000000 / 30))).toBe('279037');
    const secreto = secretoTotp();
    expect(secreto).toMatch(/^[A-Z2-7]{32}$/);
    const paso = Math.floor(ahora.getTime() / 30_000);
    expect(verificarTotp(secreto, codigoTotp(secreto, paso - 1), ahora)).toBe(true);
    expect(verificarTotp(secreto, codigoTotp(secreto, paso + 3), ahora)).toBe(false);
  });

  it('Decisión #7: 10 códigos de recuperación distintos y el secreto TOTP cifrado con AES-256-GCM', () => {
    const codigos = codigosRecuperacion();
    expect(codigos).toHaveLength(10);
    expect(new Set(codigos).size).toBe(10);
    for (const c of codigos) expect(c).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const cifrado = cifrar('clave'.repeat(8), 'JBSWY3DPEHPK3PXP');
    expect(cifrado).not.toContain('JBSWY3DPEHPK3PXP');
    expect(descifrar('clave'.repeat(8), cifrado)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => descifrar('otra'.repeat(8), cifrado)).toThrow();
    expect(() => descifrar('clave'.repeat(8), 'v0.x')).toThrow();
  });
});
