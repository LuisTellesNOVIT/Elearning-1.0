import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  MENSAJE_ASESOR_INVALIDO,
  MENSAJE_CAPTCHA_LEAD,
  MENSAJE_LEAD_CERRADO,
  MENSAJE_LIMITE_LEADS,
  MENSAJE_MOTIVO_DESCARTE,
  MENSAJE_PRIVACIDAD_LEAD,
} from '@novit/reglas';
import type { Request, Response } from 'express';
import { ipDeSolicitud } from '../auditoria/auditoria.service.js';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, Publico, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { LeadsPublicoService } from './leads-publico.service.js';
import {
  ActualizarLeadDto,
  ConsultaLeadsDto,
  ConvertirLeadDto,
  CrearLeadPublicoDto,
  CrearNotaLeadDto,
  LeadConvertidoRespuesta,
  LeadDetalleRespuesta,
  LeadRecibidoRespuesta,
  ListaLeadsRespuesta,
  NotaLeadRespuesta,
} from './leads.dto.js';
import { LeadsService } from './leads.service.js';

const SIN_PERMISO = 'SIN_PERMISO: solo admin de aseguradora y superadmin (#58, CP-LEA-11).';
const FUERA_DEL_ALCANCE = 'NO_ENCONTRADO: el lead no existe o es de otra aseguradora (CP-LEA-11).';

/**
 * Formulario público de leads (07 §15, HU-S03 #92; RN-LEA-01, RN-LEA-02, RN-INT-16). Sin sesión.
 */
@ApiTags('leads')
@Controller('public/leads')
export class LeadsPublicoController {
  constructor(private readonly servicio: LeadsPublicoService) {}

  @Post()
  @Publico()
  @ApiOperation({
    summary:
      'Formulario para insertar en el sitio de FeSeguros (decisión #46, P-137 #258): empresa, contacto, correo, celular, rango de trabajadores y la privacidad obligatorios; cargo, RUC (RN-ORG-01) y mensaje opcionales; los utm de la URL; captcha. Si el RUC ya es cliente se llena lead.empresa_existente_id (RN-LEA-02). Avisa a todos los admin de aseguradora por correo, WhatsApp si lo aceptaron y la campana (RN-LEA-05). Con el flujo «Leads → cotización SCTR» activado, un lead con RUC que no es cliente se encola hacia CotizacionEmifast (RN-INT-16). Máximo 5 leads por IP por hora.',
  })
  @ApiCreatedResponse({ type: LeadRecibidoRespuesta })
  @ApiUnprocessableEntityResponse({
    description: `VALIDACION: «${MENSAJE_PRIVACIDAD_LEAD}» (CP-LEA-01), «El RUC no es válido.» (CP-LEA-03), captcha inválido «${MENSAJE_CAPTCHA_LEAD}» (CP-LEA-08) o un campo obligatorio; no se crea el lead.`,
  })
  @ApiTooManyRequestsResponse({
    description: `LIMITE «${MENSAJE_LIMITE_LEADS}», con Retry-After (CP-LEA-08).`,
  })
  async crear(
    @Body() dto: CrearLeadPublicoDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LeadRecibidoRespuesta> {
    res.setHeader('Cache-Control', 'no-store');
    return this.servicio.crear(dto, ipDeSolicitud(req));
  }
}

/** Bandeja de leads de la consola (07 §15, HU-S03 #92). Permiso `lead.gestionar`: AA y SA (#58). */
@ApiTags('leads')
@Controller('leads')
export class LeadsController {
  constructor(private readonly servicio: LeadsService) {}

  @Get()
  @RequierePermiso('lead.gestionar')
  @ApiOperation({
    summary:
      'Bandeja (P-137 #258): indicadores del alcance sin periodo (recibidos, sin atender, en seguimiento y convertidos); filtros estado, asesor (o sin_asesor), rango, ya_es_cliente y fechas de recepción (días de Lima); búsqueda por empresa, RUC o contacto sin mayúsculas ni tildes. Los más recientes primero, 50 por página. AA solo su aseguradora; SA todas (RN-ORG-02).',
  })
  @ApiOkResponse({ type: ListaLeadsRespuesta })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() consulta: ConsultaLeadsDto) {
    return this.servicio.listar(alcance, consulta);
  }

  @Get('exportar.csv')
  @RequierePermiso('lead.gestionar')
  @ApiOperation({
    summary:
      'CSV de la bandeja con los mismos filtros (P-137 #258): fecha de recepción, empresa, RUC, contacto, cargo, correo, celular, rango, estado, asesor, ya es cliente, motivo de descarte y fecha de conversión. Separador «;», UTF-8 con BOM y protegido contra fórmulas (T-30 #245). Queda en la auditoría.',
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'leads-AAAA-MM-DD.csv' })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  async exportar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() consulta: ConsultaLeadsDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const archivo = await this.servicio.exportar(alcance, consulta, ipDeSolicitud(req));
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(archivo.contenido, {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${archivo.nombre}"`,
      length: archivo.contenido.length,
    });
  }

  @Get(':id')
  @RequierePermiso('lead.gestionar')
  @ApiOperation({
    summary:
      'Detalle con sus notas, estado, asesor, «Ya es cliente» (con enlace a la empresa si está en el alcance), motivo de descarte, empresa creada y fecha de conversión (P-137 #258).',
  })
  @ApiOkResponse({ type: LeadDetalleRespuesta })
  @ApiNotFoundResponse({ description: FUERA_DEL_ALCANCE })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  detalle(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.servicio.detalle(alcance, id);
  }

  @Patch(':id')
  @RequierePermiso('lead.gestionar')
  @ApiOperation({
    summary:
      'Cambia el estado o el asesor (RN-LEA-03, RN-LEA-05). Quien lo pasa a en_seguimiento queda como asesor (decisión #46); el superadmin no. Descartar exige motivo, que queda en lead.motivo_descarte y como nota. Cada cambio de estado y de asesor crea una nota automática. Solo se reasigna a un admin_aseguradora activo de la misma aseguradora. «Convertido» va por POST /leads/{id}/convertir. Queda auditado.',
  })
  @ApiOkResponse({ type: LeadDetalleRespuesta })
  @ApiUnprocessableEntityResponse({
    description: `VALIDACION: «${MENSAJE_MOTIVO_DESCARTE}» (CP-LEA-05) o «${MENSAJE_ASESOR_INVALIDO}» (CP-LEA-11); el lead no cambia.`,
  })
  @ApiConflictResponse({
    description: `TRANSICION_INVALIDA: transición que no está en 08 (CP-LEA-05) · CONFLICTO «${MENSAJE_LEAD_CERRADO}»`,
  })
  @ApiNotFoundResponse({ description: FUERA_DEL_ALCANCE })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  actualizar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: ActualizarLeadDto,
    @Req() req: Request,
  ) {
    return this.servicio.actualizar(alcance, id, dto, ipDeSolicitud(req));
  }

  @Post(':id/notas')
  @RequierePermiso('lead.gestionar')
  @ApiOperation({
    summary:
      'Nota de seguimiento de 1 a 1,000 caracteres, con su autor y su fecha. Las notas no se editan ni se borran (P-137 #258).',
  })
  @ApiCreatedResponse({ type: NotaLeadRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: nota vacía o de más de 1,000.' })
  @ApiNotFoundResponse({ description: FUERA_DEL_ALCANCE })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  agregarNota(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: CrearNotaLeadDto,
  ) {
    return this.servicio.agregarNota(alcance, id, dto.texto);
  }

  @Post(':id/convertir')
  @HttpCode(HttpStatus.CREATED)
  @RequierePermiso('lead.gestionar')
  @ApiOperation({
    summary:
      'Convertir en empresa (RN-LEA-04, P-137 #258): solo desde en_seguimiento. El formulario y las validaciones del alta manual (POST /empresas, RN-ORG-08), con la aseguradora del lead. En una sola transacción: empresa con origen = lead, admin invitado (enlace de 7 días por correo), lead.empresa_id, estado convertido y la nota «Convertido en empresa».',
  })
  @ApiCreatedResponse({ type: LeadConvertidoRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: los campos que faltan o son inválidos, todos a la vez (CP-LEA-09).',
  })
  @ApiConflictResponse({
    description:
      'CONFLICTO «Ya existe una empresa con ese RUC.» y el lead sigue en seguimiento (CP-LEA-09) · CORREO_LIMITE (RN-ACT-05) · TRANSICION_INVALIDA si el lead no está en seguimiento.',
  })
  @ApiNotFoundResponse({ description: FUERA_DEL_ALCANCE })
  @ApiForbiddenResponse({ description: SIN_PERMISO })
  convertir(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: ConvertirLeadDto,
    @Req() req: Request,
  ) {
    return this.servicio.convertir(alcance, id, dto, ipDeSolicitud(req));
  }
}
