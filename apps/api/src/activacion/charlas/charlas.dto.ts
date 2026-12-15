import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  LIMITES_PANEL,
  MENSAJES_PANEL,
  TIPOS_CHARLA,
  type TipoCharla,
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const UUID_VALIDO = { message: 'Debe ser un identificador válido.' };
const OBLIGATORIO = 'Este campo es obligatorio.';
const TIPO_DOC = 'Elige DNI, carné de extranjería o pasaporte.';
const ESTADOS_CHARLA = ['abierta', 'cerrada', 'anulada'] as const;

/** Asistente por documento (RN-ACT-12, decisión #39). El formato por tipo lo valida el servicio. */
export class AsistenteDto {
  @ApiProperty({ enum: TIPOS_DOCUMENTO, default: 'dni' })
  @IsIn([...TIPOS_DOCUMENTO], { message: TIPO_DOC })
  tipo_documento: TipoDocumento;

  @ApiProperty({ example: '45781236' })
  @IsString({ message: OBLIGATORIO })
  @MinLength(1, { message: OBLIGATORIO })
  @MaxLength(20, { message: OBLIGATORIO })
  nro_documento: string;
}

export class CrearCharlaDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Curso de la charla (el curso base en el piloto, #16).',
  })
  @IsUUID('all', UUID_VALIDO)
  curso_id: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Sede de la charla. Obligatoria para el supervisor: la suya (decisión #58).',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  sede_id?: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-14T15:00:00-05:00' })
  @IsISO8601({ strict: true }, { message: 'Escribe una fecha y hora válidas.' })
  fecha: string;

  @ApiProperty({ minimum: LIMITES_PANEL.duracionMinima, maximum: LIMITES_PANEL.duracionMaxima })
  @Type(() => Number)
  @IsInt({ message: MENSAJES_PANEL.duracionCharla })
  @Min(LIMITES_PANEL.duracionMinima, { message: MENSAJES_PANEL.duracionCharla })
  @Max(LIMITES_PANEL.duracionMaxima, { message: MENSAJES_PANEL.duracionCharla })
  duracion_min: number;

  @ApiProperty({ enum: TIPOS_CHARLA, description: 'RM 050-2013-TR (decisión #40).' })
  @IsIn([...TIPOS_CHARLA], { message: 'Elige inducción, capacitación, entrenamiento o simulacro.' })
  tipo: TipoCharla;

  @ApiProperty({ maxLength: LIMITES_PANEL.temaMaximo })
  @IsString({ message: MENSAJES_PANEL.temaCharla })
  @MinLength(2, { message: MENSAJES_PANEL.temaCharla })
  @MaxLength(LIMITES_PANEL.temaMaximo, { message: MENSAJES_PANEL.temaCharla })
  tema: string;

  @ApiProperty({ maxLength: LIMITES_PANEL.capacitadorMaximo })
  @IsString({ message: MENSAJES_PANEL.capacitadorCharla })
  @MinLength(2, { message: MENSAJES_PANEL.capacitadorCharla })
  @MaxLength(LIMITES_PANEL.capacitadorMaximo, { message: MENSAJES_PANEL.capacitadorCharla })
  capacitador: string;

  @ApiPropertyOptional({ type: [AsistenteDto], description: 'Asistentes iniciales (RN-ACT-12).' })
  @IsOptional()
  @IsArray({ message: 'Envía una lista de asistentes.' })
  @ArrayMaxSize(500, { message: 'Hasta 500 asistentes por charla.' })
  @ValidateNested({ each: true })
  @Type(() => AsistenteDto)
  asistentes?: AsistenteDto[];
}

export class FiltroCharlasDto {
  @ApiPropertyOptional({ enum: ESTADOS_CHARLA })
  @IsOptional()
  @IsIn(ESTADOS_CHARLA, { message: 'Elige un estado válido.' })
  estado?: (typeof ESTADOS_CHARLA)[number];
}

export class AsistenteRespuesta {
  @ApiProperty() usuario_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ enum: TIPOS_DOCUMENTO }) tipo_documento: TipoDocumento;
  @ApiProperty() nro_documento: string;
  @ApiProperty({ nullable: true, type: String }) cargo: string | null;
  @ApiProperty({ format: 'date-time' }) registrado_en: string;
}

export class CharlaRespuesta {
  @ApiProperty() id: string;
  @ApiProperty() curso_id: string;
  @ApiProperty() curso: string;
  @ApiProperty({ nullable: true, type: String }) sede_id: string | null;
  @ApiProperty({ nullable: true, type: String }) sede: string | null;
  @ApiProperty({ format: 'date-time' }) fecha: string;
  @ApiProperty() duracion_min: number;
  @ApiProperty({ description: 'Horas del registro (RN-ACT-12).' }) horas: string;
  @ApiProperty({ enum: TIPOS_CHARLA }) tipo: TipoCharla;
  @ApiProperty() tema: string;
  @ApiProperty() capacitador: string;
  @ApiProperty() responsable: string;
  @ApiProperty({ enum: ESTADOS_CHARLA }) estado: string;
  @ApiProperty({ nullable: true, format: 'date-time', type: String }) cerrada_en: string | null;
  @ApiProperty({ description: 'Tiene la lista firmada adjunta (P-119 #218).' })
  lista_firmada: boolean;
  @ApiProperty({ type: [AsistenteRespuesta] }) asistentes: AsistenteRespuesta[];
}

export class CierreCharlaRespuesta {
  @ApiProperty({ type: CharlaRespuesta }) charla: CharlaRespuesta;
  @ApiProperty({ nullable: true, type: Number, description: '% de activación de la empresa.' })
  porcentaje: number | null;
  @ApiProperty({ nullable: true, type: String, enum: ['en_progreso', 'otorgado', 'perdido'] })
  sello: string | null;
  @ApiProperty({ description: 'El cierre otorgó el sello en este momento (CP-ACT-14).' })
  sello_otorgado_ahora: boolean;
}
