import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { RolAsignado } from '@novit/reglas';

// ── argon2id (RN-SEG-02, RN-ACT-07, decisión #7) ─────────────────────────────

/**
 * Parámetros mínimos de OWASP para argon2id: 19 MiB, 2 pasadas, 1 hilo. El algoritmo por omisión
 * de @node-rs/argon2 es argon2id (su enum es const y no se puede importar con isolatedModules);
 * la prueba comprueba el prefijo «$argon2id$» del hash.
 */
const OPCIONES_ARGON2 = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashArgon2(secreto: string): Promise<string> {
  return hash(secreto, OPCIONES_ARGON2);
}

/** Verifica sin lanzar: un hash dañado o de otro formato cuenta como «no coincide». */
export async function verificarArgon2(hashGuardado: string, secreto: string): Promise<boolean> {
  try {
    return await verify(hashGuardado, secreto);
  } catch {
    return false;
  }
}

let hashSenuelo: Promise<string> | null = null;

/**
 * RN-SEG-01 y CP-SEG-04: cuando la cuenta no existe se verifica igual contra un hash señuelo, para
 * que la respuesta tarde lo mismo que con una contraseña errada.
 */
export async function verificarSenuelo(secreto: string): Promise<void> {
  hashSenuelo ??= hashArgon2(randomBytes(16).toString('hex'));
  await verificarArgon2(await hashSenuelo, secreto);
}

// ── Tokens aleatorios (RN-SEG-09, RN-SEG-13) ─────────────────────────────────

/** Token aleatorio de 256 bits en base64url (RN-SEG-13). */
export function tokenAleatorio(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 en hexadecimal: lo único que se guarda de un token (token_hash, refresh_hash, huella). */
export function sha256(valor: string): string {
  return createHash('sha256').update(valor).digest('hex');
}

/**
 * Pedido de NOVIT (15/12/2026), hasta salir a producción: con CODIGOS_FIJOS=1 y APP_ENTORNO
 * «local» o «pruebas», todos los códigos que se envían por correo (activación, «Olvidé mi PIN»,
 * 2FA por correo, token de integración) son 000000, para probar sin un correo real. En
 * producción la configuración rechaza CODIGOS_FIJOS=1. No afecta al TOTP del superadmin.
 * No mira VERCEL_ENV a propósito (T-52 #366): el despliegue «Production» de Vercel es hoy el
 * ambiente de calidad de NOVIT; ahí la API arranca con una advertencia (advertenciasConfiguracion).
 */
export function codigosFijosActivos(entorno: NodeJS.ProcessEnv = process.env): boolean {
  const app = entorno.APP_ENTORNO ?? (entorno.VERCEL === undefined ? 'local' : undefined);
  return entorno.CODIGOS_FIJOS === '1' && (app === 'local' || app === 'pruebas');
}

/** RN-SEG-05: código de 6 dígitos, con ceros a la izquierda. */
export function codigoSeisDigitos(): string {
  return codigoNumerico(6);
}

/** RN-INT-07 (HU-S04 #75): el código del token tiene de 6 a 8 dígitos según su configuración. */
export function codigoNumerico(digitos: number): string {
  if (!Number.isInteger(digitos) || digitos < 6 || digitos > 8) {
    throw new Error('El código tiene de 6 a 8 dígitos.');
  }
  if (codigosFijosActivos()) return '0'.repeat(digitos);
  return randomInt(0, 10 ** digitos)
    .toString()
    .padStart(digitos, '0');
}

/** Hash del código 2FA: HMAC con el secreto del servidor, ligado al desafío. */
export function hashCodigo(secreto: string, desafioId: string, codigo: string): string {
  return createHmac('sha256', secreto).update(`${desafioId}:${codigo}`).digest('hex');
}

export function igualesEnTiempoConstante(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// ── JWT HS256 (RN-SEG-09) ────────────────────────────────────────────────────

export interface ReclamosAcceso {
  /** usuario.id */
  sub: string;
  /** sesion_acceso.id: logout revoca esta sesión. */
  sid: string;
  empresa_id: string | null;
  aseguradora_id: string | null;
  roles: RolAsignado[];
  /** debe_cambiar_password al emitir el token (pregunta #130, punto 1). */
  debe_cambiar_password: boolean;
  iat: number;
  exp: number;
}

const CABECERA_JWT = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
  'base64url',
);

function firmaJwt(secreto: string, contenido: string): string {
  return createHmac('sha256', secreto).update(contenido).digest('base64url');
}

export function firmarJwt(secreto: string, reclamos: ReclamosAcceso): string {
  const cuerpo = Buffer.from(JSON.stringify(reclamos)).toString('base64url');
  const contenido = `${CABECERA_JWT}.${cuerpo}`;
  return `${contenido}.${firmaJwt(secreto, contenido)}`;
}

/** Devuelve los reclamos si la firma es válida, el algoritmo es HS256 y no venció; si no, null. */
export function verificarJwt(secreto: string, token: string, ahora: Date): ReclamosAcceso | null {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const [cabecera, cuerpo, firma] = partes as [string, string, string];
  if (cabecera !== CABECERA_JWT) return null;
  if (!igualesEnTiempoConstante(firma, firmaJwt(secreto, `${cabecera}.${cuerpo}`))) return null;
  let reclamos: Partial<ReclamosAcceso>;
  try {
    reclamos = JSON.parse(
      Buffer.from(cuerpo, 'base64url').toString('utf8'),
    ) as Partial<ReclamosAcceso>;
  } catch {
    return null;
  }
  if (
    typeof reclamos.sub !== 'string' ||
    typeof reclamos.sid !== 'string' ||
    typeof reclamos.exp !== 'number' ||
    !Array.isArray(reclamos.roles) ||
    reclamos.exp * 1000 <= ahora.getTime()
  ) {
    return null;
  }
  return reclamos as ReclamosAcceso;
}

// ── TOTP de la app autenticadora (RN-SEG-04, decisión #7; RFC 6238) ──────────

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function secretoTotp(): string {
  const bytes = randomBytes(20);
  let bits = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  let resultado = '';
  for (let i = 0; i + 5 <= bits.length; i += 5)
    resultado += BASE32.charAt(parseInt(bits.slice(i, i + 5), 2));
  return resultado;
}

function base32ABytes(secreto: string): Buffer {
  let bits = '';
  for (const c of secreto.replace(/=+$/, '').toUpperCase()) {
    const v = BASE32.indexOf(c);
    if (v === -1) throw new Error('Secreto TOTP inválido.');
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** Código TOTP de 6 dígitos (SHA-1, 30 s) para el paso `paso`. */
export function codigoTotp(secreto: string, paso: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const hmac = createHmac('sha1', base32ABytes(secreto)).update(contador).digest();
  const desplazamiento = (hmac[hmac.length - 1] ?? 0) & 0xf;
  const numero = hmac.readUInt32BE(desplazamiento) & 0x7fffffff;
  return (numero % 1_000_000).toString().padStart(6, '0');
}

/** Acepta el código del paso actual y el de un paso antes o después (desfase del reloj). */
export function verificarTotp(secreto: string, codigo: string, ahora: Date): boolean {
  const paso = Math.floor(ahora.getTime() / 30_000);
  return [-1, 0, 1].some((d) => igualesEnTiempoConstante(codigoTotp(secreto, paso + d), codigo));
}

/** 10 códigos de recuperación de un solo uso (decisión #7): «XXXX-XXXX», sin letras confusas. */
export function codigosRecuperacion(): string[] {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 10 }, () => {
    const c = Array.from({ length: 8 }, () => alfabeto[randomInt(0, alfabeto.length)]).join('');
    return `${c.slice(0, 4)}-${c.slice(4)}`;
  });
}

// ── Cifrado de usuario.totp_secreto (AES-256-GCM) ────────────────────────────

function claveAes(clave: string): Buffer {
  return createHash('sha256').update(clave).digest();
}

/** «v1.iv.etiqueta.cifrado» en base64url. */
export function cifrar(clave: string, texto: string): string {
  const iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', claveAes(clave), iv);
  const cifrado = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()]);
  const etiqueta = cifrador.getAuthTag();
  return ['v1', iv, etiqueta, cifrado]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.');
}

export function descifrar(clave: string, valor: string): string {
  const [version, iv, etiqueta, cifrado] = valor.split('.');
  if (version !== 'v1' || !iv || !etiqueta || cifrado === undefined) {
    throw new Error('Valor cifrado inválido.');
  }
  const descifrador = createDecipheriv(
    'aes-256-gcm',
    claveAes(clave),
    Buffer.from(iv, 'base64url'),
  );
  descifrador.setAuthTag(Buffer.from(etiqueta, 'base64url'));
  return Buffer.concat([
    descifrador.update(Buffer.from(cifrado, 'base64url')),
    descifrador.final(),
  ]).toString('utf8');
}
