import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LIMITES_RESENA, MENSAJES_RESENA } from '@novit/reglas';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const ESTADOS_RESENA = ['publicada', 'oculta'] as const;

/** PUT /cursos/{id}/resena (RN-PRO-09). */
export class GuardarResenaDto {
  @ApiProperty({ minimum: 1, maximum: 5, example: 4, description: 'Obligatorias (RN-PRO-09).' })
  @IsIn([1, 2, 3, 4, 5], { message: MENSAJES_RESENA.estrellas })
  estrellas: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: LIMITES_RESENA.comentarioMax,
    description: 'Opcional, hasta 600 caracteres sin contar los espacios de los lados.',
    example: 'Muy claro y práctico. Lo aplico en obra.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  // Tope de transporte; el de RN-PRO-09 (600, sin los espacios de los lados) lo aplica la regla.
  @MaxLength(4000, { message: MENSAJES_RESENA.comentarioLargo })
  comentario?: string | null;
}

/** GET /cursos/{id}/resenas */
export class FiltroResenasDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  @Max(50, { message: 'Hasta 50 por página.' })
  por_pagina?: number;
}

export class ResenaPropiaRespuesta {
  @ApiProperty({ minimum: 1, maximum: 5 }) estrellas: number;
  @ApiProperty({ type: String, nullable: true }) comentario: string | null;
  @ApiProperty({
    enum: ESTADOS_RESENA,
    description: 'oculta: la moderó NOVIT; no se muestra a los demás.',
  })
  estado: string;
  @ApiProperty({ format: 'date-time' }) actualizado_en: string;
}

export class GuardarResenaRespuesta extends ResenaPropiaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty({ description: 'true si se creó; false si editó la que ya tenía (RN-PRO-09).' })
  creada: boolean;
}

export class AutorResenaRespuesta {
  @ApiProperty({ example: 'Norma Quispe' }) nombre: string;
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Soldador',
    description: 'Puesto del autor.',
  })
  cargo: string | null;
}

export class ResenaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ minimum: 1, maximum: 5 }) estrellas: number;
  @ApiProperty({ type: String, nullable: true }) comentario: string | null;
  @ApiProperty({ type: AutorResenaRespuesta }) autor: AutorResenaRespuesta;
  @ApiProperty({ description: 'Es la reseña del usuario que consulta.' }) propia: boolean;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
  @ApiProperty({ format: 'date-time' }) actualizado_en: string;
}

export class DistribucionRespuesta {
  @ApiProperty({ minimum: 1, maximum: 5 }) estrellas: number;
  @ApiProperty() cantidad: number;
}

export class ListaResenasRespuesta {
  @ApiProperty({ type: [ResenaRespuesta] }) datos: ResenaRespuesta[];
  @ApiProperty({ description: 'Reseñas publicadas que ve el usuario.' }) total: number;
  @ApiProperty() page: number;
  @ApiProperty() por_pagina: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 4.5,
    description: 'Promedio de estrellas con un decimal; null sin reseñas.',
  })
  promedio: number | null;
  @ApiProperty({ type: [DistribucionRespuesta], description: 'Cantidad por estrellas, de 5 a 1.' })
  distribucion: DistribucionRespuesta[];
}
