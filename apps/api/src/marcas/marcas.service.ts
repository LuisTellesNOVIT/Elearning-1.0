import { Injectable } from '@nestjs/common';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CONTEXTO_PUBLICO } from '../certificacion/certificados/certificados.service.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { MarcaRespuesta, MarcaResumenRespuesta } from './marcas.dto.js';

/**
 * Marcas de la plataforma (T-172 #625): lo que la página de ingreso necesita antes de la sesión. Lee
 * `marcas_activas` (SECURITY DEFINER), que solo devuelve los campos públicos de las activas.
 */
@Injectable()
export class MarcasService {
  constructor(private readonly bd: BaseDatos) {}

  async listar(): Promise<MarcaResumenRespuesta[]> {
    return (await this.activas()).map(({ clave, razon_social, nombre_portal }) => ({
      clave,
      razon_social,
      nombre_portal,
    }));
  }

  async obtener(clave: string): Promise<MarcaRespuesta> {
    const marca = (await this.activas()).find((m) => m.clave === clave);
    if (marca === undefined) throw noEncontrado();
    return marca;
  }

  private activas(): Promise<MarcaRespuesta[]> {
    return this.bd.conContexto(
      CONTEXTO_PUBLICO,
      (tx) => tx.$queryRaw<MarcaRespuesta[]>`
        SELECT clave, tipo::text AS tipo, razon_social, nombre_portal, whatsapp_soporte
        FROM marcas_activas()`,
    );
  }
}
