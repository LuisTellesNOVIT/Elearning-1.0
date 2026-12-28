import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CLAVE_MARCA_REGEX,
  ESTADOS_LEAD,
  RANGOS_TRABAJADORES,
  RUBROS_EMPRESA,
} from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  Allow,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import {
  AdminInicialDto,
  ClienteFilaRespuesta,
  AdminNombradoRespuesta,
} from '../organizacion/clientes.dto.js';
import { EsFechaCalendario } from '../comun/fecha-calendario.js';

// Leads FeSeguros (HU-S03 #92; 07 §15, P-137 #258, P-138 #259).

const TEXTO = { message: 'Debe ser un texto.' };
const LARGO = { message: 'El texto es demasiado largo.' };
const FECHA = { message: 'Usa la fecha con el formato AAAA-MM-DD.' };

// ── POST /public/leads ─────────────────────────────────────────────────────────

/**
 * Formulario público (RN-LEA-01). Los campos se validan juntos en el servicio para devolver todos los
 * errores a la vez, como el alta manual.
 */
export class CrearLeadPublicoDto {
  @ApiProperty({ example: 'Constructora Los Andes S.A.C.', maxLength: 150 })
  @Allow()
  empresa_nombre?: unknown;

  @ApiPropertyOptional({ example: '20601234565', description: 'Opcional; RN-ORG-01 si viene.' })
  @Allow()
  ruc?: unknown;

  @ApiProperty({ example: 'Milagros Paredes', maxLength: 100 })
  @Allow()
  contacto_nombre?: unknown;

  @ApiPropertyOptional({ example: 'Jefa de SST', maxLength: 80 })
  @Allow()
  cargo?: unknown;

  @ApiProperty({ example: 'milagros.paredes@losandes.pe' })
  @Allow()
  email?: unknown;

  @ApiProperty({ example: '987650001', description: '9 dígitos; admite el prefijo +51.' })
  @Allow()
  celular?: unknown;

  @ApiProperty({ enum: RANGOS_TRABAJADORES, example: '51_200' })
  @Allow()
  rango_trabajadores?: unknown;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Allow()
  mensaje?: unknown;

  @ApiProperty({ example: true, description: 'Obligatorio true (Ley 29733, RN-LEA-01).' })
  @Allow()
  acepta_privacidad?: unknown;

  @ApiProperty({
    example: 'prueba-captcha-ok',
    description:
      'Respuesta del captcha. En local y en CI, el captcha de prueba acepta «prueba-captcha-ok»; en Vercel, el token del proveedor que elija NOVIT (#46).',
  })
  @Allow()
  captcha?: unknown;

  @ApiPropertyOptional({
    example: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'sctr-2026' },
    description:
      'Los utm de la URL del formulario (utm_source, utm_medium, utm_campaign, utm_term, utm_content).',
  })
  @Allow()
  utm?: unknown;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Aseguradora del formulario. Sin él ni `marca`, la única activa o, si hay varias, la predeterminada (FeSeguros).',
  })
  @IsOptional()
  @IsUUID('all', { message: 'El formulario no es válido.' })
  aseguradora_id?: string;

  @ApiPropertyOptional({
    example: 'feseguros',
    description: 'Clave de la marca de la página (T-172), en lugar de `aseguradora_id`.',
  })
  @IsOptional()
  @Matches(CLAVE_MARCA_REGEX, { message: 'La marca no es válida.' })
  marca?: string;
}

export class LeadRecibidoRespuesta {
  @ApiProperty({ example: '¡Gracias! Un asesor de FeSeguros te contactará pronto.' })
  mensaje: string;
}

// ── GET /leads y GET /leads/exportar.csv ──────────────────────────────────────

export class ConsultaLeadsDto {
  @ApiPropertyOptional({ enum: ESTADOS_LEAD, description: '«Sin atender» es nuevo.' })
  @IsOptional()
  @IsIn(ESTADOS_LEAD, { message: 'Elige un estado válido.' })
  estado?: (typeof ESTADOS_LEAD)[number];

  @ApiPropertyOptional({
    description: 'Id del asesor, o «sin_asesor» para los que no tienen.',
    example: 'sin_asesor',
  })
  @IsOptional()
  @Matches(/^(sin_asesor|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i, {
    message: 'Elige un asesor válido.',
  })
  asesor?: string;

  @ApiPropertyOptional({ enum: RANGOS_TRABAJADORES })
  @IsOptional()
  @IsIn(RANGOS_TRABAJADORES, { message: 'Elige un rango válido.' })
  rango?: (typeof RANGOS_TRABAJADORES)[number];

  @ApiPropertyOptional({ enum: ['si', 'no'], description: '«Ya es cliente» (RN-LEA-02).' })
  @IsOptional()
  @IsIn(['si', 'no'], { message: 'Elige sí o no.' })
  ya_es_cliente?: 'si' | 'no';

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Recibidos desde ese día de Lima.' })
  @IsOptional()
  @EsFechaCalendario(FECHA.message)
  desde?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Recibidos hasta ese día de Lima.' })
  @IsOptional()
  @EsFechaCalendario(FECHA.message)
  hasta?: string;

  @ApiPropertyOptional({
    description: 'Busca en la empresa, el RUC o el contacto, sin mayúsculas ni tildes.',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(150, LARGO)
  q?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La página es un número.' })
  @Min(1, { message: 'La página es un número.' })
  page?: number;
}

export class PersonaLeadRespuesta {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Carlos Mendoza' })
  nombre: string;
}

export class AsesorDisponibleRespuesta extends PersonaLeadRespuesta {
  @ApiProperty({ format: 'uuid' })
  aseguradora_id: string;
}

export class EmpresaDelLeadRespuesta {
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Null si la empresa es de otra aseguradora (RN-ORG-02).',
  })
  id: string | null;

  @ApiProperty({
    example: 'Empresa Andina S.A.C.',
    nullable: true,
    type: String,
    description: 'Null si la empresa es de otra aseguradora (RN-ORG-02).',
  })
  razon_social: string | null;

  @ApiProperty({ description: 'Si quien consulta la puede abrir en «Clientes» (RN-ORG-02).' })
  en_alcance: boolean;
}

export class LeadFilaRespuesta {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  aseguradora_id: string;

  @ApiProperty()
  empresa_nombre: string;

  @ApiProperty({ type: String, nullable: true })
  ruc: string | null;

  @ApiProperty()
  contacto_nombre: string;

  @ApiProperty({ type: String, nullable: true })
  cargo: string | null;

  @ApiProperty()
  email: string;

  @ApiProperty({ example: '987650001' })
  celular: string;

  @ApiProperty({ example: 'https://wa.me/51987650001', description: 'RN-LEA-05.' })
  whatsapp_url: string;

  @ApiProperty({ enum: RANGOS_TRABAJADORES })
  rango_trabajadores: string;

  @ApiProperty({ enum: ESTADOS_LEAD })
  estado: string;

  @ApiProperty({ type: PersonaLeadRespuesta, nullable: true })
  asesor: PersonaLeadRespuesta | null;

  @ApiProperty({
    type: EmpresaDelLeadRespuesta,
    nullable: true,
    description: '«Ya es cliente» (lead.empresa_existente_id, RN-LEA-02).',
  })
  ya_es_cliente: EmpresaDelLeadRespuesta | null;

  @ApiProperty({ format: 'date-time', description: 'Fecha de recepción.' })
  creado_en: string;
}

export class IndicadoresLeadsRespuesta {
  @ApiProperty({ description: 'Todos los leads del alcance.' })
  recibidos: number;

  @ApiProperty({ description: 'Estado nuevo.' })
  sin_atender: number;

  @ApiProperty()
  en_seguimiento: number;

  @ApiProperty()
  convertidos: number;
}

export class ListaLeadsRespuesta {
  @ApiProperty({
    type: IndicadoresLeadsRespuesta,
    description: 'Del alcance, sin filtros ni periodo.',
  })
  indicadores: IndicadoresLeadsRespuesta;

  @ApiProperty({ type: [LeadFilaRespuesta] })
  datos: LeadFilaRespuesta[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  pagina: number;

  @ApiProperty({ example: 50 })
  por_pagina: number;

  @ApiProperty({
    type: [AsesorDisponibleRespuesta],
    description: 'Admin de aseguradora activos del alcance: filtro y reasignación (RN-LEA-05).',
  })
  asesores: AsesorDisponibleRespuesta[];
}

// ── GET /leads/{id} ────────────────────────────────────────────────────────────

export class NotaLeadRespuesta {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  texto: string;

  @ApiProperty({ type: PersonaLeadRespuesta })
  autor: PersonaLeadRespuesta;

  @ApiProperty({ format: 'date-time' })
  creado_en: string;
}

export class LeadDetalleRespuesta extends LeadFilaRespuesta {
  @ApiProperty({ type: String, nullable: true })
  mensaje: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'RN-LEA-03.' })
  motivo_descarte: string | null;

  @ApiProperty({ type: Object, nullable: true })
  utm: Record<string, string> | null;

  @ApiProperty({
    type: EmpresaDelLeadRespuesta,
    nullable: true,
    description: 'Empresa creada al convertir (RN-LEA-04).',
  })
  empresa: EmpresaDelLeadRespuesta | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  convertido_en: string | null;

  @ApiProperty({ type: [NotaLeadRespuesta], description: 'De la más antigua a la más reciente.' })
  notas: NotaLeadRespuesta[];

  @ApiProperty({ type: [AsesorDisponibleRespuesta] })
  asesores: AsesorDisponibleRespuesta[];
}

// ── PATCH /leads/{id} ──────────────────────────────────────────────────────────

export class ActualizarLeadDto {
  @ApiPropertyOptional({
    enum: ESTADOS_LEAD,
    description:
      '08 lead.estado: nuevo → en_seguimiento, nuevo | en_seguimiento → descartado. Convertido va por POST /leads/{id}/convertir.',
  })
  @IsOptional()
  @IsIn(ESTADOS_LEAD, { message: 'Elige un estado válido.' })
  estado?: (typeof ESTADOS_LEAD)[number];

  @ApiPropertyOptional({ format: 'uuid', description: 'Reasigna el asesor (RN-LEA-05).' })
  @IsOptional()
  @IsUUID('all', { message: 'Elige un asesor válido.' })
  asesor_id?: string;

  @ApiPropertyOptional({ maxLength: 300, description: 'Obligatorio al descartar (RN-LEA-03).' })
  @Allow()
  motivo_descarte?: unknown;
}

// ── POST /leads/{id}/notas ─────────────────────────────────────────────────────

export class CrearNotaLeadDto {
  @ApiProperty({ example: 'Llamar el lunes', maxLength: 1000 })
  @Allow()
  texto?: unknown;
}

// ── POST /leads/{id}/convertir ─────────────────────────────────────────────────

export class ConvertirLeadDto {
  @ApiProperty({ example: '20603456786', description: 'RN-ORG-01; el del lead si vino.' })
  @Allow()
  ruc?: unknown;

  @ApiProperty({ example: 'Transportes Cóndor S.A.C.', maxLength: 150 })
  @Allow()
  razon_social?: unknown;

  @ApiProperty({ enum: RUBROS_EMPRESA, example: 'servicios' })
  @Allow()
  rubro?: unknown;

  @ApiProperty({ type: AdminInicialDto, description: 'Admin inicial: queda invitado (RN-ORG-08).' })
  @Allow()
  admin?: unknown;
}

export class LeadConvertidoRespuesta {
  @ApiProperty({ format: 'uuid' })
  lead_id: string;

  @ApiProperty({ example: 'convertido' })
  estado: string;

  @ApiProperty({ type: ClienteFilaRespuesta })
  empresa: ClienteFilaRespuesta;

  @ApiProperty({ type: AdminNombradoRespuesta })
  admin: AdminNombradoRespuesta;
}
