import {
  ErrorProveedorCorreo,
  type MensajeCorreo,
  type ServicioCorreo,
  validarMensaje,
} from './servicio-correo.js';

/**
 * Correo con Resend (proveedor disponible en el Marketplace de Vercel), escrito contra
 * su referencia oficial: POST https://api.resend.com/emails con Authorization: Bearer.
 *
 * NO PROBADO CONTRA EL SERVICIO REAL: no hay cuenta ni dominio verificado.
 * El proveedor definitivo lo confirma NOVIT.
 */
export class CorreoResend implements ServicioCorreo {
  private readonly apiKey: string;
  private readonly remitente: string;

  constructor(
    apiKey: string | undefined,
    remitente: string | undefined,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    if (!apiKey) {
      throw new Error(
        'CORREO_DRIVER=resend requiere RESEND_API_KEY. En local usa CORREO_DRIVER=local.',
      );
    }
    if (!remitente) {
      throw new Error(
        'CORREO_DRIVER=resend requiere CORREO_REMITENTE (dominio verificado en el proveedor).',
      );
    }
    this.apiKey = apiKey;
    this.remitente = remitente;
  }

  async enviar(mensaje: MensajeCorreo): Promise<{ id: string }> {
    validarMensaje(mensaje);
    let respuesta: Response;
    try {
      respuesta = await this.fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mensaje.credencial ?? this.apiKey}`,
          'Content-Type': 'application/json',
          // Resend no repite un envío con la misma clave en 24 horas.
          ...(mensaje.claveIdempotencia !== undefined
            ? { 'Idempotency-Key': mensaje.claveIdempotencia }
            : {}),
        },
        body: JSON.stringify({
          from: mensaje.de ?? this.remitente,
          to: mensaje.para,
          subject: mensaje.asunto,
          ...(mensaje.html !== undefined ? { html: mensaje.html } : {}),
          ...(mensaje.texto !== undefined ? { text: mensaje.texto } : {}),
          ...(mensaje.adjuntos !== undefined && mensaje.adjuntos.length > 0
            ? {
                attachments: mensaje.adjuntos.map((a) => ({
                  filename: a.nombre,
                  content: Buffer.from(a.contenido).toString('base64'),
                  content_type: a.tipoContenido,
                })),
              }
            : {}),
        }),
      });
    } catch {
      throw new ErrorProveedorCorreo('No se pudo conectar con el proveedor de correo.', true);
    }
    if (!respuesta.ok) {
      // La respuesta puede repetir destinatarios: no se copia al error, que llega a los registros.
      // 429 y 5xx son temporales (RN-NOT-03); el resto (p. ej. 422) no se arregla reintentando.
      const temporal = respuesta.status === 429 || respuesta.status >= 500;
      throw new ErrorProveedorCorreo(
        `El proveedor de correo rechazó el envío (HTTP ${respuesta.status}).`,
        temporal,
      );
    }
    const cuerpo = (await respuesta.json()) as { id?: unknown };
    if (typeof cuerpo.id !== 'string') {
      throw new Error('El proveedor de correo respondió sin id de mensaje.');
    }
    return { id: cuerpo.id };
  }
}
