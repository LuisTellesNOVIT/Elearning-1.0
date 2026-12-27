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

  /** Solo para el superadmin, que ve todas: el guard ya lo comprobó. */
  deRegistro(id: string): Promise<{ clave: string | null }> {
    const de = { select: { aseguradora: { select: { clave: true } } } } as const;
    return this.bd.conSistema(async (tx) => {
      const where = { id };
      const marca =
        (await tx.empresa.findUnique({ where, ...de })) ??
        (await tx.curso.findFirst({ where: { id, aseguradora_id: { not: null } }, ...de })) ??
        (await tx.usuario.findFirst({ where: { id, aseguradora_id: { not: null } }, ...de })) ??
        (await tx.lead.findUnique({ where, ...de }));
      if (marca != null) return { clave: marca.aseguradora?.clave ?? null };
      const deEmpresa = { select: { empresa: de } } as const;
      const propio =
        (await tx.usuario.findUnique({ where, ...deEmpresa })) ??
        (await tx.curso.findUnique({ where, ...deEmpresa })) ??
        (await tx.certificado.findUnique({ where, ...deEmpresa })) ??
        (await tx.ruta.findUnique({ where, ...deEmpresa }));
      return { clave: propio?.empresa?.aseguradora.clave ?? null };
    });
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
