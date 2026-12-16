import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Min } from 'class-validator';

// «Contenido SCORM» del admin (T-49 #340, P-161 #339): GET /gestion/scorm, solo lectura.

/** Filtros de GET /gestion/scorm. */
export class ConsultaPaquetesScormDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Curso de la empresa. Fuera del alcance o eliminado: 404 NO_ENCONTRADO.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido.' })
  curso_id?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1, description: '50 por página.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;
}

export class CursoDePaqueteRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'ALT2' }) codigo: string;
  @ApiProperty({ example: 'Trabajos en altura' }) titulo: string;
}

export class LeccionDePaqueteRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Simulación de rescate' }) titulo: string;
  @ApiProperty({ example: 1, description: 'Orden del módulo en el curso.' }) modulo_orden: number;
  @ApiProperty({ example: 2, description: 'Orden de la lección en su módulo.' }) orden: number;
}

export class EstadoPaqueteRespuesta {
  @ApiProperty({ enum: ['procesando', 'listo', 'error'] })
  codigo: 'procesando' | 'listo' | 'error';
  @ApiProperty({ example: 'Listo' }) etiqueta: string;
}

export class PaqueteScormFilaRespuesta {
  @ApiProperty({ format: 'uuid', description: 'paquete_scorm.id' }) id: string;
  @ApiProperty({ type: CursoDePaqueteRespuesta }) curso: CursoDePaqueteRespuesta;
  @ApiProperty({ type: LeccionDePaqueteRespuesta }) leccion: LeccionDePaqueteRespuesta;
  @ApiProperty({
    enum: ['1.2', '2004'],
    nullable: true,
    type: String,
    description: 'Solo cuando el paquete está listo (T-19 #184).',
  })
  version_scorm: '1.2' | '2004' | null;
  @ApiProperty({ example: 48_234_112, description: 'Tamaño del ZIP en bytes (recurso.bytes).' })
  bytes: number;
  @ApiProperty({ type: String, format: 'date-time', description: 'Fecha de subida.' })
  subido_en: string;
  @ApiProperty({ type: EstadoPaqueteRespuesta }) estado: EstadoPaqueteRespuesta;
  @ApiProperty({ nullable: true, type: String, description: 'Motivo del error del procesamiento.' })
  error: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Razón social de la empresa del curso; solo para el superadmin.',
  })
  empresa: string | null;
}

export class ReferenciaCursoScormRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Trabajos en altura' }) nombre: string;
}

export class ListaPaquetesScormRespuesta {
  @ApiProperty({ type: [PaqueteScormFilaRespuesta] }) datos: PaqueteScormFilaRespuesta[];
  @ApiProperty({ description: 'Paquetes con el filtro aplicado.' }) total: number;
  @ApiProperty() page: number;
  @ApiProperty({ example: 50 }) por_pagina: number;
  @ApiProperty({
    type: [ReferenciaCursoScormRespuesta],
    description: 'Cursos con paquetes SCORM, para el filtro.',
  })
  cursos: ReferenciaCursoScormRespuesta[];
}
