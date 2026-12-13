import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

// Rendir la evaluación final (HU-T06, #66; 07 §8). Antes de enviar, ninguna respuesta trae las
// correctas ni la retroalimentación (RN-EVA-09, CP-EVA-12).

// ── Cuerpos ─────────────────────────────────────────────────────────────────

export class RespuestaDto {
  @ApiProperty({ format: 'uuid', description: 'Pregunta del intento.' })
  @IsUUID('all', { message: 'Debe ser un identificador válido.' })
  pregunta_id!: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Alternativas marcadas. Vacío = sin responder. Una sola en única y verdadero o falso; varias en múltiple (RN-EVA-03).',
  })
  @IsArray({ message: 'Debe ser una lista.' })
  @ArrayMaxSize(4, { message: 'Una pregunta tiene a lo más 4 alternativas.' })
  @IsUUID('all', { each: true, message: 'Debe ser un identificador válido.' })
  alternativas!: string[];
}

/** Cuerpo de PUT /intentos/{id}/respuestas: autoguardado de una o varias respuestas. */
export class GuardarRespuestasDto {
  @ApiProperty({ type: [RespuestaDto] })
  @IsArray({ message: 'Debe ser una lista.' })
  @ArrayMaxSize(50, { message: 'Un intento tiene a lo más 50 preguntas.' })
  @ValidateNested({ each: true })
  @Type(() => RespuestaDto)
  respuestas!: RespuestaDto[];
}

/** Cuerpo de POST /matriculas/{id}/intento-extra y POST /intentos/{id}/anular. */
export class MotivoDto {
  @ApiProperty({
    example: 'Se cortó la luz en la planta durante el examen.',
    maxLength: 500,
    description:
      'Obligatorio; queda en la auditoría (RN-EVA-05, RN-EVA-10, RN-SEG-12). Vacío o más de 500 caracteres: 422.',
  })
  @Allow()
  motivo?: unknown;
}

export class MatriculadosConsultaDto {
  @ApiPropertyOptional({ description: 'Busca por nombre o número de documento.' })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(100, { message: 'La búsqueda admite hasta 100 caracteres.' })
  q?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;
}

// ── Respuestas ──────────────────────────────────────────────────────────────

export class AlternativaIntentoRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() texto!: string;
  @ApiPropertyOptional({
    description:
      'Solo en el resultado, si la evaluación muestra las respuestas (RN-EVA-09), y en la vista del admin.',
  })
  es_correcta?: boolean;
}

export class PreguntaIntentoRespuesta {
  @ApiProperty({ format: 'uuid' }) pregunta_id!: string;
  @ApiProperty({ description: 'Posición en el intento (1, 2, …).' }) numero!: number;
  @ApiProperty({ enum: ['unica', 'multiple', 'verdadero_falso'] }) tipo!: string;
  @ApiProperty() enunciado!: string;
  @ApiProperty({ type: [AlternativaIntentoRespuesta], description: 'En el orden sorteado.' })
  alternativas!: AlternativaIntentoRespuesta[];
  @ApiProperty({ type: [String], format: 'uuid' }) marcadas!: string[];
  @ApiPropertyOptional({ description: 'Solo en el resultado con respuestas visibles (RN-EVA-09).' })
  correcta?: boolean;
  @ApiPropertyOptional({ nullable: true, type: String })
  retroalimentacion?: string | null;
}

export class ResultadoIntentoRespuesta {
  @ApiProperty({ example: 14, description: '0 a 20 con un decimal (RN-EVA-03).' }) nota!: number;
  @ApiProperty({ description: 'nota ≥ nota mínima de la matrícula (RN-EVA-04).' })
  aprobado!: boolean;
  @ApiProperty() correctas!: number;
  @ApiProperty() total!: number;
  @ApiProperty() nota_minima!: number;
  @ApiProperty({ description: 'Si trae las correctas y la retroalimentación (RN-EVA-09).' })
  mostrar_respuestas!: boolean;
}

export class EstadoEvaluacionMatricula {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() estado!: string;
  @ApiProperty() avance_pct!: number;
  @ApiProperty() nota_minima!: number;
  @ApiProperty({ nullable: true, type: Number, description: 'Mejor nota (RN-EVA-08).' })
  nota_final!: number | null;
  @ApiProperty({ description: 'Enviados y expirados; los anulados no cuentan (RN-EVA-05).' })
  intentos_usados!: number;
  @ApiProperty() intentos_restantes!: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  puede_rendir_desde!: string | null;
}

export class IntentoRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() nro!: number;
  @ApiProperty({ enum: ['en_curso', 'enviado', 'expirado', 'anulado'] }) estado!: string;
  @ApiProperty({ format: 'date-time' }) iniciado_en!: string;
  @ApiProperty({
    format: 'date-time',
    description:
      'Cuándo vence: el tiempo límite o, sin límite, las 24 horas; entonces se califica con lo guardado (RN-EVA-06).',
  })
  vence_en!: string;
  @ApiProperty({ nullable: true, type: Number }) tiempo_limite_min!: number | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) enviado_en!: string | null;
  @ApiProperty() curso!: { id: string; titulo: string };
  @ApiProperty() total!: number;
  @ApiProperty() respondidas!: number;
  @ApiProperty({ type: [PreguntaIntentoRespuesta] }) preguntas!: PreguntaIntentoRespuesta[];
  @ApiProperty({ type: ResultadoIntentoRespuesta, nullable: true })
  resultado!: ResultadoIntentoRespuesta | null;
  @ApiProperty({ type: EstadoEvaluacionMatricula }) matricula!: EstadoEvaluacionMatricula;
}

export class IntentoListado {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() nro!: number;
  @ApiProperty() estado!: string;
  @ApiProperty({ nullable: true, type: Number }) nota!: number | null;
  @ApiProperty({ nullable: true, type: Boolean }) aprobado!: boolean | null;
  @ApiProperty({ format: 'date-time' }) iniciado_en!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) enviado_en!: string | null;
}

export class EvaluacionDeMatriculaRespuesta {
  @ApiProperty({ type: EstadoEvaluacionMatricula }) matricula!: EstadoEvaluacionMatricula;
  @ApiProperty() curso!: { id: string; titulo: string };
  @ApiProperty({
    nullable: true,
    description: 'Null si el curso aún no tiene evaluación configurada.',
  })
  evaluacion!: {
    cantidad_sorteo: number;
    tiempo_limite_min: number | null;
    intentos_max: number;
    espera_horas: number;
    mostrar_respuestas: boolean;
  } | null;
  @ApiProperty({ description: 'Si puede iniciar un intento ahora.' }) habilitada!: boolean;
  @ApiProperty({
    nullable: true,
    description:
      'Por qué no puede iniciar: RN-PRO-05, RN-EVA-05 (con la fecha y la hora), RN-EVA-07, etc.',
  })
  motivo!: { regla: string; mensaje: string } | null;
  @ApiProperty({ nullable: true }) intento_en_curso!: {
    id: string;
    nro: number;
    iniciado_en: string;
    vence_en: string;
  } | null;
  @ApiProperty({ nullable: true, type: Number }) mejor_nota!: number | null;
  @ApiProperty() aprobado!: boolean;
  @ApiProperty({ type: [IntentoListado] }) intentos!: IntentoListado[];
}

export class GuardarRespuestasRespuesta {
  @ApiProperty({ format: 'uuid' }) intento_id!: string;
  @ApiProperty() respondidas!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ format: 'date-time' }) vence_en!: string;
}

export class IntentoAnuladoRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['anulado'] }) estado!: string;
  @ApiProperty({ type: EstadoEvaluacionMatricula }) matricula!: EstadoEvaluacionMatricula;
}

export class MatriculadoRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() usuario!: {
    id: string;
    nombre: string;
    nro_documento: string;
    sede: string | null;
  };
  @ApiProperty() estado!: string;
  @ApiProperty() estado_visible!: { codigo: string; etiqueta: string };
  @ApiProperty() avance_pct!: number;
  @ApiProperty({ nullable: true, type: Number }) nota_final!: number | null;
  @ApiProperty() nota_minima!: number;
  @ApiProperty() intentos_usados!: number;
  @ApiProperty({ nullable: true }) intento_en_curso!: {
    id: string;
    nro: number;
    iniciado_en: string;
  } | null;
  @ApiProperty({ description: 'Matrícula desaprobada: admite un intento extra (RN-EVA-05).' })
  admite_intento_extra!: boolean;
}

export class ListaMatriculadosRespuesta {
  @ApiProperty({
    description:
      'empresa_id nulo en un curso del catálogo general; estado decide si se puede matricular (T-26, #233).',
  })
  curso!: {
    id: string;
    titulo: string;
    codigo: string;
    estado: string;
    empresa_id: string | null;
  };
  @ApiProperty({ type: [MatriculadoRespuesta] }) datos!: MatriculadoRespuesta[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() por_pagina!: number;
}
