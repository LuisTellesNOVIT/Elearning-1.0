import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  BloqueoRespuesta,
  CategoriaRespuesta,
  MatriculaResumenRespuesta,
} from '../../matricula/matricula.dto.js';
import { ResenaPropiaRespuesta } from '../../resenas/resenas.dto.js';

export const ESTADOS_CURSO = ['borrador', 'anunciado', 'publicado', 'archivado'] as const;
export type EstadoCursoFiltro = (typeof ESTADOS_CURSO)[number];

export class FiltroCatalogoDto {
  @ApiPropertyOptional({
    description:
      'Busca en el título y el código, sin mayúsculas ni tildes (supuesto 2 de #163, P-85).',
    example: 'altura',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(80, { message: 'El texto es demasiado largo.' })
  q?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por categoría.' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido.' })
  categoria_id?: string;

  @ApiPropertyOptional({
    enum: ESTADOS_CURSO,
    description:
      'Por defecto, publicados y anunciados («Próximamente»). Borradores y archivados solo para quien tiene curso.gestionar; el AE ve los propios de su empresa (pregunta #168, P-87).',
  })
  @IsOptional()
  @IsIn(ESTADOS_CURSO, { message: 'Elige un estado válido.' })
  estado?: EstadoCursoFiltro;
}

export class CursoCatalogoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'ALT' }) codigo: string;
  @ApiProperty({ example: 'Trabajos en altura' }) titulo: string;
  @ApiProperty() descripcion: string;
  @ApiProperty() portada_url: string;
  @ApiProperty({ description: 'Minutos.' }) duracion_min: number;
  @ApiProperty({ enum: ['basico', 'intermedio', 'avanzado'] }) nivel: string;
  @ApiProperty({ description: 'curso.obligatorio: marca «Obligatorio» del catálogo.' })
  obligatorio: boolean;
  @ApiProperty() alto_riesgo: boolean;
  @ApiProperty({ enum: ESTADOS_CURSO }) estado: string;
  @ApiProperty({ description: 'Curso propio de la empresa (false: catálogo general).' })
  propio: boolean;
  @ApiProperty({ type: CategoriaRespuesta }) categoria: CategoriaRespuesta;

  @ApiProperty({
    type: MatriculaResumenRespuesta,
    nullable: true,
    description:
      'Mi matrícula del curso (solo con el rol trabajador): la abierta o la más reciente.',
  })
  mi_matricula: MatriculaResumenRespuesta | null;

  @ApiProperty({
    description:
      '«Inscribirme»: publicado, no obligatorio, sin matrícula abierta ni aprobada (RN-PRO-10, RN-PRO-01, RN-RUT-03, #154).',
  })
  puede_inscribirse: boolean;

  @ApiProperty({ type: BloqueoRespuesta }) bloqueo: BloqueoRespuesta;
}

export class ListaCatalogoRespuesta {
  @ApiProperty({ type: [CursoCatalogoRespuesta] }) datos: CursoCatalogoRespuesta[];
  @ApiProperty() total: number;

  @ApiProperty({
    type: [CategoriaRespuesta],
    description:
      'Categorías con cursos visibles, para los filtros (sin aplicar q ni categoria_id).',
  })
  categorias: CategoriaRespuesta[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      '«Recomendados para tu puesto» (RN-RUT-05, P-178 #433): id de los cursos de `datos` que están en rutas activas asignadas a mi puesto, en el orden de esas rutas. Vacío sin el rol trabajador, sin puesto o sin rutas para el puesto.',
  })
  recomendados: string[];
}

export class LeccionTemarioRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() titulo: string;
  @ApiProperty({
    enum: ['video', 'pdf', 'presentacion', 'texto', 'scorm', 'enlace', 'sesion_vivo'],
  })
  tipo: string;
  @ApiProperty() orden: number;
  @ApiProperty({ description: 'Minutos.' }) duracion_min: number;
  @ApiProperty({
    description:
      'RN-PRO-07 (HU-T13): se puede descargar para ver sin conexión si además es video, PDF, presentación o texto (P-118).',
  })
  permite_offline: boolean;

  @ApiProperty({
    enum: ['pendiente', 'en_curso', 'completada'],
    nullable: true,
    type: String,
    description:
      'Mi avance en la lección; «Completada» en el temario (decisión #18). null sin matrícula.',
  })
  mi_progreso: string | null;
}

export class ModuloTemarioRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() titulo: string;
  @ApiProperty() orden: number;
  @ApiProperty({ type: [LeccionTemarioRespuesta] }) lecciones: LeccionTemarioRespuesta[];
}

export class InstructorRespuesta {
  @ApiProperty({ example: 'Ing. Lucía Paredes' }) nombre: string;
  @ApiProperty({ nullable: true, type: String, example: 'Instructora · Especialista SST' })
  cargo: string | null;
}

export class VideoPresentacionRespuesta {
  @ApiProperty({ description: 'URL firmada del MP4 (RN-CUR-07: sin HLS hasta AWS, #161).' })
  url: string;
  @ApiProperty({ nullable: true, type: Number }) duracion_seg: number | null;
}

export class CursoDetalleRespuesta extends CursoCatalogoRespuesta {
  @ApiProperty({ type: [ModuloTemarioRespuesta] }) modulos: ModuloTemarioRespuesta[];

  // Ficha del curso (T-80 #435, P-178 #433, RN-CUR-11): sin dato, null o [] y no se muestra.
  @ApiProperty({ type: InstructorRespuesta, nullable: true })
  instructor: InstructorRespuesta | null;
  @ApiProperty({ type: [String], description: '«Lo que aprenderás».' }) aprendizajes: string[];
  @ApiProperty({ type: [String], description: '«Habilidades que ganarás».' })
  habilidades: string[];
  @ApiProperty({
    type: VideoPresentacionRespuesta,
    nullable: true,
    description: 'Video de presentación; se carga solo al pulsar «Ver presentación».',
  })
  video_presentacion: VideoPresentacionRespuesta | null;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      '«Continuar curso»: la primera lección no completada en el orden del temario (supuesto 3 de #163); con todas completadas, la primera. null sin matrícula o sin lecciones.',
  })
  continuar_leccion_id: string | null;

  @ApiProperty({
    description:
      '«Dejar reseña»: rol trabajador con una matrícula no cerrada y avance mayor que 0 % (RN-PRO-09).',
  })
  puede_resenar: boolean;

  @ApiProperty({
    description:
      '«Volver a empezar (solo pruebas)»: con matrícula de un curso publicado; siempre false en producción (RN-PRO-11).',
  })
  puede_reiniciar: boolean;

  @ApiProperty({
    type: ResenaPropiaRespuesta,
    nullable: true,
    description: 'Mi reseña del curso, para editarla (RN-PRO-09).',
  })
  mi_resena: ResenaPropiaRespuesta | null;
}
