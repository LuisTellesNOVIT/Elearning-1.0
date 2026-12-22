import { createHash } from 'node:crypto';

/** Huella del contenido de la lección (RN-CUR-05, decisión #23): SHA-256 en hexadecimal. */
export function huellaLeccion(datos: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(datos)).digest('hex');
}
