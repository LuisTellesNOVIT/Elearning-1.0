import { Body, Controller, Get, Injectable, Patch, Req } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { registrarAuditoria } from '@novit/db';
import { celularNacional } from '@novit/reglas';
import { IsBoolean } from 'class-validator';
import type { Request } from 'express';
import { BaseDatos } from '../base-datos/base-datos.js';
import { errorValidacion } from '../comun/errores-negocio.js';
import { AlcanceActual, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { noEncontrado } from '../seguridad/index.js';

export const MENSAJE_SIN_CELULAR =
  'Para recibir WhatsApp necesitas un celular registrado. Agrégalo en Mis datos.';

export class PreferenciasDto {
  @ApiProperty({ description: 'Acepto recibir mensajes por WhatsApp (RN-NOT-05).' })
  @IsBoolean({ message: 'Indica si aceptas recibir WhatsApp.' })
  acepta_whatsapp!: boolean;
}

export class PreferenciasRespuesta {
  @ApiProperty() acepta_whatsapp!: boolean;
  @ApiProperty({ nullable: true, type: String }) fecha_aceptacion_whatsapp!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Celular registrado (sin editar).' })
  celular!: string | null;
}

/**
 * Consentimiento de WhatsApp de la propia persona (decisión #3, RN-NOT-05): queda la fecha y quién
 * lo registró (ella misma, decisión #12) y la auditoría con el antes y el después.
 */
@Injectable()
export class PreferenciasService {
  constructor(private readonly bd: BaseDatos) {}

  /**
   * Con la RLS de la persona (T-29 #244, B13 de #95): la de su empresa (TR, SU y AE) o la de su
   * aseguradora (AA, HU-T12 #89). La RLS deja ver la propia fila; no hace falta el sistema.
   */
  async leer(alcance: AlcanceSolicitud): Promise<PreferenciasRespuesta> {
    const u = await this.bd.conAlcance(alcance, (tx) =>
      tx.usuario.findFirst({
        where: { id: alcance.usuario_id, eliminado_en: null },
        select: { acepta_whatsapp: true, fecha_aceptacion_whatsapp: true, celular: true },
      }),
    );
    if (u === null) throw noEncontrado();
    return {
      acepta_whatsapp: u.acepta_whatsapp,
      fecha_aceptacion_whatsapp: u.fecha_aceptacion_whatsapp?.toISOString() ?? null,
      celular: u.celular,
    };
  }

  async cambiar(
    alcance: AlcanceSolicitud,
    dto: PreferenciasDto,
    ip: string | undefined,
  ): Promise<PreferenciasRespuesta> {
    const usuarioId = alcance.usuario_id;
    const ahora = new Date();
    await this.bd.conAlcance(alcance, async (tx) => {
      const u = await tx.usuario.findFirst({
        where: { id: usuarioId, eliminado_en: null },
        select: { acepta_whatsapp: true, celular: true, empresa_id: true },
      });
      if (u === null) throw noEncontrado();
      if (dto.acepta_whatsapp && (u.celular === null || celularNacional(u.celular) === null)) {
        throw errorValidacion([
          { campo: 'acepta_whatsapp', codigo: 'RN-NOT-05', mensaje: MENSAJE_SIN_CELULAR },
        ]);
      }
      if (u.acepta_whatsapp === dto.acepta_whatsapp) return;
      await tx.usuario.update({
        where: { id: usuarioId },
        data: {
          acepta_whatsapp: dto.acepta_whatsapp,
          fecha_aceptacion_whatsapp: dto.acepta_whatsapp ? ahora : null,
          whatsapp_registrado_por: usuarioId,
        },
      });
      await registrarAuditoria(tx, {
        usuario_id: usuarioId,
        empresa_id: u.empresa_id,
        accion: 'usuario.consentimiento_whatsapp',
        entidad: 'usuario',
        entidad_id: usuarioId,
        antes: { acepta_whatsapp: u.acepta_whatsapp },
        despues: { acepta_whatsapp: dto.acepta_whatsapp, origen: 'perfil' },
        ip: ip ?? null,
      });
    });
    return this.leer(alcance);
  }
}

/**
 * `/me/preferencias` (07 §12; HU-S04 #75, P-106 #204 punto 4). Roles TR, SU y AE; con HU-T12 (#89,
 * P-135 #256) también AA, para aceptar el aviso de leads por WhatsApp. El superadmin no recibe
 * WhatsApp: 403.
 */
@ApiTags('notificaciones')
@Controller('me/preferencias')
@RequiereRol('trabajador', 'supervisor', 'admin_empresa', 'admin_aseguradora')
export class PreferenciasController {
  constructor(private readonly servicio: PreferenciasService) {}

  @Get()
  @ApiOperation({
    summary:
      'Mis preferencias de notificación: consentimiento de WhatsApp y el celular registrado.',
  })
  @ApiOkResponse({ type: PreferenciasRespuesta })
  leer(@AlcanceActual() alcance: AlcanceSolicitud): Promise<PreferenciasRespuesta> {
    return this.servicio.leer(alcance);
  }

  @Patch()
  @ApiOperation({
    summary:
      'Da o retira el consentimiento de WhatsApp. Queda la fecha y quién lo registró (decisión #12, RN-NOT-05).',
  })
  @ApiOkResponse({ type: PreferenciasRespuesta })
  @ApiUnprocessableEntityResponse({ description: `VALIDACION: «${MENSAJE_SIN_CELULAR}»` })
  cambiar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: PreferenciasDto,
    @Req() req: Request,
  ): Promise<PreferenciasRespuesta> {
    return this.servicio.cambiar(alcance, dto, req.ip);
  }
}
