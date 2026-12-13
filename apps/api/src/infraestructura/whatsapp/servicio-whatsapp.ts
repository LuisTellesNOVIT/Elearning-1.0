/**
 * WhatsApp Business (Meta Cloud API) detrás de una interfaz propia (HU-S04 #75, decisión #2): la
 * API de Meta en los ambientes reales y una implementación local sin red para el desarrollo y las
 * pruebas. Las credenciales no son de la instancia: viven cifradas en `integracion.secretos_cifrados`
 * (RN-INT-02) y llegan en cada llamada, así «Rotar» las cambia en el momento.
 *
 * Nunca se usa en la activación por DNI (RN-ACT-06, CP-ACT-16).
 */
export interface CredencialesWhatsapp {
  /** Id del número de teléfono en Meta (phone_number_id). */
  numeroId: string;
  /** Token de acceso del usuario del sistema de Meta. */
  token: string;
}

export interface MensajePlantillaWhatsapp {
  /** Destino E.164 sin «+», p. ej. «51987654321». */
  para: string;
  /** Nombre de la plantilla aprobada en Meta (plantilla_mensaje.meta_template, RN-NOT-04). */
  plantilla: string;
  /** Idioma de la plantilla en Meta. */
  idioma: string;
  /** Valores de {{1}}, {{2}}… del cuerpo, en orden. */
  parametros: string[];
  /**
   * Documento de la cabecera de la plantilla (RN-REP-02, T-28 #243): la plantilla aprobada en Meta
   * debe tener cabecera de tipo documento. Se sube a Meta y va con su id.
   */
  documento?: DocumentoWhatsapp;
}

/** Archivo que va como documento (PDF o Excel del reporte programado). */
export interface DocumentoWhatsapp {
  /** Nombre que ve quien lo recibe, p. ej. «reporte-avance-2026-12-14.pdf». */
  nombre: string;
  contenido: Uint8Array;
  tipoContenido: string;
}

/** Tamaño máximo de un documento en la Cloud API de Meta (100 MB). */
export const MAXIMO_DOCUMENTO_WHATSAPP = 100 * 1024 * 1024;

/** Estado del número en Meta (RN-INT-06: debe estar verificado). */
export interface EstadoNumeroWhatsapp {
  verificado: boolean;
  /** Número visible, p. ej. «+51 1 640 2200». */
  numero: string | null;
  nombreVisible: string | null;
}

export interface ServicioWhatsapp {
  /** Nombre del proveedor para la consola. */
  readonly proveedor: string;
  enviarPlantilla(
    credenciales: CredencialesWhatsapp,
    mensaje: MensajePlantillaWhatsapp,
  ): Promise<{ id: string }>;
  /** «Probar conexión» y «Rotar» (RN-INT-03, RN-INT-02): una llamada real a Meta. */
  consultarNumero(credenciales: CredencialesWhatsapp): Promise<EstadoNumeroWhatsapp>;
}

/**
 * Fallo del proveedor de WhatsApp. `temporal`: vale la pena reintentar (red, 429, 5xx; RN-NOT-03).
 * `credencial`: Meta rechazó el token (401/403).
 */
export class ErrorProveedorWhatsapp extends Error {
  constructor(
    mensaje: string,
    readonly temporal: boolean,
    readonly credencial = false,
  ) {
    super(mensaje);
    this.name = 'ErrorProveedorWhatsapp';
  }
}

export const SERVICIO_WHATSAPP = Symbol('SERVICIO_WHATSAPP');

export function validarMensajeWhatsapp(m: MensajePlantillaWhatsapp): void {
  if (!/^51\d{9}$/.test(m.para)) throw new Error('Destino de WhatsApp inválido.');
  if (!/^[a-z0-9_]{1,512}$/.test(m.plantilla)) {
    throw new Error('Nombre de plantilla de WhatsApp inválido.');
  }
  const d = m.documento;
  if (d !== undefined) {
    if (d.nombre.trim() === '' || d.nombre.length > 240 || /[\r\n/\\]/.test(d.nombre)) {
      throw new Error('Nombre de documento de WhatsApp inválido.');
    }
    if (d.contenido.length === 0 || d.contenido.length > MAXIMO_DOCUMENTO_WHATSAPP) {
      throw new Error('El documento de WhatsApp está vacío o supera los 100 MB.');
    }
  }
}
