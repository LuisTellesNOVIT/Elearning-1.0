import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FILTROS_ESTADO, type FiltroEstado } from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

// Calificaciones (HU-A06, #72; 07 §9). Filtros de DF §5.6 y P-107 (#205); empresa_id de P-99 (#197).

const UUID_MENSAJE = 'Debe ser un identificador válido.';

/** Filtros de la pantalla: los mismos en el resumen, la lista y el CSV filtrado. */
export class FiltrosCalificacionesDto {
  @ApiPropertyOptional({ description: 'Busca por nombre o DNI (CP-CAL-03).', maxLength: 100 })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(100, { message: 'La búsqueda admite hasta 100 caracteres.' })
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  curso_id?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Sede del trabajador.' })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  sede_id?: string;

  @ApiPropertyOptional({
    enum: FILTROS_ESTADO,
    description:
      'Estado de RN-CER-07; requieren_accion = vencido + desaprobado + por_vencer. Por defecto, todos.',
  })
  @IsOptional()
  @IsIn(FILTROS_ESTADO, { message: 'Elige un estado de la lista.' })
  estado?: FiltroEstado;
}

export class ConsultaResumenDto extends FiltrosCalificacionesDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Admin de aseguradora y superadmin: limita a una empresa de su alcance; sin ella, consolida todas (P-99, #197). Fuera del alcance: 404.',
  })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  empresa_id?: string;
}

export class ConsultaCalificacionesDto extends ConsultaResumenDto {
  @ApiPropertyOptional({
    enum: ['trabajador', 'detalle'],
    default: 'trabajador',
    description: 'Por trabajador (expandible) o detalle plano (DF §5.6).',
  })
  @IsOptional()
  @IsIn(['trabajador', 'detalle'], { message: 'Elige trabajador o detalle.' })
  vista?: 'trabajador' | 'detalle';

  @ApiPropertyOptional({ minimum: 1, default: 1, description: '50 por página (P-107, punto 7).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;
}

/** Cuerpo de POST /calificaciones/exportaciones. */
export class ExportacionDto {
  @ApiProperty({
    enum: ['calificaciones_xlsx', 'calificaciones_csv'],
    description:
      'calificaciones_xlsx: siempre todas las calificaciones, sin filtros (RN-CER-08). calificaciones_csv: solo lo filtrado.',
  })
  @IsIn(['calificaciones_xlsx', 'calificaciones_csv'], {
    message: 'Elige calificaciones_xlsx o calificaciones_csv.',
  })
  tipo!: 'calificaciones_xlsx' | 'calificaciones_csv';

  @ApiPropertyOptional({
    type: FiltrosCalificacionesDto,
    description: 'Solo el CSV: los filtros de la pantalla. El Excel los ignora.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => FiltrosCalificacionesDto)
  filtros?: FiltrosCalificacionesDto;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Obligatorio para el admin de aseguradora y el superadmin: 422 «Elige la empresa.» (P-99, #197). El admin de empresa exporta la suya.',
  })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  empresa_id?: string;
}

// ── Respuestas ──────────────────────────────────────────────────────────────

export class EstadoCalificacionRespuesta {
  @ApiProperty({
    enum: ['aprobado', 'por_vencer', 'vencido', 'desaprobado', 'en_curso', 'no_iniciado'],
  })
  codigo!: string;
  @ApiProperty({ example: 'Desaprobado' }) etiqueta!: string;
}

export class FilaCalificacionRespuesta {
  @ApiProperty({
    format: 'uuid',
    description: 'Matrícula de la que salen avance, nota e intentos.',
  })
  matricula_id!: string;
  @ApiProperty() usuario!: {
    id: string;
    nombre: string;
    nro_documento: string;
    cargo: string | null;
    sede: { id: string; nombre: string } | null;
  };
  @ApiProperty() empresa!: { id: string; razon_social: string };
  @ApiProperty() curso!: { id: string; titulo: string };
  @ApiProperty() obligatorio!: boolean;
  @ApiProperty() avance_pct!: number;
  @ApiProperty({ nullable: true, type: Number }) nota_final!: number | null;
  @ApiProperty() nota_minima!: number;
  @ApiProperty() intentos!: number;
  @ApiProperty({ type: EstadoCalificacionRespuesta }) estado!: EstadoCalificacionRespuesta;
  @ApiProperty({ description: 'Vencido, Desaprobado o Por vencer (RN-CER-07).' })
  requiere_accion!: boolean;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Desaprobado con intentos: desde cuándo puede volver a rendir (RN-CER-07, #29).',
  })
  puede_rendir_desde!: string | null;
  @ApiProperty({ nullable: true, type: String, example: 'Puede volver a rendir el 05/12/2026' })
  texto_puede_rendir!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date' }) fecha_evaluacion!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date' }) vence_en!: string | null;
  @ApiProperty({ nullable: true, type: Number }) dias_para_vencer!: number | null;
  @ApiProperty({ nullable: true, description: 'Revocado: «Vencido» con «Revocado» (P-97, #195).' })
  certificado!: { id: string; codigo: string; revocado: boolean } | null;
  @ApiProperty({
    nullable: true,
    description: 'Matrícula de recertificación: «Recertificación: {estado} · {avance} %» (P-96).',
  })
  recertificacion!: { estado: EstadoCalificacionRespuesta; avance_pct: number } | null;
}

export class TrabajadorCalificacionesRespuesta {
  @ApiProperty() usuario!: {
    id: string;
    nombre: string;
    nro_documento: string;
    cargo: string | null;
    sede: string | null;
  };
  @ApiProperty() empresa!: { id: string; razon_social: string };
  @ApiProperty({ type: EstadoCalificacionRespuesta, description: 'El estado más urgente.' })
  estado!: EstadoCalificacionRespuesta;
  @ApiProperty() requiere_accion!: boolean;
  @ApiProperty({ nullable: true, type: Number }) promedio!: number | null;
  @ApiProperty({ description: 'Cursos Aprobado o Por vencer.' }) cursos_al_dia!: number;
  @ApiProperty() cursos_total!: number;
  @ApiProperty({ type: [FilaCalificacionRespuesta] }) cursos!: FilaCalificacionRespuesta[];
}

export class ListaCalificacionesRespuesta {
  @ApiProperty({ enum: ['trabajador', 'detalle'] }) vista!: 'trabajador' | 'detalle';
  @ApiProperty({
    description:
      'vista=trabajador: TrabajadorCalificacionesRespuesta[]; vista=detalle: FilaCalificacionRespuesta[].',
  })
  datos!: (TrabajadorCalificacionesRespuesta | FilaCalificacionRespuesta)[];
  @ApiProperty({ description: 'Trabajadores (vista por trabajador) o filas (detalle).' })
  total!: number;
  @ApiProperty() filas!: number;
  @ApiProperty() page!: number;
  @ApiProperty() por_pagina!: number;
}

export class GrupoAprobacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() evaluaciones!: number;
  @ApiProperty({ nullable: true, type: Number }) aprobacion_pct!: number | null;
  @ApiProperty({ nullable: true, type: Number }) promedio!: number | null;
}

export class ResumenCalificacionesRespuesta {
  @ApiProperty({
    description:
      'Promedio general, % de aprobación (nota ≥ nota mínima de la fila), desaprobados, recertificación y pendientes (P-107).',
  })
  indicadores!: {
    promedio: number | null;
    evaluaciones: number;
    aprobados: number;
    aprobacion_pct: number | null;
    desaprobados: number;
    recertificacion: { total: number; vencidos: number; por_vencer: number };
    pendientes: { total: number; en_curso: number; no_iniciado: number };
  };
  @ApiProperty({ description: '0–10, 11–13, 14–16 y 17–20, con decimales (P-107, punto 5).' })
  distribucion!: { rango: string; cantidad: number }[];
  @ApiProperty({
    type: [GrupoAprobacionRespuesta],
    description: 'Sin el filtro de curso (CP-CAL-02).',
  })
  por_curso!: GrupoAprobacionRespuesta[];
  @ApiProperty({ type: [GrupoAprobacionRespuesta], description: 'Sin el filtro de sede.' })
  por_sede!: GrupoAprobacionRespuesta[];
  @ApiProperty({ description: 'Chips de estado con su cantidad, sin el filtro de estado.' })
  estados!: { estado: string; etiqueta: string; cantidad: number }[];
  @ApiProperty() filas_filtradas!: number;
  @ApiProperty({ description: 'Todas las filas del alcance: las del Excel (CP-CAL-04).' })
  filas_total!: number;
  @ApiProperty() hay_filtros!: boolean;
}

export class ExportacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({
    enum: [
      'calificaciones_xlsx',
      'calificaciones_csv',
      'reporte_avance_pdf',
      'reporte_avance_xlsx',
      'informe_encuesta_pdf',
    ],
  })
  tipo!: string;
  @ApiProperty({ enum: ['pendiente', 'procesando', 'lista', 'fallida'] }) estado!: string;
  @ApiProperty({ nullable: true, type: Number }) filas!: number | null;
  @ApiProperty({ description: 'Más de 5,000 filas: llega por correo (RN-CER-09).' })
  por_correo!: boolean;
  @ApiProperty({ nullable: true, type: String, example: 'Te enviaremos el archivo por correo' })
  mensaje!: string | null;
  @ApiProperty({ format: 'date-time', description: 'El archivo vence a las 24 horas.' })
  expira_en!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Nombre del archivo, ya generado.' })
  archivo!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'URL firmada de 15 minutos; solo con estado lista.',
  })
  url!: string | null;
  @ApiProperty({ format: 'date-time' }) creado_en!: string;
}
