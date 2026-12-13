import type { SecretoAnterior, TipoIntegracion } from '@novit/reglas';
import type { CifradoSecretos } from '../seguridad/cifrado-secretos.js';

/**
 * Claves de cada integración (RN-INT-02), guardadas juntas y cifradas con AES-256-GCM en
 * `integracion.secretos_cifrados`. El contexto del cifrado lleva el id de la fila: una clave copiada
 * a otra integración no se descifra. Nunca se devuelven ni se registran en claro, salvo «Mostrar»
 * (RN-SEG-11).
 */
export interface SecretosIntegracion {
  /** Clave por campo, p. ej. `api_key`, `token_acceso`, `client_secret`. */
  valores: Record<string, string>;
  /** Emifast: el secreto anterior vale 24 horas después de «Rotar» (RN-INT-02, CP-INT-04). */
  anteriores: Record<string, SecretoAnterior[]>;
}

export const SIN_SECRETOS: SecretosIntegracion = Object.freeze({ valores: {}, anteriores: {} });

export interface CampoSecreto {
  campo: string;
  etiqueta: string;
  /**
   * `proveedor`: la clave la emite el proveedor; «Rotar» pide la nueva, la prueba y la reemplaza en
   * el momento. `generado`: la genera la plataforma.
   */
  origen: 'proveedor' | 'generado';
  /** Emifast: al rotar, el anterior sigue valiendo 24 horas. */
  conVigenciaAnterior?: boolean;
}

/** Campos secretos de cada integración. El token de seguridad no tiene (P-106 #204). */
export const CAMPOS_SECRETOS: Record<TipoIntegracion, readonly CampoSecreto[]> = {
  correo: [{ campo: 'api_key', etiqueta: 'Clave de la API del proveedor', origen: 'proveedor' }],
  whatsapp: [
    { campo: 'token_acceso', etiqueta: 'Token de acceso', origen: 'proveedor' },
    { campo: 'secreto_app', etiqueta: 'Secreto de la app de Meta', origen: 'proveedor' },
    {
      campo: 'token_verificacion',
      etiqueta: 'Token de verificación del webhook',
      origen: 'generado',
    },
  ],
  emifast: [
    {
      campo: 'client_secret',
      etiqueta: 'Client secret',
      origen: 'generado',
      conVigenciaAnterior: true,
    },
  ],
  token_2fa: [],
};

export function contextoCifrado(integracionId: string): string {
  return `integracion:${integracionId}`;
}

export function leerSecretos(
  cifrado: CifradoSecretos | null,
  integracionId: string,
  bytes: Uint8Array,
): SecretosIntegracion {
  if (bytes.length === 0) return { valores: {}, anteriores: {} };
  if (cifrado === null) throw new Error('Sin SECRETOS_CLAVE_CIFRADO no se leen las claves.');
  const datos = cifrado.descifrarJson(
    bytes,
    contextoCifrado(integracionId),
  ) as Partial<SecretosIntegracion>;
  return { valores: { ...(datos.valores ?? {}) }, anteriores: { ...(datos.anteriores ?? {}) } };
}

export function guardarSecretos(
  cifrado: CifradoSecretos | null,
  integracionId: string,
  secretos: SecretosIntegracion,
  ahora: Date,
): Buffer {
  if (cifrado === null) throw new Error('Sin SECRETOS_CLAVE_CIFRADO no se guardan claves.');
  // Los anteriores vencidos no se guardan.
  const anteriores: Record<string, SecretoAnterior[]> = {};
  for (const [campo, lista] of Object.entries(secretos.anteriores)) {
    const vigentes = lista.filter((a) => new Date(a.vence_en).getTime() > ahora.getTime());
    if (vigentes.length > 0) anteriores[campo] = vigentes;
  }
  return cifrado.cifrarJson(
    { valores: secretos.valores, anteriores },
    contextoCifrado(integracionId),
  );
}
