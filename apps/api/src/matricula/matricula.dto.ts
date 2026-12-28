import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MAXIMO_LOTE_MATRICULA, MENSAJES_MATRICULA_EMPRESA } from '@novit/reglas';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { EsFechaCalendario } from '../comun/fecha-calendario.js';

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

export class ReinicioDto extends AutoinscripcionDto {
  @ApiPropertyOptional({
    description:
      'Conserva las lecciones hechas: con el curso completo queda listo para rendir la evaluación.',
  })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  conservar_avance?: boolean;
}

export class ReinicioRespuesta {
  @ApiProperty({ format: 'uuid', description: 'La matrícula nueva.' }) id: string;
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
  @ApiProperty({ enum: ['borrador', 'anunciado', 'publicado', 'archivado'] }) estado: string;
  @ApiProperty({ type: CategoriaRespuesta }) categoria: CategoriaRespuesta;
  @ApiProperty({ description: 'Lecciones del curso (HU-T13).', example: 5 })
  lecciones_total: number;
  @ApiProperty({
    description:
      'RN-PRO-07: lecciones que se pueden descargar (permite_offline y tipo video, PDF, presentación o texto; P-118). Con 0 no se ofrece «Descargar para ver offline».',
    example: 3,
  })
  lecciones_descargables: number;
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

/** RN-RUT-04 (P-109, #208): candado por un prerrequisito de ruta pendiente. */
export class BloqueoRespuesta {
  @ApiProperty({
    description:
      'Bloqueado por un prerrequisito de una ruta activa asignada al trabajador: no se abren sus lecciones ni se rinde la evaluación (409).',
  })
  bloqueado: boolean;

  @ApiProperty({ nullable: true, type: String, example: 'Primero aprueba SST.' })
  mensaje: string | null;
}

/** Certificado del que sale la etiqueta de la tarjeta (P-96 #194, punto 5; HU-T08 #70). */
export class CertificadoDeMatriculaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ['vigente', 'por_vencer', 'vencido', 'revocado'] }) estado: string;
  @ApiProperty({ type: String, format: 'date', example: '2027-12-10' }) vence_en: string;
}

export class MatriculaRespuesta extends MatriculaResumenRespuesta {
  @ApiProperty({ description: 'Versión del curso con la que cursa (RN-CUR-05, decisión #23).' })
  version_curso: number;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  iniciado_en: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  completado_en: string | null;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
  @ApiProperty({
    type: CertificadoDeMatriculaRespuesta,
    nullable: true,
    description:
      'Certificado más reciente del curso: «Por vencer · vence el dd/mm/aaaa» o «Vencido» en la tarjeta (P-96).',
  })
  certificado: CertificadoDeMatriculaRespuesta | null;
  @ApiProperty({
    type: BloqueoRespuesta,
    description: 'Candado y «Primero aprueba X» (RN-RUT-04).',
  })
  bloqueo: BloqueoRespuesta;
  @ApiProperty({ type: CursoDeMatriculaRespuesta }) curso: CursoDeMatriculaRespuesta;
}

export class ListaMatriculasRespuesta {
  @ApiProperty({ type: [MatriculaRespuesta] }) datos: MatriculaRespuesta[];
  @ApiProperty() total: number;
}

// ── POST /matriculas: matrícula por la empresa (T-26, #233; propuesta de P-82, #160) ──

export class MatricularDto {
  @ApiProperty({ format: 'uuid', description: 'Curso publicado, propio o del catálogo general.' })
  @IsUUID('all', { message: 'Debe ser un identificador válido.' })
  curso_id: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: MAXIMO_LOTE_MATRICULA,
    description:
      'Trabajadores a matricular, de 1 a 1,000 (decisión #104). Los repetidos cuentan una vez.',
  })
  @IsArray({ message: MENSAJES_MATRICULA_EMPRESA.sinTrabajadores })
  @ArrayMinSize(1, { message: MENSAJES_MATRICULA_EMPRESA.sinTrabajadores })
  @ArrayMaxSize(MAXIMO_LOTE_MATRICULA, { message: MENSAJES_MATRICULA_EMPRESA.maximoLote })
  @IsUUID('all', { each: true, message: 'Debe ser un identificador válido.' })
  usuario_ids: string[];

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'date',
    example: '2027-01-31',
    description: 'Fecha límite opcional de las matrículas creadas (propuesta de P-82).',
  })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @EsFechaCalendario('Escribe una fecha válida (AAAA-MM-DD).')
  fecha_limite?: string | null;
}

export class MatriculaCreadaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) usuario_id: string;
}

export class MatriculaOmitidaRespuesta {
  @ApiProperty({ format: 'uuid' }) usuario_id: string;
  @ApiProperty({ example: 'Juan Pérez Quispe' }) nombre: string;
  @ApiProperty({
    example: 'RN-PRO-01',
    description: 'RN-PRO-01, RN-RUT-03, RN-USR-06 o ROL_TRABAJADOR.',
  })
  regla: string;
  @ApiProperty({ example: 'Ya está matriculado en este curso.' }) motivo: string;
}

export class ResultadoMatriculaRespuesta {
  @ApiProperty({ example: 198, description: 'Matrículas creadas (origen admin).' })
  creadas: number;
  @ApiProperty({ type: [MatriculaCreadaRespuesta] }) matriculas: MatriculaCreadaRespuesta[];
  @ApiProperty({
    type: [MatriculaOmitidaRespuesta],
    description: 'A quiénes se omitió, con el nombre y el motivo (decisión #104, CP-PRO-12).',
  })
  omitidas: MatriculaOmitidaRespuesta[];
}
