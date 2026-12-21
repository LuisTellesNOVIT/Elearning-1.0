import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MOTIVOS_REPORTE, TIPOS_PUBLICACION } from '@novit/reglas';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const TEXTO = 'Debe ser un texto.';
const UUID = 'Debe ser un identificador válido.';
const ENTERO = 'Debe ser un número entero.';

export const TIPOS_COMUNIDAD = ['tema', 'sede', 'curso'] as const;
export const ESTADOS_COMUNIDAD = ['activa', 'archivada'] as const;
export const ESTADOS_REPORTE_RESUELTO = ['revisado', 'descartado'] as const;
/** Filtro autor del feed (P-178 #433): solo «yo». */
export const AUTORES_FEED = ['yo'] as const;
export const MENSAJE_AUTOR_FEED = 'El filtro autor solo admite «yo».';

// ── Comunidades (AE, RN-COM-09) ───────────────────────────────────────────────

/** GET /comunidades */
export class FiltroComunidadesDto {
  @ApiPropertyOptional({
    enum: ESTADOS_COMUNIDAD,
    default: 'activa',
    description:
      'Solo el admin_empresa ve las archivadas (decisión #112); para TR y SU nunca aparecen.',
  })
  @IsOptional()
  @IsIn(ESTADOS_COMUNIDAD, { message: 'Elige activa o archivada.' })
  estado?: (typeof ESTADOS_COMUNIDAD)[number];
}

/** POST /comunidades */
export class CrearComunidadDto {
  @ApiProperty({ minLength: 1, maxLength: 80, example: 'Seguridad en planta' })
  @IsString({ message: TEXTO })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1, { message: 'Escribe el nombre de la comunidad.' })
  @MaxLength(80, { message: 'El nombre debe tener hasta 80 caracteres.' })
  nombre: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 300 })
  @IsOptional()
  @IsString({ message: TEXTO })
  @MaxLength(300, { message: 'La descripción debe tener hasta 300 caracteres.' })
  descripcion?: string | null;

  @ApiProperty({ enum: TIPOS_COMUNIDAD })
  @IsIn(TIPOS_COMUNIDAD, { message: 'Elige tema, sede o curso.' })
  tipo: (typeof TIPOS_COMUNIDAD)[number];

  @ApiPropertyOptional({ format: 'uuid', description: 'Obligatorio en el tipo sede.' })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  sede_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Obligatorio en el tipo curso: curso publicado, general o propio.',
  })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  curso_id?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Solo vale para el tipo tema; en sede y curso se ignora (P-132).',
  })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  abierta?: boolean;
}

/** PATCH /comunidades/{id} */
export class EditarComunidadDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 80 })
  @IsOptional()
  @IsString({ message: TEXTO })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1, { message: 'Escribe el nombre de la comunidad.' })
  @MaxLength(80, { message: 'El nombre debe tener hasta 80 caracteres.' })
  nombre?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 300 })
  @IsOptional()
  @IsString({ message: TEXTO })
  @MaxLength(300, { message: 'La descripción debe tener hasta 300 caracteres.' })
  descripcion?: string | null;

  @ApiPropertyOptional({ description: 'Solo en el tipo tema.' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  abierta?: boolean;

  @ApiPropertyOptional({
    enum: ['activa'],
    description: 'activa reactiva una comunidad archivada (decisión #112). Para archivar, DELETE.',
  })
  @IsOptional()
  @IsIn(['activa'], { message: 'Para archivar la comunidad usa «Archivar».' })
  estado?: 'activa';
}

/** POST /comunidades/{id}/miembros y /moderadores */
export class UsuarioComunidadDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: UUID })
  usuario_id: string;
}

export class SedeComunidadRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
}

export class CursoComunidadRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() titulo: string;
}

export class ComunidadRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ type: String, nullable: true }) descripcion: string | null;
  @ApiProperty({ enum: TIPOS_COMUNIDAD }) tipo: string;
  @ApiProperty({ type: SedeComunidadRespuesta, nullable: true })
  sede: SedeComunidadRespuesta | null;
  @ApiProperty({ type: CursoComunidadRespuesta, nullable: true })
  curso: CursoComunidadRespuesta | null;
  @ApiProperty() abierta: boolean;
  @ApiProperty({ enum: ESTADOS_COMUNIDAD }) estado: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) archivada_en: string | null;
  @ApiProperty({ description: 'Miembros actuales.' }) miembros: number;
  @ApiProperty({ description: 'Preguntas sin mejor respuesta.' }) sin_responder: number;
  @ApiProperty({ description: 'La persona es miembro.' }) soy_miembro: boolean;
  @ApiProperty({
    description:
      'Modera: admin_empresa, supervisor de la sede (tipo sede, P-158) o moderador nombrado (decisión #113).',
  })
  modero: boolean;
  @ApiProperty({
    type: String,
    isArray: true,
    example: ['Norma Quispe', 'Juan Pérez'],
    description:
      'Nombres de los moderadores nombrados (miembro_comunidad.rol = moderador), por nombre: «Moderan: …» del resumen (P-178 #433, T-84 #439).',
  })
  moderadores: string[];
  @ApiProperty({
    enum: TIPOS_PUBLICACION,
    isArray: true,
    description: 'Tipos que puede publicar (RN-COM-02).',
  })
  tipos_permitidos: string[];
}

export class ListaComunidadesRespuesta {
  @ApiProperty({ type: ComunidadRespuesta, isArray: true }) datos: ComunidadRespuesta[];
}

export class MiembroRespuesta {
  @ApiProperty({ format: 'uuid' }) usuario_id: string;
  @ApiProperty({ example: 'Norma Quispe' }) nombre: string;
  @ApiProperty({ type: String, nullable: true }) sede: string | null;
  @ApiProperty({ enum: ['miembro', 'moderador'] }) rol: string;
}

export class ListaMiembrosRespuesta {
  @ApiProperty({ type: MiembroRespuesta, isArray: true }) datos: MiembroRespuesta[];
}

export class FiltroRankingDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Solo la propia empresa; otra responde 404 (decisión #9).',
  })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  empresa_id?: string;
}

export class PosicionRankingRespuesta {
  @ApiProperty({ example: 1 }) posicion: number;
  @ApiProperty({ example: 'Juan Pérez' }) nombre: string;
  @ApiProperty({ type: String, nullable: true, example: 'Planta Lima' }) sede: string | null;
  @ApiProperty({ example: 60 }) puntos: number;
  @ApiProperty({ description: 'Es la persona que consulta.' }) soy_yo: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Foto de perfil con URL firmada de 15 minutos; null sin foto (P-185 #464).',
  })
  foto_url: string | null;
}

export class RankingRespuesta {
  @ApiProperty({ type: PosicionRankingRespuesta, isArray: true })
  datos: PosicionRankingRespuesta[];
}

export class ImagenRespuesta {
  @ApiProperty({ description: 'Clave para POST /comunidades/{id}/publicaciones.' })
  imagen_key: string;
  @ApiProperty({ description: 'URL firmada de 15 minutos (P-132).' }) imagen_url: string;
}

// ── Publicaciones (RN-COM-01 a RN-COM-08) ────────────────────────────────────

/** GET /comunidades/{id}/publicaciones */
export class FiltroPublicacionesDto {
  @ApiPropertyOptional({ enum: TIPOS_PUBLICACION })
  @IsOptional()
  @IsIn(TIPOS_PUBLICACION, { message: 'Tipo de publicación desconocido.' })
  tipo?: (typeof TIPOS_PUBLICACION)[number];

  @ApiPropertyOptional({ description: 'Solo preguntas sin mejor respuesta.' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'Debe ser true o false.' })
  sin_responder?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo lo de ese curso: con ese curso relacionado o, en la comunidad de tipo curso de ese curso, todo (P-178 #433, T-84 #439).',
  })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  curso_id?: string;

  @ApiPropertyOptional({
    enum: AUTORES_FEED,
    description: 'yo: solo lo que publicó la persona («📋 Historial» del reproductor, P-178 #433).',
  })
  @IsOptional()
  @IsIn(AUTORES_FEED, { message: MENSAJE_AUTOR_FEED })
  autor?: (typeof AUTORES_FEED)[number];

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: ENTERO })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: ENTERO })
  @Min(1, { message: 'Debe ser 1 o más.' })
  @Max(50, { message: 'Hasta 50 por página.' })
  por_pagina?: number;
}

/** POST /comunidades/{id}/publicaciones. Los límites de RN-COM-01, 04 y 05 los aplica la regla. */
export class CrearPublicacionDto {
  @ApiProperty({ enum: TIPOS_PUBLICACION })
  @IsIn(TIPOS_PUBLICACION, { message: 'Tipo de publicación desconocido.' })
  tipo: (typeof TIPOS_PUBLICACION)[number];

  @ApiProperty({ minLength: 1, maxLength: 2000 })
  @IsOptional()
  @IsString({ message: TEXTO })
  @MaxLength(20_000, { message: 'El texto debe tener de 1 a 2,000 caracteres.' })
  texto?: string;

  @ApiPropertyOptional({ description: 'La que devolvió POST /comunidades/{id}/imagenes.' })
  @IsOptional()
  @IsString({ message: TEXTO })
  @MaxLength(1024, { message: 'La imagen no es válida.' })
  imagen_key?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Curso relacionado (opcional).' })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  curso_id?: string;

  @ApiPropertyOptional({ type: String, isArray: true, description: 'Encuesta: 2 a 4 opciones.' })
  @IsOptional()
  @IsArray({ message: 'Debe ser una lista.' })
  @ArrayMaxSize(20, { message: 'La encuesta debe tener de 2 a 4 opciones.' })
  @IsString({ each: true, message: TEXTO })
  @MaxLength(1000, { each: true, message: 'Cada opción debe tener de 1 a 60 caracteres.' })
  opciones?: string[];

  @ApiPropertyOptional({ default: 7, description: 'Encuesta: cierre de 1 a 30 días.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El cierre de la encuesta debe ser de 1 a 30 días.' })
  cierre_dias?: number;

  @ApiPropertyOptional({ format: 'date-time', description: 'Evento: fecha futura.' })
  @IsOptional()
  @IsDateString({}, { message: 'Indica la fecha del evento.' })
  evento_fecha?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString({ message: TEXTO })
  @MaxLength(1000, { message: 'El lugar debe tener hasta 120 caracteres.' })
  evento_lugar?: string;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Nulo = sin límite.' })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsInt({ message: 'Los cupos deben ser un número entero mayor que 0.' })
  evento_cupos?: number | null;

  @ApiPropertyOptional({
    default: true,
    description: 'Anuncio: pide confirmar la lectura y avisa a los miembros en la campana.',
  })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  requiere_confirmacion?: boolean;
}

/** POST /publicaciones/{id}/comentarios */
export class CrearComentarioDto {
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsOptional()
  @IsString({ message: TEXTO })
  @MaxLength(10_000, { message: 'El comentario debe tener de 1 a 1,000 caracteres.' })
  texto?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Responde a este comentario (un nivel).' })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  padre_id?: string;
}

/** POST /publicaciones/{id}/voto */
export class VotoDto {
  @ApiProperty({ minimum: 0, maximum: 3, description: 'Índice de la opción, desde 0.' })
  @Type(() => Number)
  @IsInt({ message: 'Elige una de las opciones de la encuesta.' })
  opcion: number;
}

/** POST /publicaciones/{id}/mejor-respuesta */
export class MejorRespuestaDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: UUID })
  comentario_id: string;
}

/** POST /reportes-contenido */
export class CrearReporteDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Publicación o comentario, uno de los dos.' })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  publicacion_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  comentario_id?: string;

  @ApiProperty({ enum: MOTIVOS_REPORTE })
  @IsIn(MOTIVOS_REPORTE, { message: 'Elige el motivo del reporte.' })
  motivo: (typeof MOTIVOS_REPORTE)[number];
}

/** PATCH /reportes-contenido: resuelve los reportes abiertos de un contenido. */
export class ResolverReportesDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Publicación o comentario, uno de los dos.' })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  publicacion_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: UUID })
  comentario_id?: string;

  @ApiProperty({
    enum: ESTADOS_REPORTE_RESUELTO,
    description: 'revisado lo deja oculto; descartado lo vuelve a mostrar (RN-COM-07).',
  })
  @IsIn(ESTADOS_REPORTE_RESUELTO, { message: 'Elige revisado o descartado.' })
  estado: (typeof ESTADOS_REPORTE_RESUELTO)[number];
}

export class AutorRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Norma Quispe' }) nombre: string;
  @ApiProperty({ example: 'NQ' }) iniciales: string;
  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['Admin', 'Supervisor', 'Moderador'],
    description: 'Distintivo en la comunidad.',
  })
  distintivo: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Foto de perfil con URL firmada de 15 minutos; null sin foto (iniciales) (P-185 #464).',
  })
  foto_url: string | null;
}

export class ComentarioRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) padre_id: string | null;
  @ApiProperty({ type: AutorRespuesta }) autor: AutorRespuesta;
  @ApiProperty({ description: 'Vacío si está oculto (solo lo ve su autor).' }) texto: string;
  @ApiProperty({ enum: ['publicada', 'oculta'] }) estado: string;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
  @ApiProperty() es_mejor_respuesta: boolean;
  @ApiProperty() propio: boolean;
  @ApiProperty() puede_eliminar: boolean;
  @ApiProperty() puede_reportar: boolean;
  @ApiProperty({ description: 'Ya lo reportó.' }) reportado: boolean;
  @ApiProperty() puede_marcar_mejor: boolean;
  @ApiProperty({ type: () => ComentarioRespuesta, isArray: true })
  respuestas: ComentarioRespuesta[];
}

export class OpcionEncuestaRespuesta {
  @ApiProperty() texto: string;
  @ApiProperty() votos: number;
  @ApiProperty() porcentaje: number;
}

export class EncuestaRespuesta {
  @ApiProperty({ type: OpcionEncuestaRespuesta, isArray: true })
  opciones: OpcionEncuestaRespuesta[];
  @ApiProperty() total_votos: number;
  @ApiProperty({ type: Number, nullable: true }) mi_voto: number | null;
  @ApiProperty({ format: 'date-time' }) cierra_en: string;
  @ApiProperty() cerrada: boolean;
}

export class EventoRespuesta {
  @ApiProperty({ format: 'date-time' }) fecha: string;
  @ApiProperty({ type: String, nullable: true }) lugar: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Nulo = sin límite.' })
  cupos: number | null;
  @ApiProperty() inscritos: number;
  @ApiProperty() asistire: boolean;
  @ApiProperty() pasado: boolean;
}

export class AnuncioRespuesta {
  @ApiProperty() requiere_confirmacion: boolean;
  @ApiProperty() leido: boolean;
  @ApiProperty() lecturas: number;
  @ApiProperty({ description: 'Miembros actuales sin contar al autor.' }) miembros: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Solo para el admin, el autor y quien modera (RN-COM-06).',
  })
  porcentaje_lectura: number | null;
}

export class PublicacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) comunidad_id: string;
  @ApiProperty({ enum: TIPOS_PUBLICACION }) tipo: string;
  @ApiProperty({ type: AutorRespuesta }) autor: AutorRespuesta;
  @ApiProperty({ description: 'Vacío si está oculta (solo la ve su autor).' }) texto: string;
  @ApiProperty({ enum: ['publicada', 'oculta'] }) estado: string;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
  @ApiProperty({ type: String, nullable: true, description: 'URL firmada de 15 minutos.' })
  imagen_url: string | null;
  @ApiProperty({ type: CursoComunidadRespuesta, nullable: true })
  curso: CursoComunidadRespuesta | null;
  @ApiProperty() resuelta: boolean;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) mejor_respuesta_id: string | null;
  @ApiProperty({ description: '«Útil».' }) utiles: number;
  @ApiProperty() marque_util: boolean;
  @ApiProperty() total_comentarios: number;
  @ApiProperty({ type: ComentarioRespuesta, isArray: true }) comentarios: ComentarioRespuesta[];
  @ApiProperty({ type: EncuestaRespuesta, nullable: true }) encuesta: EncuestaRespuesta | null;
  @ApiProperty({ type: EventoRespuesta, nullable: true }) evento: EventoRespuesta | null;
  @ApiProperty({ type: AnuncioRespuesta, nullable: true }) anuncio: AnuncioRespuesta | null;
  @ApiProperty() propia: boolean;
  @ApiProperty() puede_eliminar: boolean;
  @ApiProperty() puede_reportar: boolean;
  @ApiProperty() reportada: boolean;
}

export class ConteosFeedRespuesta {
  @ApiProperty() todo: number;
  @ApiProperty() pregunta: number;
  @ApiProperty() anuncio: number;
  @ApiProperty() encuesta: number;
  @ApiProperty() evento: number;
  @ApiProperty() practica: number;
  @ApiProperty() sin_responder: number;
}

export class FeedRespuesta {
  @ApiProperty({ type: ComunidadRespuesta }) comunidad: ComunidadRespuesta;
  @ApiProperty({ type: PublicacionRespuesta, isArray: true }) datos: PublicacionRespuesta[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() por_pagina: number;
  @ApiProperty({ type: ConteosFeedRespuesta }) conteos: ConteosFeedRespuesta;
}

export class ReporteContenidoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ['abierto', 'revisado', 'descartado'] }) estado: string;
}

export class ContenidoReportadoRespuesta {
  @ApiProperty({ enum: ['publicacion', 'comentario'] }) tipo: string;
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) publicacion_id: string;
  @ApiProperty({ format: 'uuid' }) comunidad_id: string;
  @ApiProperty() comunidad: string;
  @ApiProperty({ type: AutorRespuesta }) autor: AutorRespuesta;
  @ApiProperty() texto: string;
  @ApiProperty({ enum: ['publicada', 'oculta', 'eliminada'] }) estado: string;
  @ApiProperty() reportes_abiertos: number;
  @ApiProperty({ enum: MOTIVOS_REPORTE, isArray: true }) motivos: string[];
  @ApiProperty({ format: 'date-time' }) ultimo_reporte_en: string;
  @ApiProperty({ description: 'Es contenido de quien consulta: no lo puede resolver.' })
  propio: boolean;
}

export class ListaReportesRespuesta {
  @ApiProperty({ type: ContenidoReportadoRespuesta, isArray: true })
  datos: ContenidoReportadoRespuesta[];
}

export class ResolucionRespuesta {
  @ApiProperty() resueltos: number;
  @ApiProperty({ enum: ['publicada', 'oculta', 'eliminada'] }) estado_contenido: string;
}

export class AccionRespuesta {
  @ApiProperty() ok: boolean;
}
