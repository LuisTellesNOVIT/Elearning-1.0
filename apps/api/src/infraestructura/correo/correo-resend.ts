import { type MensajeCorreo, type ServicioCorreo, validarMensaje } from './servicio-correo.js';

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
    const respuesta = await this.fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.remitente,
        to: mensaje.para,
        subject: mensaje.asunto,
        ...(mensaje.html !== undefined ? { html: mensaje.html } : {}),
        ...(mensaje.texto !== undefined ? { text: mensaje.texto } : {}),
      }),
    });
    if (!respuesta.ok) {
      // La respuesta puede repetir destinatarios: no se copia al error, que llega a los registros.
      throw new Error(`El proveedor de correo rechazó el envío (HTTP ${respuesta.status}).`);
    }
    const cuerpo = (await respuesta.json()) as { id?: unknown };
    if (typeof cuerpo.id !== 'string') {
      throw new Error('El proveedor de correo respondió sin id de mensaje.');
    }
    return { id: cuerpo.id };
  }
}
