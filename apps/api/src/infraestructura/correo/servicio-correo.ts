/**
 * Envío de correo. En la etapa 0 los códigos 2FA, invitaciones y recuperación
 * salen solo por correo (decisión de NOVIT en el issue #3).
 */
export interface AdjuntoCorreo {
  nombre: string;
  contenido: Uint8Array;
  tipoContenido: string;
}

export interface MensajeCorreo {
  para: string[];
  asunto: string;
  html?: string;
  texto?: string;
  /** Remitente («Nombre <correo>»). Sin él, el del proveedor (CORREO_REMITENTE). RN-NOT-06. */
  de?: string;
  adjuntos?: AdjuntoCorreo[];
  /**
   * El proveedor no envía dos veces el mismo mensaje con la misma clave (T-24 #193: un envío nunca
   * sale dos veces aunque la cola lo entregue dos veces).
   */
  claveIdempotencia?: string;
  /**
   * Clave de la API del proveedor guardada en la integración de correo (HU-S04 #75, RN-INT-02):
   * manda sobre la de la variable de entorno. «Rotar» la prueba antes de guardarla. Nunca se
   * registra ni se guarda con el mensaje.
   */
  credencial?: string;
}

export interface ServicioCorreo {
  enviar(mensaje: MensajeCorreo): Promise<{ id: string }>;
}

/**
 * Fallo del proveedor de correo. `temporal`: vale la pena reintentar (red, 429, 5xx; RN-NOT-03).
 * Si no, el mensaje no saldrá nunca (p. ej. 422) y el envío queda `fallido` sin reintentos.
 */
export class ErrorProveedorCorreo extends Error {
  constructor(
    mensaje: string,
    readonly temporal: boolean,
  ) {
    super(mensaje);
    this.name = 'ErrorProveedorCorreo';
  }
}

export const SERVICIO_CORREO = Symbol('SERVICIO_CORREO');

/** Correo de las alertas al equipo NOVIT (T-61 #380): sin la redirección a CORREO_PRUEBAS. */
export const SERVICIO_CORREO_ALERTAS = Symbol('SERVICIO_CORREO_ALERTAS');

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
