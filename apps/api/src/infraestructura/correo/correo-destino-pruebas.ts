import { type MensajeCorreo, type ServicioCorreo, validarMensaje } from './servicio-correo.js';

/**
 * Con el modo de pruebas encendido (RN-NOT-10, T-135 #562), todo correo se redirige al buzón de
 * pruebas de NOVIT, nunca a los destinatarios reales (decisión de NOVIT en el issue #2).
 * El destinatario original queda en el asunto, enmascarado («j***@empresa.pe»), para poder
 * revisar el flujo sin exponer el correo completo del trabajador.
 *
 * Con un proveedor real también se reemplaza el remitente por el de pruebas (CORREO_REMITENTE): los
 * de RN-NOT-06 son de dominios que aún no están verificados (#382) y el proveedor los rechaza.
 */
export class CorreoDestinoPruebas implements ServicioCorreo {
  constructor(
    private readonly interno: ServicioCorreo,
    private readonly correoPruebas: string,
    private readonly remitentePruebas?: string,
  ) {}

  async enviar(mensaje: MensajeCorreo): Promise<{ id: string }> {
    // Se valida el mensaje original: si no, un destinatario inválido solo fallaría en producción.
    validarMensaje(mensaje);
    return this.interno.enviar({
      ...mensaje,
      para: [this.correoPruebas],
      ...(this.remitentePruebas !== undefined ? { de: this.remitentePruebas } : {}),
      asunto: `[PRUEBAS → ${mensaje.para.map(enmascararCorreo).join(', ')}] ${mensaje.asunto}`,
    });
  }
}

/** Deja el primer carácter de la parte local y el dominio completo: «j***@empresa.pe». */
export function enmascararCorreo(correo: string): string {
  const arroba = correo.lastIndexOf('@');
  return `${correo.slice(0, 1)}***${correo.slice(arroba)}`;
}
