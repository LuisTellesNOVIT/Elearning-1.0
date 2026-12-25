import { type MensajeCorreo, type ServicioCorreo, validarMensaje } from './servicio-correo.js';

/**
 * Con el modo de pruebas encendido (RN-NOT-10, T-135 #562), todo correo se redirige al buzón de
 * pruebas de NOVIT, nunca a los destinatarios reales (decisión de NOVIT en el issue #2).
 * El asunto queda igual que en producción (T-150 #585). El destinatario original va en una nota al
 * final del correo, enmascarado («j***@empresa.pe»), para poder revisar el flujo sin exponer el
 * correo completo del trabajador.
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
    const nota = `Correo de prueba. En producción le llega a ${mensaje.para.map(enmascararCorreo).join(', ')}.`;
    return this.interno.enviar({
      ...mensaje,
      para: [this.correoPruebas],
      ...(this.remitentePruebas !== undefined ? { de: this.remitentePruebas } : {}),
      ...(mensaje.texto !== undefined ? { texto: `${mensaje.texto}\n\n${nota}` } : {}),
      ...(mensaje.html !== undefined ? { html: conNota(mensaje.html, nota) } : {}),
    });
  }
}

/** Agrega la nota al final del HTML, sin tocar el diseño del correo. */
function conNota(html: string, nota: string): string {
  const texto = nota.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const p = `<p style="margin:0;padding:16px;text-align:center;font:13px/1.5 Arial,sans-serif;color:#4a5568;background:#ffffff">${texto}</p>`;
  const fin = html.lastIndexOf('</body>');
  return fin < 0 ? html + p : html.slice(0, fin) + p + html.slice(fin);
}

/** Deja el primer carácter de la parte local y el dominio completo: «j***@empresa.pe». */
export function enmascararCorreo(correo: string): string {
  const arroba = correo.lastIndexOf('@');
  return `${correo.slice(0, 1)}***${correo.slice(arroba)}`;
}
