import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import {
  type CredencialesWhatsapp,
  ErrorProveedorWhatsapp,
  type EstadoNumeroWhatsapp,
  type MensajePlantillaWhatsapp,
  type ServicioWhatsapp,
  validarMensajeWhatsapp,
} from './servicio-whatsapp.js';

/**
 * WhatsApp local (desarrollo, CI y e2e): no envía nada; guarda cada mensaje como JSON en un
 * directorio, sin el token. Imita lo que la consola necesita de Meta, sin red:
 * - Un token que no tiene la forma de los de Meta («EAA…») se rechaza como lo haría Meta (401):
 *   así se prueba «Rotar» con una clave rechazada (CP-INT-11).
 * - Un id de número que empieza con «0» es un número sin verificar (CP-INT-07, RN-INT-06).
 */
export class WhatsappLocal implements ServicioWhatsapp {
  readonly proveedor = 'Meta Cloud API (simulado en local)';
  private readonly logger = new Logger('WhatsappLocal');
  private readonly directorio: string;
  readonly enviados: (MensajePlantillaWhatsapp & { id: string })[] = [];

  constructor(directorio: string) {
    this.directorio = resolve(directorio);
  }

  private exigirCredenciales(c: CredencialesWhatsapp): void {
    if (!/^EAA[A-Za-z0-9]{8,}$/.test(c.token)) {
      throw new ErrorProveedorWhatsapp('Meta rechazó la solicitud (HTTP 401).', false, true);
    }
    if (!/^\d{5,30}$/.test(c.numeroId)) {
      throw new ErrorProveedorWhatsapp('El id del número de WhatsApp no es válido.', false);
    }
  }

  async enviarPlantilla(
    c: CredencialesWhatsapp,
    m: MensajePlantillaWhatsapp,
  ): Promise<{ id: string }> {
    validarMensajeWhatsapp(m);
    this.exigirCredenciales(c);
    const id = `wamid.local.${randomUUID()}`;
    await mkdir(this.directorio, { recursive: true });
    // El documento queda con su nombre, tipo y tamaño; su contenido no se copia al JSON.
    const { documento, ...resto } = m;
    await writeFile(
      join(this.directorio, `${id}.json`),
      JSON.stringify(
        {
          id,
          fecha: new Date().toISOString(),
          numeroId: c.numeroId,
          ...resto,
          ...(documento === undefined
            ? {}
            : {
                documento: {
                  nombre: documento.nombre,
                  tipoContenido: documento.tipoContenido,
                  bytes: documento.contenido.length,
                },
              }),
        },
        null,
        2,
      ),
    );
    this.enviados.push({ id, ...m });
    this.logger.log(`WhatsApp local guardado sin enviar (id=${id})`);
    return { id };
  }

  consultarNumero(c: CredencialesWhatsapp): Promise<EstadoNumeroWhatsapp> {
    try {
      this.exigirCredenciales(c);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    return Promise.resolve({
      verificado: !c.numeroId.startsWith('0'),
      numero: null,
      nombreVisible: 'NOVIT Learning',
    });
  }
}
