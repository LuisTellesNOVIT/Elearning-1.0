import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DISPARADORES_ENCUESTA, CANALES_ENCUESTA, TIPOS_RESPUESTA } from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  Allow,
  IsArray,
  IsBoolean,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';

/**
 * DTO de Encuestas (07 §10, HU-A11 #82). Las reglas RN-ENC-01 a RN-ENC-04 y RN-ENC-07 las aplica
 * @novit/reglas en el servicio, con sus mensajes exactos y todos los errores por campo: aquí solo se
 * fija la forma del cuerpo.
 */

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Empresa de la operación: el admin de empresa usa la suya; AA y SA la indican. */
export class EmpresaEncuestaDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Obligatoria para el superadmin (y el admin de aseguradora en resultados e informe).',
  })
  @IsOptional()
  @IsUUID('all', { message: 'La empresa no es válida.' })
  empresa_id?: string;
}

export class FiltroResultadosDto extends EmpresaEncuestaDto {
  @ApiPropertyOptional({
    example: '2026-07-01',
    description: 'Primer día (Lima) por respondido_en (P-115). Sin él, desde el inicio.',
  })
  @IsOptional()
  @Matches(FECHA, { message: 'Usa el formato AAAA-MM-DD.' })
  desde?: string;

  @ApiPropertyOptional({ example: '2026-07-31', description: 'Último día (Lima), incluido.' })
  @IsOptional()
  @Matches(FECHA, { message: 'Usa el formato AAAA-MM-DD.' })
  hasta?: string;
}

export class PreguntaEncuestaDto {
  @ApiProperty({ minLength: 10, maxLength: 200, example: '¿Qué tan claro fue el contenido?' })
  @Allow()
  texto: unknown;

  @ApiProperty({ enum: TIPOS_RESPUESTA })
  @Allow()
  tipo_respuesta: unknown;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description:
      'Obligatoria (RN-ENC-01): sin ella, 422 «Elige la categoría de evaluación de la pregunta.».',
  })
  @Allow()
  categoria_id: unknown;
}

/** PUT /encuestas/actual */
export class GuardarEncuestaDto {
  @ApiProperty({ description: 'Solo una encuesta activa crea envíos (RN-ENC-05, P-115).' })
  @IsBoolean({ message: 'Indica si la encuesta está activa.' })
  activa: boolean;

  @ApiProperty({
    enum: DISPARADORES_ENCUESTA,
    isArray: true,
    description: 'Uno o varios (RN-ENC-04).',
  })
  @IsArray({ message: 'Elige al menos un disparador.' })
  disparadores: unknown[];

  @ApiProperty({ enum: CANALES_ENCUESTA, isArray: true, description: 'Uno o varios (RN-ENC-12).' })
  @IsArray({ message: 'Elige al menos un canal.' })
  canales: unknown[];

  @ApiProperty({ type: Number, nullable: true, enum: [2, 3, 5], description: 'RN-ENC-07.' })
  @Allow()
  recordatorio_dias: unknown;

  @ApiProperty({
    type: [PreguntaEncuestaDto],
    description: 'De 1 a 10, en orden; el comentario final siempre se incluye (RN-ENC-03).',
  })
  @IsArray({ message: 'La encuesta debe tener de 1 a 10 preguntas.' })
  @ValidateNested({ each: true })
  @Type(() => PreguntaEncuestaDto)
  preguntas: PreguntaEncuestaDto[];
}

export class PreguntaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() texto: string;
  @ApiProperty({ enum: TIPOS_RESPUESTA }) tipo_respuesta: string;
  @ApiProperty({ format: 'uuid' }) categoria_id: string;
  @ApiProperty({ example: 'Contenido' }) categoria: string;
  @ApiProperty() orden: number;
}

export class EncuestaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) empresa_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty() activa: boolean;
  @ApiProperty({ description: 'Versiones de la encuesta de la empresa (P-115).' }) version: number;
  @ApiProperty({ description: 'Con respuestas, editarla crea una versión nueva (RN-ENC-03).' })
  tiene_respuestas: boolean;
  @ApiProperty({ enum: DISPARADORES_ENCUESTA, isArray: true }) disparadores: string[];
  @ApiProperty({ enum: CANALES_ENCUESTA, isArray: true }) canales: string[];
  @ApiProperty({ type: Number, nullable: true, enum: [2, 3, 5] }) recordatorio_dias: number | null;
  @ApiProperty({ example: 15 }) vigencia_enlace_dias: number;
  @ApiProperty({ type: [PreguntaRespuesta] }) preguntas: PreguntaRespuesta[];
}

export class EncuestaGuardadaRespuesta extends EncuestaRespuesta {
  @ApiProperty({
    description: 'true si la anterior tenía respuestas y se creó una versión nueva (RN-ENC-03).',
  })
  version_nueva: boolean;
}

/** POST y PATCH /encuestas/categorias */
export class CategoriaDto {
  @ApiProperty({ minLength: 2, maxLength: 50, example: 'Seguridad' })
  @Allow()
  nombre: unknown;
}

export class CategoriaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
  @ApiProperty() orden: number;
  @ApiProperty({ description: 'Preguntas de la encuesta actual con esta categoría.' })
  preguntas: number;
  @ApiProperty({ description: 'La usa una pregunta de alguna versión: no se elimina (RN-ENC-02).' })
  en_uso: boolean;
}

export class ListaCategoriasRespuesta {
  @ApiProperty({ type: [CategoriaRespuesta] }) datos: CategoriaRespuesta[];
}

export class EmpresaResultados {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() razon_social: string;
  @ApiProperty() ruc: string;
}

export class PeriodoResultados {
  @ApiProperty({ type: String, nullable: true }) desde: string | null;
  @ApiProperty({ type: String, nullable: true }) hasta: string | null;
}

export class NpsRespuesta {
  @ApiProperty({ type: Number, nullable: true, description: 'RN-ENC-10' }) nps: number | null;
  @ApiProperty() promotores: number;
  @ApiProperty() pasivos: number;
  @ApiProperty() detractores: number;
  @ApiProperty() total: number;
  @ApiProperty({ type: Number, nullable: true }) pct_promotores: number | null;
  @ApiProperty({ type: Number, nullable: true }) pct_pasivos: number | null;
  @ApiProperty({ type: Number, nullable: true }) pct_detractores: number | null;
}

export class CategoriaResultado {
  @ApiProperty() categoria_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Sobre 5 (RN-ENC-09).' })
  promedio: number | null;
  @ApiProperty() preguntas: number;
  @ApiProperty() respuestas: number;
  @ApiProperty({ type: Number, nullable: true }) porcentaje: number | null;
}

export class CursoResultado {
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty() titulo: string;
  @ApiProperty() respuestas: number;
  @ApiProperty({ description: 'Sobre 5.' }) puntaje: number;
}

export class ComentarioResultado {
  @ApiProperty() texto: string;
  @ApiProperty({ example: 'Juan Q.', description: 'Nombre corto (RN-ENC-11).' }) autor: string;
  @ApiProperty() curso: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Puntaje de esa respuesta, sobre 5.' })
  puntaje: number | null;
  @ApiProperty({ format: 'date-time' }) respondido_en: string;
}

export class WhatsappResultados {
  @ApiProperty({ description: 'Solo indicadores agregados (RN-ENC-11, P-116).' }) texto: string;
  @ApiProperty({ example: 'https://wa.me/?text=…' }) url: string;
}

export class ResultadosRespuesta {
  @ApiProperty({ type: EmpresaResultados, nullable: true }) empresa: EmpresaResultados | null;
  @ApiProperty({ type: PeriodoResultados }) periodo: PeriodoResultados;
  @ApiProperty() envios: number;
  @ApiProperty() respondidas: number;
  @ApiProperty({ type: Number, nullable: true }) tasa_respuesta: number | null;
  @ApiProperty({ type: NpsRespuesta }) nps: NpsRespuesta;
  @ApiProperty({ type: Number, nullable: true, description: 'Sobre 5.' })
  satisfaccion: number | null;
  @ApiProperty({ type: [CategoriaResultado] }) categorias: CategoriaResultado[];
  @ApiProperty({ type: [CursoResultado] }) cursos: CursoResultado[];
  @ApiProperty() comentarios_total: number;
  @ApiProperty({
    type: [ComentarioResultado],
    nullable: true,
    description: 'null para el admin de aseguradora: no ve comentarios (decisión #58).',
  })
  comentarios: ComentarioResultado[] | null;
  @ApiProperty({ type: WhatsappResultados }) whatsapp: WhatsappResultados;
}

/** POST /encuestas/informe */
export class InformeEncuestaDto extends FiltroResultadosDto {}
