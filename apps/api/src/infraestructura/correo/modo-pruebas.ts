import { z } from 'zod';
import type { BaseDatos } from '../../base-datos/base-datos.js';
import type { Configuracion } from '../../configuracion/configuracion.js';
import { CorreoDestinoPruebas } from './correo-destino-pruebas.js';
import { type MensajeCorreo, type ServicioCorreo, validarMensaje } from './servicio-correo.js';

/** Lo que el modo de pruebas necesita del entorno. */
export type EntornoCorreo = Pick<
  Configuracion,
  'CORREO_DRIVER' | 'CORREO_PRUEBAS' | 'CORREO_REMITENTE' | 'CORREO_DOMINIO_VERIFICADO'
>;

export interface ModoPruebas {
  /** Encendido: todo correo va solo a `correo`. */
  activo: boolean;
  /** Buzón de pruebas: el configurado por NOVIT o CORREO_PRUEBAS. */
  correo: string | null;
}

const BUZON = z.email().max(120);
/** RN-NOT-10: un solo criterio de buzón válido, al guardarlo y al usarlo. */
export const esBuzonValido = (valor: unknown): valor is string => BUZON.safeParse(valor).success;

/** Lee `integracion.config` de la integración de correo; null si no hay fila. */
export type LectorConfigCorreo = () => Promise<unknown>;

/** RN-NOT-10: solo se puede apagar con el dominio de correo verificado. */
export const sePuedeApagar = (entorno: Pick<EntornoCorreo, 'CORREO_DOMINIO_VERIFICADO'>): boolean =>
  entorno.CORREO_DOMINIO_VERIFICADO === '1';

/**
 * RN-NOT-10 (T-135 #562): encendido salvo que NOVIT lo haya apagado con el dominio verificado. Ante
 * cualquier duda (sin fila, sin valor, valor que no es booleano) queda encendido.
 */
export function resolverModoPruebas(config: unknown, entorno: EntornoCorreo): ModoPruebas {
  const c =
    typeof config === 'object' && config !== null ? (config as Record<string, unknown>) : {};
  return {
    activo: !(c.modo_pruebas === false && sePuedeApagar(entorno)),
    correo: esBuzonValido(c.correo_pruebas) ? c.correo_pruebas : (entorno.CORREO_PRUEBAS ?? null),
  };
}

/** Lector de la integración de correo de la plataforma, con el contexto del sistema. */
export function lectorConfigCorreo(bd: Pick<BaseDatos, 'conSistema'>): LectorConfigCorreo {
  return () =>
    bd.conSistema(async (tx) => {
      const fila = await tx.integracion.findFirst({
        where: { tipo: 'correo', aseguradora_id: null },
        select: { config: true },
      });
      return fila?.config ?? null;
    });
}

/**
 * Última capa de SERVICIO_CORREO: lee el modo en cada envío, así un cambio rige desde el siguiente
 * correo. Encendido, redirige con CorreoDestinoPruebas (T-134: con un proveedor real sale desde
 * CORREO_REMITENTE). Si no se puede leer el modo, está encendido.
 */
export class CorreoConModoPruebas implements ServicioCorreo {
  constructor(
    readonly interno: ServicioCorreo,
    private readonly entorno: EntornoCorreo,
    private readonly leerConfig: LectorConfigCorreo,
  ) {}

  async enviar(mensaje: MensajeCorreo): Promise<{ id: string }> {
    validarMensaje(mensaje);
    let config: unknown = null;
    try {
      config = await this.leerConfig();
    } catch {
      // Sin poder leer el modo, está encendido.
    }
    const modo = resolverModoPruebas(config, this.entorno);
    if (!modo.activo) return this.interno.enviar(mensaje);
    const local = this.entorno.CORREO_DRIVER === 'local';
    if (modo.correo === null) {
      // Desarrollo sin buzón: el correo queda como JSON local, sin salir a nadie.
      if (local) return this.interno.enviar(mensaje);
      throw new Error('El modo de pruebas del correo no tiene un buzón: el correo no sale.');
    }
    return new CorreoDestinoPruebas(
      this.interno,
      modo.correo,
      local ? undefined : this.entorno.CORREO_REMITENTE,
    ).enviar(mensaje);
  }
}
