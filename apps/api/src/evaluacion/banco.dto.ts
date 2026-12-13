import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DIFICULTADES,
  type DificultadPregunta,
  ESTADOS_IMPORTACION,
  type EstadoImportacion,
  TIPOS_PREGUNTA,
  type TipoPregunta,
} from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

// Los DTO de entrada solo comprueban la forma (texto, lista, booleano). Las reglas RN-BAN-02 a
// RN-BAN-04 las aplica `validarPregunta` (@novit/reglas) con su código y su mensaje en `fields`.

const TEXTO = { message: 'Debe ser un texto.' };
const BOOLEANO = { message: 'Debe ser verdadero o falso.' };
const LISTA = { message: 'Debe ser una lista.' };
const DEMASIADO_LARGO = { message: 'El texto es demasiado largo.' };

export const POLITICAS_REPETIDAS = ['omitir', 'reemplazar'] as const;
export type PoliticaRepetidas = (typeof POLITICAS_REPETIDAS)[number];

export class AlternativaDto {
  @ApiPropertyOptional({
    example: 'Antes de cada uso',
    description: '1 a 250 caracteres (RN-BAN-02). En verdadero/falso se ignora: son fijos.',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(2000, DEMASIADO_LARGO)
  texto?: string;

  @ApiProperty({ example: true })
  @IsOptional()
  @IsBoolean(BOOLEANO)
  es_correcta?: boolean;
}

/** Cuerpo de POST /bancos/{id}/preguntas y PATCH /preguntas/{id} (en PATCH todo es opcional). */
export class PreguntaDto {
  @ApiPropertyOptional({ enum: TIPOS_PREGUNTA, example: 'unica', description: 'RN-BAN-03' })
  @IsOptional()
  @IsString(TEXTO)
  tipo?: string;

  @ApiPropertyOptional({
    enum: DIFICULTADES,
    example: 'media',
    description: 'Obligatoria (RN-BAN-04).',
  })
  @IsOptional()
  @IsString(TEXTO)
  dificultad?: string | null;

  @ApiPropertyOptional({
    example: '¿Cuándo debes inspeccionar tu casco de seguridad?',
    description: '10 a 500 caracteres, único en el banco (RN-BAN-02, RN-BAN-05).',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(5000, DEMASIADO_LARGO)
  enunciado?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Hasta 500 caracteres (RN-BAN-02).' })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(5000, DEMASIADO_LARGO)
  retroalimentacion?: string | null;

  @ApiPropertyOptional({
    type: [AlternativaDto],
    description:
      'En orden A, B, C, D. Única: 3–4 y 1 correcta; múltiple: 3–4 y 2 o más; V/F: 2 (RN-BAN-03).',
  })
  @IsOptional()
  @IsArray(LISTA)
  @ValidateNested({ each: true })
  @Type(() => AlternativaDto)
  alternativas?: AlternativaDto[];
}

export class FiltroPreguntasDto {
  @ApiPropertyOptional({ enum: TIPOS_PREGUNTA })
  @IsOptional()
  @IsIn(TIPOS_PREGUNTA, { message: 'Elige un tipo de la lista.' })
  tipo?: TipoPregunta;

  @ApiPropertyOptional({ enum: DIFICULTADES })
  @IsOptional()
  @IsIn(DIFICULTADES, { message: 'Elige una dificultad de la lista.' })
  dificultad?: DificultadPregunta;

  @ApiPropertyOptional({ description: 'Busca en el enunciado.' })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(100, DEMASIADO_LARGO)
  q?: string;
}

export class ConfirmarImportacionDto {
  @ApiPropertyOptional({
    enum: POLITICAS_REPETIDAS,
    default: 'omitir',
    description: 'Qué hacer con las preguntas que ya están en el banco (RN-BAN-09).',
  })
  @IsOptional()
  @IsIn(POLITICAS_REPETIDAS, {
    message: 'Elige si las preguntas repetidas se omiten o se reemplazan.',
  })
  politica_repetidas?: PoliticaRepetidas;
}

// ── Respuestas ──────────────────────────────────────────────────────────────

export class AvisoSorteoRespuesta {
  @ApiProperty({ description: 'false: el banco tiene menos preguntas de las que se sortean.' })
  suficiente: boolean;

  @ApiProperty({ example: 'Cada intento sortea 5 de estas 7 preguntas' })
  mensaje: string;
}

export class CursoDelBancoRespuesta {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Riesgo eléctrico y bloqueo LOTO' })
  titulo: string;

  @ApiProperty({ example: 'LOTO' })
  codigo: string;

  @ApiProperty({ example: 'publicado' })
  estado: string;
}

export class PreguntasPorTipoRespuesta {
  @ApiProperty() unica: number;
  @ApiProperty() multiple: number;
  @ApiProperty() verdadero_falso: number;
}

export class BancoRespuesta {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Riesgo eléctrico y bloqueo LOTO' })
  nombre: string;

  @ApiProperty({ format: 'uuid', nullable: true, description: 'Nulo: banco del catálogo general.' })
  empresa_id: string | null;

  @ApiProperty({ type: CursoDelBancoRespuesta })
  curso: CursoDelBancoRespuesta;

  @ApiProperty({ description: 'Preguntas vigentes (sin las eliminadas).' })
  preguntas: number;

  @ApiProperty({ type: PreguntasPorTipoRespuesta })
  por_tipo: PreguntasPorTipoRespuesta;

  @ApiProperty({ description: 'Evaluaciones que usan el banco: 0 o 1 (RN-BAN-01).' })
  evaluaciones: number;

  @ApiProperty({ nullable: true, description: 'Preguntas que sortea su evaluación.' })
  cantidad_sorteo: number | null;

  @ApiProperty({ type: AvisoSorteoRespuesta, nullable: true, description: 'RN-BAN-07' })
  aviso: AvisoSorteoRespuesta | null;
}

export class AlternativaRespuesta {
  @ApiProperty({ example: 'A' })
  letra: string;

  @ApiProperty()
  texto: string;

  @ApiProperty()
  es_correcta: boolean;
}

export class PreguntaRespuesta {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  banco_id: string;

  @ApiProperty({ enum: TIPOS_PREGUNTA })
  tipo: TipoPregunta;

  @ApiProperty({ enum: DIFICULTADES })
  dificultad: DificultadPregunta;

  @ApiProperty()
  enunciado: string;

  @ApiProperty({ nullable: true })
  retroalimentacion: string | null;

  @ApiProperty({ enum: ['manual', 'importacion'] })
  origen: 'manual' | 'importacion';

  @ApiProperty({ type: [AlternativaRespuesta] })
  alternativas: AlternativaRespuesta[];

  @ApiProperty()
  creado_en: string;

  @ApiProperty()
  actualizado_en: string;
}

export class ListaPreguntasRespuesta {
  @ApiProperty({ type: [PreguntaRespuesta] })
  datos: PreguntaRespuesta[];

  @ApiProperty()
  total: number;
}

export class ErrorFilaRespuesta {
  @ApiProperty({ example: 'H' })
  columna: string;

  @ApiProperty({ example: 'RN-BAN-10' })
  codigo: string;

  @ApiProperty({ example: 'falta la respuesta correcta' })
  mensaje: string;
}

export class FilaImportacionRespuesta {
  @ApiProperty({ example: 5, description: 'Fila del Excel (desde 2).' })
  nro_fila: number;

  @ApiProperty({ enum: ['valida', 'repetida', 'error'] })
  estado: 'valida' | 'repetida' | 'error';

  @ApiProperty()
  enunciado: string;

  @ApiProperty({ example: 'Opción única', description: 'Tipo tal como viene en el Excel.' })
  tipo: string;

  @ApiProperty({ type: [ErrorFilaRespuesta] })
  errores: ErrorFilaRespuesta[];

  @ApiProperty({
    nullable: true,
    example: 'falta la respuesta correcta (columna H)',
    description: 'RN-BAN-10',
  })
  motivo: string | null;
}

export class ResumenImportacionRespuesta {
  @ApiProperty() importadas: number;
  @ApiProperty() reemplazadas: number;
  @ApiProperty() omitidas: number;
}

export class ImportacionBancoRespuesta {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  banco_id: string;

  @ApiProperty({ enum: ESTADOS_IMPORTACION })
  estado: EstadoImportacion;

  @ApiProperty({ example: 'preguntas-loto.xlsx' })
  archivo: string;

  @ApiProperty() filas_total: number;
  @ApiProperty() filas_validas: number;
  @ApiProperty() filas_error: number;
  @ApiProperty() filas_repetidas: number;

  @ApiProperty({ enum: POLITICAS_REPETIDAS })
  politica_repetidas: PoliticaRepetidas;

  @ApiProperty({ nullable: true, description: 'Motivo de una importación fallida (RN-BAN-08).' })
  mensaje: string | null;

  @ApiProperty()
  creado_en: string;

  @ApiProperty({ type: [FilaImportacionRespuesta], description: 'Vista previa (RN-BAN-09).' })
  filas: FilaImportacionRespuesta[];

  @ApiPropertyOptional({ type: ResumenImportacionRespuesta, description: 'Solo al confirmar.' })
  resumen?: ResumenImportacionRespuesta;
}
