import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  TIPOS_LECCION_EDITOR,
  TIPOS_SUBIDA,
  type TipoLeccion,
  type TipoSubida,
} from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const TEXTO = { message: 'Debe ser un texto.' };
const UUID_VALIDO = { message: 'Debe ser un identificador válido.' };
const BOOLEANO = { message: 'Debe ser verdadero o falso.' };
const ENTERO = { message: 'Debe ser un número entero.' };
const NIVELES = ['basico', 'intermedio', 'avanzado'] as const;
type NivelCurso = (typeof NIVELES)[number];

// ── Curso ───────────────────────────────────────────────────────────────────

export class CrearCursoDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo superadmin: empresa del curso propio. Sin empresa, el superadmin crea un curso del catálogo general (decisión #21). El admin_empresa crea en la suya.',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo superadmin y sin `empresa_id`: aseguradora a la que se destina el curso general. Sin ella, el curso es de todas (T-172).',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  aseguradora_id?: string;

  @ApiProperty({ example: 'ALT2', description: '2 a 6 caracteres A-Z0-9 (RN-CUR-08).' })
  @IsString(TEXTO)
  codigo: string;

  @ApiProperty({ example: 'Trabajos en altura', minLength: 5, maxLength: 120 })
  @IsString(TEXTO)
  titulo: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', UUID_VALIDO)
  categoria_id: string;

  @ApiPropertyOptional({ enum: NIVELES, default: 'basico' })
  @IsOptional()
  @IsIn(NIVELES, { message: 'Elige un nivel válido.' })
  nivel?: NivelCurso;

  @ApiPropertyOptional({ description: 'Se exigen 30 caracteres para publicar (RN-CUR-02).' })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(5000, { message: 'Usa hasta 5,000 caracteres.' })
  descripcion?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean(BOOLEANO)
  obligatorio?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean(BOOLEANO)
  alto_riesgo?: boolean;
}

export class EditarCursoDto {
  @ApiPropertyOptional({ description: 'Solo en borrador que nunca se publicó (RN-CUR-08).' })
  @IsOptional()
  @IsString(TEXTO)
  codigo?: string;

  @ApiPropertyOptional({ minLength: 5, maxLength: 120 })
  @IsOptional()
  @IsString(TEXTO)
  titulo?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  categoria_id?: string;

  @ApiPropertyOptional({ enum: NIVELES })
  @IsOptional()
  @IsIn(NIVELES, { message: 'Elige un nivel válido.' })
  nivel?: NivelCurso;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(5000, { message: 'Usa hasta 5,000 caracteres.' })
  descripcion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean(BOOLEANO)
  obligatorio?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean(BOOLEANO)
  alto_riesgo?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Recurso de imagen ya subido y confirmado: JPG/PNG/WebP, mínimo 1280×720, máximo 5 MB; se muestra recortado a 16:9 (RN-CUR-03).',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  portada_recurso_id?: string;

  // ── Ficha del curso (T-80 #435, P-178 #433, RN-CUR-11): opcional; null o vacío la quita ──

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 120,
    example: 'Ing. Lucía Paredes',
    description: 'Instructor de la ficha (RN-CUR-11). Vacío o null lo quita, con su cargo.',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(500, { message: 'El texto es demasiado largo.' })
  instructor_nombre?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: 120,
    example: 'Instructora · Especialista SST',
    description: 'Línea bajo el nombre; exige el nombre del instructor (RN-CUR-11).',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(500, { message: 'El texto es demasiado largo.' })
  instructor_cargo?: string | null;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 8,
    example: ['Evaluar la escena antes de actuar', 'Aplicar RCP de alta calidad'],
    description:
      '«Lo que aprenderás»: hasta 8 puntos de hasta 200 caracteres; se quitan los vacíos y repetidos (RN-CUR-11). [] lo quita.',
  })
  @IsOptional()
  @IsArray({ message: 'Debe ser una lista.' })
  @ArrayMaxSize(50, { message: 'La lista es demasiado larga.' })
  @IsString({ each: true, message: 'Cada punto debe ser un texto.' })
  @MaxLength(1000, { each: true, message: 'El texto es demasiado largo.' })
  aprendizajes?: string[];

  @ApiPropertyOptional({
    type: [String],
    maxItems: 10,
    example: ['Primeros auxilios', 'Uso del DEA'],
    description:
      '«Habilidades que ganarás»: hasta 10 de hasta 40 caracteres; se quitan los vacíos y repetidos (RN-CUR-11). [] las quita.',
  })
  @IsOptional()
  @IsArray({ message: 'Debe ser una lista.' })
  @ArrayMaxSize(50, { message: 'La lista es demasiado larga.' })
  @IsString({ each: true, message: 'Cada habilidad debe ser un texto.' })
  @MaxLength(1000, { each: true, message: 'El texto es demasiado largo.' })
  habilidades?: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'Video de presentación: recurso de tipo video ya subido y confirmado del mismo curso (empresa) (RN-CUR-11). null lo quita.',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  video_presentacion_recurso_id?: string | null;
}

export class FiltroCursosGestionDto {
  @ApiPropertyOptional({ enum: ['borrador', 'anunciado', 'publicado', 'archivado'] })
  @IsOptional()
  @IsIn(['borrador', 'anunciado', 'publicado', 'archivado'], { message: 'Elige un estado válido.' })
  estado?: 'borrador' | 'anunciado' | 'publicado' | 'archivado';

  @ApiPropertyOptional({ description: 'Busca en el título y el código.' })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(120, { message: 'Usa hasta 120 caracteres.' })
  q?: string;

  @ApiPropertyOptional({
    enum: ['general'],
    description:
      'Solo el superadmin: los cursos del catálogo general en todo estado, para «Catálogo global» de la consola (P-139, #260; RN-SEG-08). Otro rol responde 403 SIN_PERMISO.',
  })
  @IsOptional()
  @IsIn(['general'], { message: 'Elige un catálogo válido.' })
  catalogo?: 'general';
}

export class CategoriaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
}

export class PaqueteScormRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ['procesando', 'listo', 'error'] }) estado: 'procesando' | 'listo' | 'error';
  @ApiProperty({ enum: ['1.2', '2004'], nullable: true }) version_scorm: '1.2' | '2004' | null;
  @ApiProperty({ nullable: true, type: String }) punto_entrada: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Motivo visible en el editor.' })
  error: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Vista previa (URL firmada).' })
  url_vista_previa: string | null;
}

export class SubtituloRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ['es', 'qu'] }) idioma: 'es' | 'qu';
  @ApiProperty() tiene_transcripcion: boolean;
}

export class RecursoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) empresa_id: string | null;
  @ApiProperty({ enum: ['video', 'pdf', 'imagen', 'scorm', 'otro'] }) tipo: string;
  @ApiProperty() nombre: string;
  @ApiProperty() mime: string;
  @ApiProperty() bytes: number;
  @ApiProperty({ type: [PaqueteScormRespuesta] }) paquetes_scorm: PaqueteScormRespuesta[];
  @ApiProperty({ type: [SubtituloRespuesta] }) subtitulos: SubtituloRespuesta[];
}

export class MaterialRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() orden: number;
  @ApiProperty() nombre: string;
  @ApiProperty({ type: RecursoRespuesta }) recurso: RecursoRespuesta;
}

export class LeccionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) modulo_id: string;
  @ApiProperty() titulo: string;
  @ApiProperty({ enum: [...TIPOS_LECCION_EDITOR, 'sesion_vivo'] }) tipo: string;
  @ApiProperty() duracion_min: number;
  @ApiProperty() orden: number;
  @ApiProperty({ type: RecursoRespuesta, nullable: true }) recurso: RecursoRespuesta | null;
  @ApiProperty({ nullable: true, type: String }) contenido_texto: string | null;
  @ApiProperty({ nullable: true, type: String }) url: string | null;
  @ApiProperty() permite_offline: boolean;
  @ApiProperty() hash_contenido: string;
  @ApiProperty({ type: [MaterialRespuesta] }) materiales: MaterialRespuesta[];
}

export class ModuloRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty() titulo: string;
  @ApiProperty() orden: number;
  @ApiProperty({ type: [LeccionRespuesta] }) lecciones: LeccionRespuesta[];
}

export class FaltanteRespuesta {
  @ApiProperty({ enum: ['portada', 'descripcion', 'lecciones', 'evaluacion', 'banco', 'muestra'] })
  campo: string;
  @ApiProperty({ example: 'RN-CUR-02' }) codigo: string;
  @ApiProperty() mensaje: string;
}

export class CursoResumenRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Nulo = catálogo general.',
  })
  empresa_id: string | null;
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Aseguradora del curso general; nulo = de todas (T-172).',
  })
  aseguradora_id: string | null;
  @ApiProperty() codigo: string;
  @ApiProperty() titulo: string;
  @ApiProperty({ type: CategoriaRespuesta }) categoria: CategoriaRespuesta;
  @ApiProperty({ enum: ['borrador', 'anunciado', 'publicado', 'archivado'] }) estado: string;
  @ApiProperty() version: number;
  @ApiProperty({ enum: NIVELES }) nivel: string;
  @ApiProperty() obligatorio: boolean;
  @ApiProperty() alto_riesgo: boolean;
  @ApiProperty() duracion_min: number;
  @ApiProperty({ nullable: true, type: String, description: 'URL para mostrar la portada.' })
  portada: string | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Matrículas no_iniciado, en_curso, completado o desaprobado. Nulo si el curso muestra solo cantidades (RN-SEG-15).',
  })
  matriculas_activas: number | null;
  @ApiProperty({ description: 'El usuario puede editarlo (decisión #21).' }) editable: boolean;
  @ApiProperty({ nullable: true, type: String }) publicado_en: string | null;
}

export class CursoListaRespuesta extends CursoResumenRespuesta {
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Matrículas del curso que el usuario ve: las de su empresa (admin) o las de todas (superadmin). Nulo si el curso muestra solo cantidades (RN-SEG-15).',
  })
  matriculados: number | null;
  @ApiProperty({ nullable: true, type: Number, description: 'Porcentaje de matrículas aprobadas.' })
  finalizacion_pct: number | null;
  @ApiProperty({
    description:
      'Empresas con al menos una matrícula del curso entre las que el usuario ve («Catálogo global», P-139 #260).',
  })
  empresas_con_matriculas: number;
}

export class VideoPresentacionGestionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ description: 'URL firmada para la vista previa del editor.' }) url: string;
}

export class CursoGestionRespuesta extends CursoResumenRespuesta {
  @ApiProperty() descripcion: string;
  @ApiProperty() portada_url: string;
  @ApiProperty({ nullable: true, type: String, description: 'RN-CUR-11.' })
  instructor_nombre: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'RN-CUR-11.' })
  instructor_cargo: string | null;
  @ApiProperty({ type: [String], description: '«Lo que aprenderás» (RN-CUR-11).' })
  aprendizajes: string[];
  @ApiProperty({ type: [String], description: '«Habilidades que ganarás» (RN-CUR-11).' })
  habilidades: string[];
  @ApiProperty({ type: VideoPresentacionGestionRespuesta, nullable: true })
  video_presentacion: VideoPresentacionGestionRespuesta | null;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) banco_id: string | null;
  @ApiProperty() preguntas_en_banco: number;
  @ApiProperty({ nullable: true, type: Number }) cantidad_sorteo: number | null;
  @ApiProperty({ type: [ModuloRespuesta] }) modulos: ModuloRespuesta[];
  @ApiProperty({
    type: [FaltanteRespuesta],
    description: 'Lo que falta para publicar (RN-CUR-02, RN-BAN-07).',
  })
  faltantes: FaltanteRespuesta[];
}

// ── Módulos y lecciones ─────────────────────────────────────────────────────

export class CrearModuloDto {
  @ApiProperty({ example: 'Normativa y responsabilidades', maxLength: 120 })
  @IsString(TEXTO)
  titulo: string;
}

export class EditarModuloDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString(TEXTO)
  titulo?: string;

  @ApiPropertyOptional({ description: 'Nueva posición (desde 1).' })
  @IsOptional()
  @IsInt(ENTERO)
  @Min(1, { message: 'La posición empieza en 1.' })
  @Max(500, { message: 'La posición no es válida.' })
  orden?: number;
}

export class MaterialDto {
  @ApiProperty({ format: 'uuid', description: 'Imagen, PDF u otro archivo subido.' })
  @IsUUID('all', UUID_VALIDO)
  recurso_id: string;

  @ApiProperty({ maxLength: 200 })
  @IsString(TEXTO)
  @MaxLength(200, { message: 'Usa hasta 200 caracteres.' })
  nombre: string;
}

class ContenidoLeccionDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 600 })
  @IsOptional()
  @IsInt(ENTERO)
  @Min(0, { message: 'La duración debe ser de 0 a 600 minutos.' })
  @Max(600, { message: 'La duración debe ser de 0 a 600 minutos.' })
  duracion_min?: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'Video, PDF, presentación o SCORM.' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  recurso_id?: string;

  @ApiPropertyOptional({ description: 'Tipo texto: HTML saneado, hasta 50,000 caracteres.' })
  @IsOptional()
  @IsString(TEXTO)
  contenido_texto?: string;

  @ApiPropertyOptional({ description: 'Tipo enlace: https obligatorio.' })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(2000, { message: 'Usa hasta 2,000 caracteres.' })
  url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean(BOOLEANO)
  permite_offline?: boolean;

  @ApiPropertyOptional({
    type: [MaterialDto],
    description: 'Materiales de apoyo; reemplaza la lista completa (RN-CUR-09).',
  })
  @IsOptional()
  @IsArray({ message: 'Debe ser una lista.' })
  @ArrayMaxSize(20, { message: 'Hasta 20 materiales por lección.' })
  @ValidateNested({ each: true })
  @Type(() => MaterialDto)
  materiales?: MaterialDto[];
}

export class CrearLeccionDto extends ContenidoLeccionDto {
  @ApiProperty({ maxLength: 120 })
  @IsString(TEXTO)
  titulo: string;

  @ApiProperty({
    enum: TIPOS_LECCION_EDITOR,
    description: 'sesion_vivo no está disponible (decisión #18).',
  })
  @IsIn(TIPOS_LECCION_EDITOR, { message: 'Elige un tipo de lección válido.' })
  tipo: TipoLeccion;
}

export class EditarLeccionDto extends ContenidoLeccionDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString(TEXTO)
  titulo?: string;

  @ApiPropertyOptional({ enum: TIPOS_LECCION_EDITOR })
  @IsOptional()
  @IsIn(TIPOS_LECCION_EDITOR, { message: 'Elige un tipo de lección válido.' })
  tipo?: TipoLeccion;

  @ApiPropertyOptional({ description: 'Nueva posición dentro del módulo (desde 1).' })
  @IsOptional()
  @IsInt(ENTERO)
  @Min(1, { message: 'La posición empieza en 1.' })
  @Max(500, { message: 'La posición no es válida.' })
  orden?: number;
}

export class ResultadoEdicionRespuesta {
  @ApiProperty({ description: 'Versión del curso después del cambio (RN-CUR-05).' })
  version: number;
  @ApiProperty({ description: 'Si el cambio creó una versión nueva.' })
  version_nueva: boolean;
  @ApiProperty({ description: 'Matrículas no_iniciado y en_curso que pasaron a la versión nueva.' })
  matriculas_actualizadas: number;
}

export class ModuloEditadoRespuesta extends ResultadoEdicionRespuesta {
  @ApiProperty({ type: ModuloRespuesta }) modulo: ModuloRespuesta;
}

export class LeccionEditadaRespuesta extends ResultadoEdicionRespuesta {
  @ApiProperty({ type: LeccionRespuesta }) leccion: LeccionRespuesta;
}

// ── Recursos, subtítulos y SCORM ────────────────────────────────────────────

/** Tipos de POST /recursos/subidas: los del editor (RN-CUR-06) y el logo de la empresa (P-117). */
export const TIPOS_PEDIDO_SUBIDA = [...TIPOS_SUBIDA, 'logo'] as const;
export type TipoPedidoSubida = TipoSubida | 'logo';

export class PedirSubidaDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Curso al que pertenece el archivo. Obligatorio salvo en el logo de la empresa.',
  })
  @ValidateIf((o: PedirSubidaDto) => o.tipo !== 'logo' || o.curso_id !== undefined)
  @IsUUID('all', UUID_VALIDO)
  curso_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo en el logo y solo el superadmin: empresa del logo. El admin_empresa sube el de la suya (HU-A13, #83).',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;

  @ApiProperty({
    enum: TIPOS_PEDIDO_SUBIDA,
    description:
      'Límites de RN-CUR-06 y RN-CUR-03. «logo»: PNG, JPG o WebP de hasta 1 MB (RN-ORG-07, P-117 #216); luego se guarda con PATCH /empresas/{id}.',
  })
  @IsIn(TIPOS_PEDIDO_SUBIDA, { message: 'Elige un tipo de archivo válido.' })
  tipo: TipoPedidoSubida;

  @ApiProperty({ example: 'arnes-de-seguridad.mp4', maxLength: 200 })
  @IsString(TEXTO)
  @MaxLength(200, { message: 'Usa hasta 200 caracteres.' })
  nombre: string;

  @ApiProperty({ example: 'video/mp4' })
  @IsString(TEXTO)
  @MaxLength(100, { message: 'Usa hasta 100 caracteres.' })
  mime: string;

  @ApiProperty({ example: 52428800, description: 'Tamaño en bytes.' })
  @IsInt(ENTERO)
  @Min(0, { message: 'El tamaño no es válido.' })
  bytes: number;
}

export class InstruccionesSubidaRespuesta {
  @ApiProperty({ enum: ['PUT', 'vercel-blob'] }) metodo: string;
  @ApiProperty({ nullable: true, type: String }) url: string | null;
  @ApiProperty({ type: Object }) encabezados: Record<string, string>;
  @ApiProperty({ nullable: true, type: String }) token: string | null;
  @ApiProperty() clave: string;
  @ApiProperty() expira_en: string;
}

export class SubidaRespuesta {
  @ApiProperty({ type: RecursoRespuesta }) recurso: RecursoRespuesta;
  @ApiProperty({ type: InstruccionesSubidaRespuesta }) subida: InstruccionesSubidaRespuesta;
}

export class RegistrarScormDto {
  @ApiProperty({ format: 'uuid', description: 'Recurso SCORM (ZIP) ya subido y confirmado.' })
  @IsUUID('all', UUID_VALIDO)
  recurso_id: string;
}

export class CrearSubtituloDto {
  @ApiProperty({ enum: ['es', 'qu'] })
  @IsIn(['es', 'qu'], { message: 'Elige español o quechua.' })
  idioma: 'es' | 'qu';

  @ApiProperty({ description: 'Contenido del archivo .vtt (WebVTT), hasta 1 MB.' })
  @IsString(TEXTO)
  @MaxLength(1_000_000, { message: 'El archivo de subtítulos no puede pasar de 1 MB.' })
  vtt: string;

  @ApiPropertyOptional({ description: 'Texto plano para «Ver transcripción».' })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200_000, { message: 'La transcripción no puede pasar de 200,000 caracteres.' })
  transcripcion?: string;
}

// ── Historial de versiones (T-80 #435, P-178 #433 punto 12) ─────────────────

export class VersionCursoRespuesta {
  @ApiProperty({ example: 2 }) version: number;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Versión 1: primera publicación (o creación, si nunca se publicó). Las demás: el registro curso.version que la creó. null si el registro ya se depuró (RN-SEG-12).',
  })
  fecha: string | null;
  @ApiProperty({ description: 'Es la versión vigente del curso.' }) actual: boolean;
}

export class HistorialVersionesRespuesta {
  @ApiProperty({ type: [VersionCursoRespuesta], description: 'De la más reciente a la primera.' })
  datos: VersionCursoRespuesta[];
}
