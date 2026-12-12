/**
 * Envío de correo. En la etapa 0 los códigos 2FA, invitaciones y recuperación
 * salen solo por correo (decisión de NOVIT en el issue #3).
 */
export interface MensajeCorreo {
  para: string[];
  asunto: string;
  html?: string;
  texto?: string;
}

export interface ServicioCorreo {
  enviar(mensaje: MensajeCorreo): Promise<{ id: string }>;
}

export const SERVICIO_CORREO = Symbol('SERVICIO_CORREO');

const PATRON_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validarMensaje(mensaje: MensajeCorreo): void {
  if (mensaje.para.length === 0) {
    throw new Error('El correo necesita al menos un destinatario.');
  }
  // Los errores llegan a los registros: se indica la posición, nunca la dirección.
  const invalido = mensaje.para.findIndex((c) => !PATRON_CORREO.test(c));
  if (invalido !== -1) {
    throw new Error(`Destinatario de correo inválido (posición ${invalido + 1}).`);
  }
  if (mensaje.asunto.trim() === '') {
    throw new Error('El correo necesita un asunto.');
  }
  if (!mensaje.html && !mensaje.texto) {
    throw new Error('El correo necesita contenido en html o texto.');
  }
}
