import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import {
  ErrorProveedorCorreo,
  type MensajeCorreo,
  type ServicioCorreo,
  validarMensaje,
} from './servicio-correo.js';

/** Forma de las claves de Resend. Con otra, el correo local responde como el proveedor (401). */
const CLAVE_PROVEEDOR = /^re_[A-Za-z0-9_]{8,}$/;

/**
 * Correo local: no envía nada. Guarda cada mensaje como JSON en un directorio
 * para revisarlo y registra solo el id, sin direcciones ni asunto. Sin red.
 *
 * Con la clave de la integración (`credencial`, HU-S04 #75) imita al proveedor: una clave sin la
 * forma de las de Resend («re_…») se rechaza, así se prueba «Rotar» con una clave mala (CP-INT-11).
 * La clave nunca se guarda en el JSON.
 */
export class CorreoLocal implements ServicioCorreo {
  private readonly logger = new Logger('CorreoLocal');
  private readonly directorio: string;
  readonly enviados: (MensajeCorreo & { id: string })[] = [];
  /** Como el proveedor: la misma clave de idempotencia no se envía dos veces (T-24 #193). */
  private readonly porClave = new Map<string, string>();

  constructor(directorio: string) {
    this.directorio = resolve(directorio);
  }

  async enviar(mensaje: MensajeCorreo): Promise<{ id: string }> {
    validarMensaje(mensaje);
    if (mensaje.credencial !== undefined && !CLAVE_PROVEEDOR.test(mensaje.credencial)) {
      throw new ErrorProveedorCorreo('El proveedor de correo rechazó la clave (HTTP 401).', false);
    }
    const repetido =
      mensaje.claveIdempotencia !== undefined
        ? this.porClave.get(mensaje.claveIdempotencia)
        : undefined;
    if (repetido !== undefined) return { id: repetido };
    const id = randomUUID();
    if (mensaje.claveIdempotencia !== undefined) this.porClave.set(mensaje.claveIdempotencia, id);
    // Los adjuntos se guardan solo con su nombre, tipo y tamaño.
    // La clave del proveedor (HU-S04 #75) nunca se escribe.
    const { adjuntos, ...conCredencial } = mensaje;
    const resto: Omit<typeof conCredencial, 'credencial'> & { credencial?: string } = {
      ...conCredencial,
    };
    delete resto.credencial;
    const registro = {
      id,
      fecha: new Date().toISOString(),
      ...resto,
      ...(adjuntos !== undefined
        ? {
            adjuntos: adjuntos.map((a) => ({
              nombre: a.nombre,
              tipoContenido: a.tipoContenido,
              bytes: a.contenido.byteLength,
            })),
          }
        : {}),
    };
    await mkdir(this.directorio, { recursive: true });
    await writeFile(join(this.directorio, `${id}.json`), JSON.stringify(registro, null, 2));
    this.enviados.push({ id, ...resto, ...(adjuntos !== undefined ? { adjuntos } : {}) });
    this.logger.log(`Correo local guardado sin enviar (id=${id})`);
    return { id };
  }
}
