import {
  type CredencialesWhatsapp,
  ErrorProveedorWhatsapp,
  type EstadoNumeroWhatsapp,
  type MensajePlantillaWhatsapp,
  type ServicioWhatsapp,
  validarMensajeWhatsapp,
} from './servicio-whatsapp.js';

/**
 * Fuera de producción, todo WhatsApp va al celular de pruebas de NOVIT (WHATSAPP_PRUEBAS), nunca a
 * los trabajadores, como el correo (CorreoDestinoPruebas). Sin ese número no sale ninguno.
 */
export class WhatsappDestinoPruebas implements ServicioWhatsapp {
  constructor(
    private readonly interno: ServicioWhatsapp,
    private readonly celularPruebas: string | undefined,
  ) {}

  get proveedor(): string {
    return `${this.interno.proveedor} (pruebas)`;
  }

  async enviarPlantilla(
    c: CredencialesWhatsapp,
    m: MensajePlantillaWhatsapp,
  ): Promise<{ id: string }> {
    validarMensajeWhatsapp(m);
    if (this.celularPruebas === undefined) {
      throw new ErrorProveedorWhatsapp(
        'Fuera de producción, WhatsApp exige WHATSAPP_PRUEBAS: no se envió.',
        false,
      );
    }
    return this.interno.enviarPlantilla(c, { ...m, para: `51${this.celularPruebas}` });
  }

  consultarNumero(c: CredencialesWhatsapp): Promise<EstadoNumeroWhatsapp> {
    return this.interno.consultarNumero(c);
  }
}
