import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

const ESTADOS_MATRICULA = [
  'no_iniciado',
  'en_curso',
  'completado',
  'aprobado',
  'desaprobado',
  'vencido',
  'cerrado',
] as const;
const ORIGENES_MATRICULA = ['ruta', 'admin', 'autoinscripcion', 'emifast', 'recertificacion'];
const ESTADOS_VISIBLES = [
  'aprobado',
  'por_vencer',
  'vencido',
  'desaprobado',
  'en_curso',
  'no_iniciado',
] as const;

export class AutoinscripcionDto {
  @ApiProperty({ format: 'uuid', description: 'Curso publicado y visible para su empresa.' })
  @IsUUID('all', { message: 'Debe ser un identificador válido.' })
  curso_id: string;
}

export class CategoriaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Seguridad' }) nombre: string;
}

export class EstadoVisibleRespuesta {
  @ApiProperty({ enum: ESTADOS_VISIBLES, description: 'RN-CER-07, decisión #29.' })
  codigo: string;

  @ApiProperty({ example: 'En curso' }) etiqueta: string;
}

export class CursoDeMatriculaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'SST' }) codigo: string;
  @ApiProperty() titulo: string;
  @ApiProperty() portada_url: string;
  @ApiProperty({ description: 'Minutos.' }) duracion_min: number;
  @ApiProperty({ enum: ['borrador', 'publicado', 'archivado'] }) estado: string;
  @ApiProperty({ type: CategoriaRespuesta }) categoria: CategoriaRespuesta;
}

/** Resumen de la matrícula propia (Mis cursos y catálogo). */
export class MatriculaResumenRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ORIGENES_MATRICULA }) origen: string;
  @ApiProperty({ enum: ESTADOS_MATRICULA }) estado: string;
  @ApiProperty({ type: EstadoVisibleRespuesta }) estado_visible: EstadoVisibleRespuesta;
  @ApiProperty({ description: 'Entero de 0 a 100 (RN-PRO-03).', example: 43 }) avance_pct: number;
  @ApiProperty({ nullable: true, type: Number, example: 16.0 }) nota_final: number | null;
  @ApiProperty({ example: 14.0, description: 'Copia al matricular (RN-EVA-04, decisión #21).' })
  nota_minima: number;
  @ApiProperty({
    description:
      'Obligatorio para el trabajador: curso obligatorio asignado por la empresa (#154).',
  })
  obligatorio: boolean;
  @ApiProperty({ nullable: true, type: String, format: 'date', example: '2027-01-31' })
  fecha_limite: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description: '«Puede volver a rendir el {fecha}» (RN-CER-07, RN-EVA-05).',
  })
  puede_rendir_desde: string | null;
}

export class MatriculaRespuesta extends MatriculaResumenRespuesta {
  @ApiProperty({ description: 'Versión del curso con la que cursa (RN-CUR-05, decisión #23).' })
  version_curso: number;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  iniciado_en: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  completado_en: string | null;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
  @ApiProperty({ type: CursoDeMatriculaRespuesta }) curso: CursoDeMatriculaRespuesta;
}

export class ListaMatriculasRespuesta {
  @ApiProperty({ type: [MatriculaRespuesta] }) datos: MatriculaRespuesta[];
  @ApiProperty() total: number;
}
