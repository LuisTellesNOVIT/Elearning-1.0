import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EVENTOS_AUTOMATIZACION, type EventoAutomatizacion } from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

// HU-A08 (#81): DTO de GET · POST · PATCH /automatizaciones y GET /envios (07 §12; P-112 #211 y
// P-113 #212). Los días y el mensaje del catálogo se validan en el servicio con las reglas de
// @novit/reglas (validarAutomatizacion), para dar el mismo 422 que la pantalla.

const UUID_MENSAJE = 'Debe ser un identificador válido.';
const ESTADOS_ENVIO = [
  'en_cola',
  'enviado',
  'entregado',
  'leido',
  'rebotado',
  'fallido',
  'cancelado',
] as const;

export class FiltroAutomatizacionesDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Solo el superadmin: las de una empresa. Sin ella ve todas.',
  })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  empresa_id?: string;
}

export class CrearAutomatizacionDto {
  @ApiProperty({ maxLength: 100, example: 'Bienvenida al curso' })
  @IsString({ message: 'Escribe el nombre de la automatización.' })
  @MaxLength(200, { message: 'El nombre admite hasta 100 caracteres.' })
  nombre!: string;

  @ApiProperty({ enum: EVENTOS_AUTOMATIZACION })
  @IsIn(EVENTOS_AUTOMATIZACION, { message: 'Elige el evento.' })
  evento!: EventoAutomatizacion;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: 90,
    description:
      'Desfase en días (P-112): de 1 a 90 y obligatorio en curso_por_vencer, certificado_por_vencer e inactividad; de 0 a 90 en matricula_creada y curso_desaprobado (sin él, 0 = en el momento). Fuera de rango, 422.',
  })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsInt({ message: 'Los días deben ser un número entero.' })
  dias?: number | null;

  @ApiProperty({
    format: 'uuid',
    description:
      'Mensaje del catálogo del evento: la variante de correo de una plantilla automatizacion_<evento> (P-113). Otro mensaje, 422.',
  })
  @IsUUID('all', { message: 'Elige el mensaje.' })
  plantilla_id!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  activa?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Solo el superadmin, y obligatoria para él: la empresa de la automatización.',
  })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  empresa_id?: string;
}

/** PATCH: el evento no cambia (los envíos ya hechos son de ese evento); se crea otra. */
export class ActualizarAutomatizacionDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString({ message: 'Escribe el nombre de la automatización.' })
  @MaxLength(200, { message: 'El nombre admite hasta 100 caracteres.' })
  nombre?: string;

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0, maximum: 90 })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsInt({ message: 'Los días deben ser un número entero.' })
  dias?: number | null;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Otro mensaje del catálogo del mismo evento.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Elige el mensaje.' })
  plantilla_id?: string;

  @ApiPropertyOptional({ description: 'false la desactiva: no hay DELETE (P-112).' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  activa?: boolean;
}

export class MensajeAutomatizacionRespuesta {
  @ApiProperty({ format: 'uuid', description: 'Variante de correo (automatizacion.plantilla_id).' })
  plantilla_id!: string;
  @ApiProperty({ example: 'automatizacion_inactividad' }) clave!: string;
  @ApiProperty({ example: 'Te esperamos en la Escuela de Prevención' }) asunto!: string;
  @ApiProperty({ description: 'Cuerpo del correo con sus {{variables}}.' }) cuerpo_correo!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Cuerpo de la variante de WhatsApp, si existe (P-113).',
  })
  cuerpo_whatsapp!: string | null;
  @ApiProperty({
    description:
      'La variante de WhatsApp está activa y aprobada por Meta (RN-NOT-04). Si no, sale por correo.',
  })
  whatsapp_aprobado!: boolean;
}

export class CatalogoEventoRespuesta {
  @ApiProperty({ enum: EVENTOS_AUTOMATIZACION }) evento!: string;
  @ApiProperty({ example: 'Inactividad' }) etiqueta!: string;
  @ApiProperty({ description: 'Si los días son obligatorios (de 1 a 90).' })
  dias_obligatorios!: boolean;
  @ApiProperty({ type: [MensajeAutomatizacionRespuesta] })
  mensajes!: MensajeAutomatizacionRespuesta[];
}

export class AutomatizacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) empresa_id!: string;
  @ApiProperty({ example: 'Te extrañamos' }) nombre!: string;
  @ApiProperty({ enum: EVENTOS_AUTOMATIZACION }) evento!: string;
  @ApiProperty({ type: Number, nullable: true, example: 7 }) dias!: number | null;
  @ApiProperty({
    example: 'Cuando el trabajador pasa 7 días sin avanzar en su curso',
    description: 'La regla en palabras.',
  })
  descripcion!: string;
  @ApiProperty({ type: MensajeAutomatizacionRespuesta }) mensaje!: MensajeAutomatizacionRespuesta;
  @ApiProperty() activa!: boolean;
  @ApiProperty({ description: 'Envíos por correo o WhatsApp que generó.' }) envios!: number;
  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  ultimo_envio!: string | null;
  @ApiProperty({ format: 'date-time' }) creado_en!: string;
}

export class ListaAutomatizacionesRespuesta {
  @ApiProperty({ type: [AutomatizacionRespuesta] }) datos!: AutomatizacionRespuesta[];
  @ApiProperty({
    type: [CatalogoEventoRespuesta],
    description: 'Mensajes que se pueden elegir en cada evento, con su vista previa (P-113).',
  })
  catalogo!: CatalogoEventoRespuesta[];
}

export class ConsultaEnviosDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Solo el superadmin: una empresa.' })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  empresa_id?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Solo los envíos de una automatización.' })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  automatizacion_id?: string;

  @ApiPropertyOptional({ enum: ['correo', 'whatsapp'] })
  @IsOptional()
  @IsIn(['correo', 'whatsapp'], { message: 'Elige el canal.' })
  canal?: 'correo' | 'whatsapp';

  @ApiPropertyOptional({ enum: ESTADOS_ENVIO })
  @IsOptional()
  @IsIn(ESTADOS_ENVIO, { message: 'Elige un estado de la lista.' })
  estado?: (typeof ESTADOS_ENVIO)[number];

  @ApiPropertyOptional({ minimum: 1, default: 1, description: '50 por página.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;
}

export class EnvioRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'date-time' }) creado_en!: string;
  @ApiProperty({ format: 'date-time' }) actualizado_en!: string;
  @ApiProperty({ type: String, nullable: true, example: 'Juan Quispe' })
  destinatario!: string | null;
  @ApiProperty({ example: 'ju•••@andina.pe', description: 'Correo o celular enmascarado.' })
  destino!: string;
  @ApiProperty({ enum: ['correo', 'whatsapp'] }) canal!: string;
  @ApiProperty({ example: 'automatizacion_inactividad' }) plantilla!: string;
  @ApiProperty({ enum: ESTADOS_ENVIO }) estado!: string;
  @ApiProperty({ example: 'Enviado' }) estado_etiqueta!: string;
  @ApiProperty({ description: 'Intentos hechos (RN-NOT-03: hasta 3 reintentos).' })
  intentos!: number;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty({
    nullable: true,
    description: 'La automatización que lo generó, si la hay.',
    example: { id: '7f6c…', nombre: 'Te extrañamos' },
  })
  automatizacion!: { id: string; nombre: string } | null;
}

export class ListaEnviosRespuesta {
  @ApiProperty({ type: [EnvioRespuesta] }) datos!: EnvioRespuesta[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty({ example: 50 }) por_pagina!: number;
}
