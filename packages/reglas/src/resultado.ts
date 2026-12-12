/**
 * Resultado de evaluar una regla de negocio.
 *
 * Las reglas RN-… se escriben como funciones puras que devuelven un `Resultado`:
 * nunca lanzan excepciones por una validación de negocio. El código y el mensaje
 * de error salen tal cual de `06-reglas-de-negocio-y-validacion.md`.
 */
export type Resultado<T> =
  { readonly ok: true; readonly valor: T } | { readonly ok: false; readonly error: ErrorDeRegla };

export interface ErrorDeRegla {
  /** Código de la regla, por ejemplo «RN-ORG-01». */
  readonly regla: string;
  /** Código de error de la API, por ejemplo «VALIDACION» o «CONFLICTO». */
  readonly codigo: string;
  /** Mensaje en español, exactamente como lo indica la especificación. */
  readonly mensaje: string;
}

export function exito<T>(valor: T): Resultado<T> {
  return { ok: true, valor };
}

export function fallo<T = never>(error: ErrorDeRegla): Resultado<T> {
  return { ok: false, error };
}
