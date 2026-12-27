import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OPCIONES_SORTEO } from '@novit/reglas';
import { Allow, IsIn, IsOptional, IsUUID } from 'class-validator';
import { AvisoSorteoRespuesta } from './banco.dto.js';

// El DTO solo deja pasar los campos. Los rangos de RN-EVA-01, RN-EVA-04 a RN-EVA-06 y RN-EVA-09 los
// aplica `validarEvaluacion` (@novit/reglas) con su código y su mensaje en `fields`.

/** Cuerpo de PUT /cursos/{id}/evaluacion: reemplaza la configuración completa. */
export class EvaluacionDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Opcional. Si llega, debe ser el banco del propio curso; otro banco responde 409 CONFLICTO (RN-BAN-01, CP-BAN-10).',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido.' })
  banco_id?: string;

  @ApiProperty({
    example: 10,
    minimum: 5,
    maximum: 50,
    description: 'Preguntas que sortea cada intento; ≤ preguntas vigentes del banco (RN-EVA-01).',
  })
  @Allow()
  cantidad_sorteo?: unknown;

  @ApiPropertyOptional({
    example: 14,
    minimum: 11,
    maximum: 20,
    description:
      'Con un decimal. Por defecto la de la empresa del curso. Solo se usa en cursos propios: se copia en la matrícula al crearla (RN-EVA-04, decisión #21).',
  })
  @Allow()
  nota_minima?: unknown;

  @ApiPropertyOptional({
    example: 3,
    enum: [3],
    description: 'Fijo en 3 (RN-EVA-05, P-75 #153); otro valor responde 422.',
  })
  @Allow()
  intentos_max?: unknown;

  @ApiPropertyOptional({
    example: 24,
    enum: [24],
    description: 'Fijo en 24 (RN-EVA-05, P-75 #153); otro valor responde 422.',
  })
  @Allow()
  espera_horas?: unknown;

  @ApiPropertyOptional({
    example: null,
    nullable: true,
    type: Number,
    minimum: 5,
    maximum: 180,
    description: 'Minutos; nulo o ausente = sin límite (RN-EVA-06, P-75 #153).',
  })
  @Allow()
  tiempo_limite_min?: unknown;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Muestra correctas y retroalimentación al enviar el intento (RN-EVA-09).',
  })
  @Allow()
  mostrar_respuestas?: unknown;
}

/** Cuerpo de PUT /evaluaciones/cantidad-preguntas (#565). */
export class CantidadPreguntasDto {
  @ApiProperty({ example: 20, enum: OPCIONES_SORTEO })
  @IsIn(OPCIONES_SORTEO, { message: 'Elige 5, 10 o 20 preguntas.' })
  cantidad_sorteo: number;
}

export class CursoSinCambioRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Trabajos en altura' }) titulo: string;
  @ApiProperty({ example: 12, description: 'Preguntas vigentes del banco.' }) preguntas: number;
}

export class CantidadPreguntasRespuesta {
  @ApiProperty({ example: 18, description: 'Cursos del catálogo general con evaluación.' })
  cursos: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 5,
    description: 'La cantidad de todos los cursos; nula si no tienen la misma.',
  })
  cantidad_sorteo: number | null;
  @ApiProperty({
    type: [CursoSinCambioRespuesta],
    description: 'Cursos que no cambiaron porque su banco no alcanza (RN-EVA-01).',
  })
  sin_cambio: CursoSinCambioRespuesta[];
}

export class CursoDeEvaluacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Riesgo eléctrico y bloqueo LOTO' }) titulo: string;
  @ApiProperty({ example: 'LOTO' }) codigo: string;
  @ApiProperty({ enum: ['borrador', 'anunciado', 'publicado', 'archivado'] }) estado: string;
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Nulo: catálogo general.',
  })
  empresa_id: string | null;
}

export class BancoDeEvaluacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Riesgo eléctrico y bloqueo LOTO' }) nombre: string;
  @ApiProperty({ example: 32, description: 'Preguntas vigentes (sin borrado lógico).' })
  preguntas: number;
}

/** GET y PUT /cursos/{id}/evaluacion. */
export class EvaluacionRespuesta {
  @ApiProperty({ type: CursoDeEvaluacionRespuesta }) curso: CursoDeEvaluacionRespuesta;

  @ApiProperty({ type: BancoDeEvaluacionRespuesta, nullable: true })
  banco: BancoDeEvaluacionRespuesta | null;

  @ApiProperty({
    description: 'false: el curso aún no tiene evaluación; se muestran los valores por defecto.',
  })
  configurada: boolean;

  @ApiProperty({ type: Number, nullable: true, example: 10 }) cantidad_sorteo: number | null;
  @ApiProperty({
    example: 5,
    description: 'La que más usan los cursos del catálogo general; se propone en un curso nuevo.',
  })
  cantidad_sugerida: number;
  @ApiProperty({ example: 14 }) nota_minima: number;
  @ApiProperty({ example: 3 }) intentos_max: number;
  @ApiProperty({ example: 24 }) espera_horas: number;
  @ApiProperty({ type: Number, nullable: true, example: null }) tiempo_limite_min: number | null;
  @ApiProperty({ example: false }) mostrar_respuestas: boolean;

  @ApiProperty({
    enum: ['empresa', 'evaluacion'],
    description:
      'Nota mínima que se copia en la matrícula: la de la empresa en cursos del catálogo general y la de la evaluación en cursos propios (RN-EVA-04).',
  })
  nota_minima_de: 'empresa' | 'evaluacion';

  @ApiProperty({
    type: AvisoSorteoRespuesta,
    nullable: true,
    description: 'Aviso del sorteo (RN-BAN-07); nulo sin evaluación.',
  })
  aviso: AvisoSorteoRespuesta | null;
}
