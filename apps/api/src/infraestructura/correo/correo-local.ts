import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import { type MensajeCorreo, type ServicioCorreo, validarMensaje } from './servicio-correo.js';

/**
 * Correo local: no envía nada. Guarda cada mensaje como JSON en un directorio
 * para revisarlo y registra solo el id, sin direcciones ni asunto. Sin red.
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
    const repetido =
      mensaje.claveIdempotencia !== undefined
        ? this.porClave.get(mensaje.claveIdempotencia)
        : undefined;
    if (repetido !== undefined) return { id: repetido };
    const id = randomUUID();
    if (mensaje.claveIdempotencia !== undefined) this.porClave.set(mensaje.claveIdempotencia, id);
    // Los adjuntos se guardan solo con su nombre, tipo y tamaño.
    const { adjuntos, ...resto } = mensaje;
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
    this.enviados.push({ id, ...mensaje });
    this.logger.log(`Correo local guardado sin enviar (id=${id})`);
    return { id };
  }
}
