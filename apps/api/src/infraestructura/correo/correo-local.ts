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

  constructor(directorio: string) {
    this.directorio = resolve(directorio);
  }

  async enviar(mensaje: MensajeCorreo): Promise<{ id: string }> {
    validarMensaje(mensaje);
    const id = randomUUID();
    const registro = { id, fecha: new Date().toISOString(), ...mensaje };
    await mkdir(this.directorio, { recursive: true });
    await writeFile(join(this.directorio, `${id}.json`), JSON.stringify(registro, null, 2));
    this.enviados.push({ id, ...mensaje });
    this.logger.log(`Correo local guardado sin enviar (id=${id})`);
    return { id };
  }
}
