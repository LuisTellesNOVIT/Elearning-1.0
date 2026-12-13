import {
  type CredencialesWhatsapp,
  type DocumentoWhatsapp,
  ErrorProveedorWhatsapp,
  type EstadoNumeroWhatsapp,
  type MensajePlantillaWhatsapp,
  type ServicioWhatsapp,
  validarMensajeWhatsapp,
} from './servicio-whatsapp.js';

/** Versión de la Graph API de Meta. */
export const VERSION_GRAPH = 'v23.0';

/**
 * WhatsApp con la Cloud API de Meta, escrito contra su referencia oficial:
 * - POST https://graph.facebook.com/{versión}/{phone_number_id}/messages con una plantilla.
 * - POST https://graph.facebook.com/{versión}/{phone_number_id}/media para subir el documento de la
 *   cabecera (RN-REP-02, T-28 #243); la plantilla lo lleva con el id que devuelve Meta.
 * - GET https://graph.facebook.com/{versión}/{phone_number_id}?fields=… para el estado del número.
 *
 * NO PROBADO CONTRA EL SERVICIO REAL: NOVIT aún no verifica el número ni aprueba las plantillas
 * (#31). Los errores no copian la respuesta de Meta, que puede repetir el número de destino.
 */
export class WhatsappMeta implements ServicioWhatsapp {
  readonly proveedor = 'Meta Cloud API';

  constructor(
    private readonly fetchFn: typeof fetch = fetch,
    private readonly base = 'https://graph.facebook.com',
  ) {}

  private url(numeroId: string, ruta = ''): string {
    if (!/^\d{5,30}$/.test(numeroId)) {
      throw new ErrorProveedorWhatsapp('El id del número de WhatsApp no es válido.', false);
    }
    return `${this.base}/${VERSION_GRAPH}/${numeroId}${ruta}`;
  }

  private async llamar(url: string, init: RequestInit, token: string): Promise<unknown> {
    let respuesta: Response;
    try {
      respuesta = await this.fetchFn(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          // Con FormData, fetch pone el multipart con su separador.
          ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
          ...(init.headers as Record<string, string> | undefined),
        },
      });
    } catch {
      throw new ErrorProveedorWhatsapp('No se pudo conectar con Meta.', true);
    }
    if (!respuesta.ok) {
      const credencial = respuesta.status === 401 || respuesta.status === 403;
      const temporal = respuesta.status === 429 || respuesta.status >= 500;
      throw new ErrorProveedorWhatsapp(
        `Meta rechazó la solicitud (HTTP ${respuesta.status}).`,
        temporal,
        credencial,
      );
    }
    return respuesta.json();
  }

  async enviarPlantilla(
    c: CredencialesWhatsapp,
    m: MensajePlantillaWhatsapp,
  ): Promise<{ id: string }> {
    validarMensajeWhatsapp(m);
    const documento = m.documento === undefined ? null : await this.subir(c, m.documento);
    const componentes = [
      ...(documento === null
        ? []
        : [
            {
              type: 'header',
              parameters: [
                { type: 'document', document: { id: documento, filename: m.documento?.nombre } },
              ],
            },
          ]),
      ...(m.parametros.length > 0
        ? [{ type: 'body', parameters: m.parametros.map((text) => ({ type: 'text', text })) }]
        : []),
    ];
    const cuerpo = (await this.llamar(
      this.url(c.numeroId, '/messages'),
      {
        method: 'POST',
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: m.para,
          type: 'template',
          template: {
            name: m.plantilla,
            language: { code: m.idioma },
            ...(componentes.length > 0 ? { components: componentes } : {}),
          },
        }),
      },
      c.token,
    )) as { messages?: { id?: unknown }[] };
    const id = cuerpo.messages?.[0]?.id;
    if (typeof id !== 'string') throw new Error('Meta respondió sin id de mensaje.');
    return { id };
  }

  /** Sube el documento a Meta y devuelve su id de medio. */
  private async subir(c: CredencialesWhatsapp, d: DocumentoWhatsapp): Promise<string> {
    const formulario = new FormData();
    formulario.append('messaging_product', 'whatsapp');
    formulario.append('type', d.tipoContenido);
    formulario.append(
      'file',
      new Blob([new Uint8Array(d.contenido)], { type: d.tipoContenido }),
      d.nombre,
    );
    const cuerpo = (await this.llamar(
      this.url(c.numeroId, '/media'),
      { method: 'POST', body: formulario },
      c.token,
    )) as { id?: unknown };
    if (typeof cuerpo.id !== 'string') throw new Error('Meta respondió sin id del documento.');
    return cuerpo.id;
  }

  async consultarNumero(c: CredencialesWhatsapp): Promise<EstadoNumeroWhatsapp> {
    const cuerpo = (await this.llamar(
      this.url(c.numeroId, '?fields=display_phone_number,verified_name,code_verification_status'),
      { method: 'GET' },
      c.token,
    )) as {
      display_phone_number?: unknown;
      verified_name?: unknown;
      code_verification_status?: unknown;
    };
    return {
      verificado: cuerpo.code_verification_status === 'VERIFIED',
      numero: typeof cuerpo.display_phone_number === 'string' ? cuerpo.display_phone_number : null,
      nombreVisible: typeof cuerpo.verified_name === 'string' ? cuerpo.verified_name : null,
    };
  }
}
