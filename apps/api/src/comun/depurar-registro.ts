/**
 * T-61 (#380): ningún registro ni alerta lleva datos personales (correo, celular, documento) ni
 * secretos (tokens, claves, contraseñas). El código ya evita escribirlos; esto es la red de
 * seguridad que los reemplaza si algún mensaje o error los trae (p. ej. el texto de un error de la
 * base con el valor de una columna única).
 */

/** Un UUID dentro del texto: los ids (y «trabajo-<uuid>», el request_id de las colas) se conservan. */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Reemplazos en orden: primero lo más específico. */
const REEMPLAZOS: readonly [RegExp, string | ((coincidencia: string) => string)][] = [
  // Cadenas de conexión con usuario y clave (postgresql://u:clave@host).
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi, '$1[credencial]@'],
  // Encabezado Authorization.
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/g, '$1 [token]'],
  // JWT (cabecera y cuerpo en base64url que empiezan con «eyJ»).
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*)?/g, '[token]'],
  // Claves con prefijo conocido: Resend («re_»), webhooks («whsec_»), Vercel Blob y similares.
  [/\b(?:re|whsec|sk|pk|vercel_blob_rw)_[A-Za-z0-9_]{8,}/g, '[secreto]'],
  // Parámetros con nombre sensible en consultas o en texto «clave=valor».
  [
    /\b(token|password|contrasena|contraseña|secreto|secret|clave|api_key|apikey)(=|:\s*)("?)[^\s&",;]+/gi,
    '$1$2$3[oculto]',
  ],
  // Códigos de verificación y PIN junto a su nombre («codigo=123456», «pin: 1234»).
  [/(codigo|código|otp|pin)(=|:\s*|\s+)("?)\d{4,8}\b/gi, '$1$2$3[oculto]'],
  // Correos.
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, '[correo]'],
  // Celulares de Perú (9 dígitos que empiezan con 9), con o sin +51.
  [/(?<![\w.-])(?:\+?51[\s-]?)?9\d{2}[\s-]?\d{3}[\s-]?\d{3}(?![\w.-])/g, '[celular]'],
  // Documentos: DNI (8 dígitos) y carné de extranjería o pasaporte numéricos (9 a 12 dígitos).
  [/(?<![\w.-])\d{8,12}(?![\w.-])/g, '[documento]'],
  // Tokens opacos largos (enlaces de invitación o activación en la ruta), salvo los que llevan un UUID y el id de
  // Vercel que sirve de request_id («iad1::iad1::abcde-1765912345678-…», va después de «::»).
  [
    /(?<![A-Za-z0-9_:-])[A-Za-z0-9_-]{32,}(?![A-Za-z0-9_-])/g,
    (t) => (UUID.test(t) ? t : '[token]'),
  ],
];

/** Texto sin datos personales ni secretos. */
export function depurarTexto(texto: string): string {
  let resultado = texto;
  for (const [patron, reemplazo] of REEMPLAZOS) {
    resultado =
      typeof reemplazo === 'string'
        ? resultado.replace(patron, reemplazo)
        : resultado.replace(patron, reemplazo);
  }
  return resultado;
}

/**
 * Valor de un registro sin datos personales ni secretos. Un Error pasa a su pila (o mensaje) ya
 * depurada; los objetos se depuran campo por campo, hasta 5 niveles.
 */
export function depurarValor(valor: unknown, profundidad = 0): unknown {
  if (typeof valor === 'string') return depurarTexto(valor);
  if (valor instanceof Error) return depurarTexto(valor.stack ?? `${valor.name}: ${valor.message}`);
  if (valor === null || typeof valor !== 'object' || profundidad >= 5) return valor;
  if (Array.isArray(valor)) return valor.map((v) => depurarValor(v, profundidad + 1));
  const salida: Record<string, unknown> = {};
  for (const [clave, v] of Object.entries(valor)) salida[clave] = depurarValor(v, profundidad + 1);
  return salida;
}
