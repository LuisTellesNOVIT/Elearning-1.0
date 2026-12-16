import {
  ErrorProveedorCorreo,
  type MensajeCorreo,
  type ServicioCorreo,
} from '../infraestructura/correo/servicio-correo.js';
import {
  type CredencialesWhatsapp,
  ErrorProveedorWhatsapp,
  type EstadoNumeroWhatsapp,
  type MensajePlantillaWhatsapp,
  type ServicioWhatsapp,
} from '../infraestructura/whatsapp/servicio-whatsapp.js';
import type { RelojNotificaciones } from '../notificaciones/notificaciones.service.js';

/** Cómo responde el proveedor mientras está «fallando» (RN-NOT-03). */
export interface FallaProveedor {
  mensaje: string;
  /** Un fallo temporal se reintenta (red, 429, 5xx); uno definitivo deja el envío fallido. */
  temporal: boolean;
}

/** Cada intento que llegó al proveedor, con la hora del reloj controlable. */
export interface IntentoProveedor {
  canal: 'correo' | 'whatsapp';
  para: string;
  /** Remitente del correo (RN-NOT-06). */
  de?: string;
  asunto?: string;
  /** Plantilla de Meta del WhatsApp. */
  plantilla?: string;
  momento: string;
  /** Mensaje del error si el proveedor falló. */
  error?: string;
}

/**
 * Proveedores de mensajes de la e2e (T-55 #374): envuelven al correo y al WhatsApp locales, anotan
 * cada intento con la hora del reloj controlable y, si se indica, fallan como el proveedor
 * (CP-NOT-02, CP-NOT-09). Solo los usa `dist/api-controlada.js`.
 */
export class ProveedoresControlables {
  readonly intentos: IntentoProveedor[] = [];
  private readonly fallas: Record<'correo' | 'whatsapp', FallaProveedor | null> = {
    correo: null,
    whatsapp: null,
  };

  constructor(private readonly reloj: RelojNotificaciones) {}

  fallar(canal: 'correo' | 'whatsapp', falla: FallaProveedor | null): void {
    this.fallas[canal] = falla;
  }

  correo(interno: ServicioCorreo): ServicioCorreo {
    return {
      enviar: (mensaje: MensajeCorreo) => {
        const falla = this.fallas.correo;
        this.intentos.push({
          canal: 'correo',
          para: mensaje.para.join(', '),
          ...(mensaje.de !== undefined ? { de: mensaje.de } : {}),
          asunto: mensaje.asunto,
          momento: this.reloj.ahora().toISOString(),
          ...(falla !== null ? { error: falla.mensaje } : {}),
        });
        if (falla !== null) {
          return Promise.reject(new ErrorProveedorCorreo(falla.mensaje, falla.temporal));
        }
        return interno.enviar(mensaje);
      },
    };
  }

  whatsapp(interno: ServicioWhatsapp): ServicioWhatsapp {
    return {
      proveedor: interno.proveedor,
      enviarPlantilla: (c: CredencialesWhatsapp, mensaje: MensajePlantillaWhatsapp) => {
        const falla = this.fallas.whatsapp;
        this.intentos.push({
          canal: 'whatsapp',
          para: mensaje.para,
          plantilla: mensaje.plantilla,
          momento: this.reloj.ahora().toISOString(),
          ...(falla !== null ? { error: falla.mensaje } : {}),
        });
        if (falla !== null) {
          return Promise.reject(new ErrorProveedorWhatsapp(falla.mensaje, falla.temporal));
        }
        return interno.enviarPlantilla(c, mensaje);
      },
      consultarNumero: (c: CredencialesWhatsapp): Promise<EstadoNumeroWhatsapp> =>
        interno.consultarNumero(c),
    };
  }
}
