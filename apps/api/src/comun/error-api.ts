import { HttpException } from '@nestjs/common';

/** Error de campo para respuestas 422 VALIDACION (07-api-rest.md, «Códigos de error»). */
export interface ErrorDeCampo {
  campo: string;
  codigo: string;
  mensaje: string;
}

/** Cuerpo de error de la API: `{ "error": { "codigo", "mensaje", "fields"? } }`. */
export interface CuerpoError {
  error: {
    codigo: string;
    mensaje: string;
    fields?: ErrorDeCampo[];
    request_id?: string;
  };
}

/**
 * Excepción con código de error de la especificación. Las historias la usan para
 * responder con el código y mensaje exactos de cada RN (p. ej. 409 TRANSICION_INVALIDA).
 */
export class ErrorApi extends HttpException {
  constructor(
    readonly codigo: string,
    mensaje: string,
    estadoHttp: number,
    readonly campos?: ErrorDeCampo[],
    /** Cabeceras de la respuesta, p. ej. Retry-After en 429 LIMITE. */
    readonly encabezados?: Readonly<Record<string, string>>,
  ) {
    super(mensaje, estadoHttp);
  }
}
