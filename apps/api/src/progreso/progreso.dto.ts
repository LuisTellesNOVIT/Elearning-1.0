import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MENSAJES_PROGRESO, NOTA_MAXIMO } from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const TIPOS_LECCION = ['video', 'pdf', 'presentacion', 'texto', 'scorm', 'enlace'] as const;
export const ESTADOS_PROGRESO = ['pendiente', 'en_curso', 'completada'] as const;

// ── GET /lecciones/{id}/reproducir ───────────────────────────────────────────

export class SubtituloReproducir {
  @ApiProperty({ enum: ['es', 'qu'] }) idioma: string;
  @ApiProperty({ example: 'Español' }) etiqueta: string;
  @ApiProperty({ description: 'URL firmada del WebVTT (15 minutos).' }) url: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Contenido del WebVTT, para mostrarlo sin otra descarga (T-153 #589). Nulo si no se pudo leer.',
  })
  vtt: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Texto de «Ver transcripción».' })
  transcripcion: string | null;
}

export class VideoReproducir {
  @ApiProperty({ description: 'URL firmada del MP4 original (15 minutos).' }) url: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'URL firmada de la lista HLS 360p/720p (RN-CUR-07). Nula mientras NOVIT no elija el servicio de video (#161).',
  })
  hls: string | null;
  @ApiProperty({ type: Number, nullable: true }) duracion_seg: number | null;
  @ApiProperty({
    description: 'Tamaño del MP4 en bytes: se muestra antes de descargar el curso (HU-T13, P-118).',
  })
  bytes: number;
  @ApiProperty({ type: [SubtituloReproducir] }) subtitulos: SubtituloReproducir[];
}

export class ArchivoReproducir {
  @ApiProperty({ description: 'URL firmada del archivo (15 minutos).' }) url: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ example: 'application/pdf' }) mime: string;
  @ApiProperty({ description: 'true si es PDF: el reproductor lo muestra página por página.' })
  visible_en_linea: boolean;
  @ApiProperty({
    description: 'Tamaño en bytes: se muestra antes de descargar el curso (HU-T13, P-118).',
  })
  bytes: number;
}

export class EstadoScormRespuesta {
  @ApiProperty({ type: String, nullable: true }) lesson_location: string | null;
  @ApiProperty({ type: String, nullable: true }) suspend_data: string | null;
  @ApiProperty({ type: String, nullable: true }) completion_status: string | null;
  @ApiProperty({ type: String, nullable: true }) success_status: string | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Puntaje interno: solo informativo (RN-CUR-10).',
  })
  score_raw: number | null;
  @ApiProperty({ type: String, nullable: true }) total_time: string | null;
}

export class ScormReproducir {
  @ApiProperty({ enum: ['1.2', '2004'] }) version: string;
  @ApiProperty({
    description:
      'URL relativa y firmada del punto de entrada (15 minutos). El contenido se entrega aislado (CSP sandbox, T-19 #184): se carga en un iframe con sandbox «allow-scripts allow-forms» y la configuración del entorno SCORM en el fragmento (#novit-scorm=…).',
  })
  url: string;
  @ApiProperty({ type: EstadoScormRespuesta, nullable: true })
  estado: EstadoScormRespuesta | null;
}

export class MaterialReproducir {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
  @ApiProperty() mime: string;
  @ApiProperty({ description: 'Bytes del archivo.' }) bytes: number;
  @ApiProperty({ description: 'URL firmada (15 minutos).' }) url: string;
}

export class ProgresoLeccionRespuesta {
  @ApiProperty({ enum: ESTADOS_PROGRESO }) estado: string;
  @ApiProperty() posicion_seg: number;
  @ApiProperty() pct_visto: number;
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date-time',
    description: 'Cuándo se completó; en una lección de enlace, cuándo se abrió (03 §4.4).',
  })
  completada_en: string | null;
  @ApiProperty({ description: 'Solo enlace: ya se abrió (habilita «Marcar como completada»).' })
  enlace_abierto: boolean;
}

export class LeccionReproducir {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() titulo: string;
  @ApiProperty({ enum: TIPOS_LECCION }) tipo: string;
  @ApiProperty() duracion_min: number;
  @ApiProperty({ type: String, nullable: true, description: 'Tipo texto: HTML saneado.' })
  contenido_texto: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Tipo enlace: https.' })
  url: string | null;
  @ApiProperty({
    description:
      'RN-PRO-07: el admin la marcó para ver sin conexión. Solo se descargan video, PDF, presentación y texto (P-118).',
  })
  permite_offline: boolean;
}

export class ReproducirRespuesta {
  @ApiProperty({ type: LeccionReproducir }) leccion: LeccionReproducir;
  @ApiProperty({ example: { id: '…', codigo: 'ALT', titulo: 'Trabajos en altura' } })
  curso: { id: string; codigo: string; titulo: string };
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'Matrícula con la que guarda el avance. Nula si un supervisor o admin mira la lección sin estar matriculado.',
  })
  matricula_id: string | null;
  @ApiProperty({ type: ProgresoLeccionRespuesta, nullable: true })
  progreso: ProgresoLeccionRespuesta | null;
  @ApiProperty({ type: VideoReproducir, nullable: true }) video: VideoReproducir | null;
  @ApiProperty({ type: ArchivoReproducir, nullable: true }) archivo: ArchivoReproducir | null;
  @ApiProperty({ type: ScormReproducir, nullable: true }) scorm: ScormReproducir | null;
  @ApiProperty({ type: [MaterialReproducir] }) materiales: MaterialReproducir[];
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) anterior_id: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) siguiente_id: string | null;
  @ApiProperty({ format: 'date-time', description: 'Vencimiento de las URL firmadas.' })
  vence_en: string;
}

// ── PUT /matriculas/{id}/lecciones/{leccionId}/progreso ──────────────────────

export class ScormProgresoDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(1000, { message: 'Hasta 1,000 caracteres.' })
  lesson_location?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 64000 })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(64_000, { message: 'Hasta 64,000 caracteres.' })
  suspend_data?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'cmi.completion_status (en 1.2, cmi.core.lesson_status).',
  })
  @IsOptional()
  @IsIn(
    ['completed', 'incomplete', 'not attempted', 'unknown', 'passed', 'failed', 'browsed', null],
    { message: 'Estado SCORM no válido.' },
  )
  completion_status?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsIn(['passed', 'failed', 'unknown', null], { message: 'Estado SCORM no válido.' })
  success_status?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Solo informativo (RN-CUR-10).',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Debe ser un número con hasta 2 decimales.' })
  @Min(-99_999.99, { message: 'Fuera de rango.' })
  @Max(99_999.99, { message: 'Fuera de rango.' })
  score_raw?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'PT5M30S' })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(30, { message: 'Hasta 30 caracteres.' })
  total_time?: string | null;
}

/** PUT /matriculas/{id}/lecciones/{leccionId}/progreso (RN-PRO-02..06, RN-CUR-10). */
export class GuardarProgresoDto {
  @ApiPropertyOptional({ minimum: 0, description: 'Video: segundo alcanzado (gana el mayor).' })
  @IsOptional()
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(0, { message: 'Debe ser 0 o más.' })
  @Max(864_000, { message: 'Fuera de rango.' })
  posicion_seg?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, description: 'Video: % visto (gana el mayor).' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Debe ser un número con hasta 2 decimales.' })
  @Min(0, { message: 'Debe ser de 0 a 100.' })
  @Max(100, { message: 'Debe ser de 0 a 100.' })
  pct_visto?: number;

  @ApiPropertyOptional({
    description: 'PDF, presentación y texto: llegó a la última página, diapositiva o al final.',
  })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  al_final?: boolean;

  @ApiPropertyOptional({ description: 'Enlace: lo abrió (queda en progreso_leccion).' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  enlace_abierto?: boolean;

  @ApiPropertyOptional({
    description: 'Enlace: «Marcar como completada»; antes hay que abrirlo (decisión #18).',
  })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  marcar_completada?: boolean;

  @ApiPropertyOptional({ type: ScormProgresoDto, description: 'SCORM: datos de scorm_ejecucion.' })
  @IsOptional()
  @ValidateNested()
  @Type(() => ScormProgresoDto)
  scorm?: ScormProgresoDto;
}

export class MatriculaAvanceRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    enum: ['no_iniciado', 'en_curso', 'completado', 'aprobado', 'desaprobado', 'vencido'],
  })
  estado: string;
  @ApiProperty({ description: 'Entero de 0 a 100 (RN-PRO-03).' }) avance_pct: number;
}

export class GuardarProgresoRespuesta extends ProgresoLeccionRespuesta {
  @ApiProperty({ format: 'uuid' }) leccion_id: string;
  @ApiProperty({ type: MatriculaAvanceRespuesta }) matricula: MatriculaAvanceRespuesta;
}

// ── Notas personales (RN-PRO-08) ─────────────────────────────────────────────

export class CrearNotaDto {
  @ApiProperty({ maxLength: NOTA_MAXIMO, example: 'Aquí explican la inspección del arnés.' })
  @IsString({ message: MENSAJES_PROGRESO.notaVacia })
  // Tope de transporte; el de RN-PRO-08 (1,000 caracteres sin los espacios de los lados) lo aplica la regla.
  @MaxLength(8000, { message: MENSAJES_PROGRESO.notaLarga })
  texto: string;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    description: 'Segundo del video al que se ancla. Nulo = nota general de la lección.',
  })
  @IsOptional()
  @IsInt({ message: MENSAJES_PROGRESO.segundoInvalido })
  @Min(0, { message: MENSAJES_PROGRESO.segundoInvalido })
  segundo?: number | null;
}

export class NotaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) leccion_id: string;
  @ApiProperty({ type: Number, nullable: true }) segundo: number | null;
  @ApiProperty() texto: string;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
}

export class ListaNotasRespuesta {
  @ApiProperty({ type: [NotaRespuesta] }) datos: NotaRespuesta[];
}
