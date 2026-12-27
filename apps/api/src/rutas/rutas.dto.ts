import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ESTADOS_RUTA,
  type EstadoRuta,
  MAXIMO_PLAZO_DIAS,
  TIPOS_ASIGNACION,
  type TipoAsignacion,
} from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  IsArray,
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
  ValidateNested,
} from 'class-validator';

const ID = { message: 'Debe ser un identificador válido.' };
const TEXTO = { message: 'Debe ser un texto.' };

/** Curso de la ruta en el editor: el orden es su posición en la lista (el primero es el 1). */
export class CursoRutaDto {
  @ApiProperty({ format: 'uuid', description: 'Curso del catálogo general o propio, publicado.' })
  @IsUUID('all', ID)
  curso_id: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'RN-RUT-04: otro curso de la ruta con un orden menor; uno como máximo (P-109, #208).',
  })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('all', ID)
  prerrequisito_curso_id?: string | null;
}

export class CrearRutaDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Solo el superadmin: empresa de la ruta. El admin de empresa crea en la suya.',
  })
  @IsOptional()
  @IsUUID('all', ID)
  empresa_id?: string;

  @ApiProperty({ maxLength: 100, example: 'Inducción operativa' })
  @IsString(TEXTO)
  @MinLength(1, { message: 'Escribe el nombre de la ruta.' })
  @MaxLength(100, { message: 'Usa hasta 100 caracteres.' })
  nombre: string;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 1000 })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString(TEXTO)
  @MaxLength(1000, { message: 'Usa hasta 1,000 caracteres.' })
  descripcion?: string | null;

  @ApiProperty({
    type: [CursoRutaDto],
    description: 'RN-RUT-01: de 1 a 30 cursos sin repetir, en orden.',
  })
  @IsArray({ message: 'Debe ser una lista.' })
  @ValidateNested({ each: true })
  @Type(() => CursoRutaDto)
  cursos: CursoRutaDto[];
}

export class EditarRutaDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString(TEXTO)
  @MinLength(1, { message: 'Escribe el nombre de la ruta.' })
  @MaxLength(100, { message: 'Usa hasta 100 caracteres.' })
  nombre?: string;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 1000 })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString(TEXTO)
  @MaxLength(1000, { message: 'Usa hasta 1,000 caracteres.' })
  descripcion?: string | null;

  @ApiPropertyOptional({
    type: [CursoRutaDto],
    description:
      'Reemplaza la lista. Agregar un curso a una ruta activa matricula en él, en cola; quitarlo o cambiar el orden no cierra matrículas (P-111, #210).',
  })
  @IsOptional()
  @IsArray({ message: 'Debe ser una lista.' })
  @ValidateNested({ each: true })
  @Type(() => CursoRutaDto)
  cursos?: CursoRutaDto[];

  @ApiPropertyOptional({
    enum: ESTADOS_RUTA,
    description:
      '08 (P-111 #210): borrador → activa, activa → archivada y archivada → activa; otra, 409 TRANSICION_INVALIDA.',
  })
  @IsOptional()
  @IsIn(ESTADOS_RUTA, { message: 'Elige un estado válido.' })
  estado?: EstadoRuta;
}

export class AsignarRutaDto {
  @ApiProperty({ enum: TIPOS_ASIGNACION })
  @IsIn(TIPOS_ASIGNACION, { message: 'Elige a quién asignar la ruta.' })
  tipo: TipoAsignacion;

  @ApiProperty({ format: 'uuid', description: 'Id del puesto, área, sede o usuario.' })
  @IsUUID('all', ID)
  objetivo_id: string;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 1,
    maximum: MAXIMO_PLAZO_DIAS,
    description:
      'Días para completar: matricula.fecha_limite = día de la matrícula + plazo; sin plazo, sin fecha límite (P-110, #209).',
  })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsInt({ message: 'Escribe un número entero de días.' })
  @Min(1, { message: 'El plazo debe ser de al menos 1 día.' })
  @Max(MAXIMO_PLAZO_DIAS, { message: 'El plazo puede ser de hasta 3,650 días.' })
  plazo_dias?: number | null;
}

// ── Respuestas ────────────────────────────────────────────────────────────────

export class CursoDeRutaResumen {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'SST' }) codigo: string;
  @ApiProperty() titulo: string;
  @ApiProperty({ description: 'Minutos.' }) duracion_min: number;
  @ApiProperty({ enum: ['borrador', 'anunciado', 'publicado', 'archivado'] }) estado: string;
  @ApiProperty({ description: 'Curso propio de la empresa (no del catálogo general).' })
  propio: boolean;
}

export class CursoDeRutaRespuesta {
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty({ example: 1 }) orden: number;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  prerrequisito_curso_id: string | null;
  @ApiProperty({ type: CursoDeRutaResumen }) curso: CursoDeRutaResumen;
}

export class RutaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) empresa_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ nullable: true, type: String }) descripcion: string | null;
  @ApiProperty({ enum: ESTADOS_RUTA }) estado: string;
  @ApiProperty({ type: [CursoDeRutaRespuesta] }) cursos: CursoDeRutaRespuesta[];
  @ApiProperty({ description: 'Suma de la duración de los cursos, en minutos.' })
  duracion_min: number;
  @ApiProperty() asignaciones: number;
  @ApiProperty() creado_en: string;
  @ApiProperty() actualizado_en: string;
}

/** Ruta en GET /rutas, con el avance de sus trabajadores (T-82 #437; P-178 #433, punto 3). */
export class RutaDeListaRespuesta extends RutaRespuesta {
  @ApiProperty({
    nullable: true,
    type: Number,
    minimum: 0,
    maximum: 100,
    example: 75,
    description:
      'Promedio, en entero, del avance de «Mis rutas» de los trabajadores activos asignados. ' +
      'Nulo si la ruta no está activa o no tiene trabajadores activos asignados.',
  })
  avance_pct: number | null;
}

export class ListaRutasRespuesta {
  @ApiProperty({ type: [RutaDeListaRespuesta] }) datos: RutaDeListaRespuesta[];
  @ApiProperty() total: number;
}

export class OmisionRutaRespuesta {
  @ApiProperty({ format: 'uuid' }) usuario_id: string;
  @ApiProperty({ example: 'Juan Alberto Quispe Mamani' }) nombre: string;
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty() curso: string;
  @ApiProperty({ example: 'RN-RUT-03' }) regla: string;
  @ApiProperty({ example: 'Ya aprobó este curso y sigue vigente.' }) motivo: string;
}

export class ObjetivoAsignacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Electricista' }) nombre: string;
}

export class AsignacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) ruta_id: string;
  @ApiProperty({ enum: TIPOS_ASIGNACION }) tipo: string;
  @ApiProperty({ type: ObjetivoAsignacionRespuesta }) objetivo: ObjetivoAsignacionRespuesta;
  @ApiProperty({ nullable: true, type: Number }) plazo_dias: number | null;
  @ApiProperty() creado_en: string;
  @ApiProperty({
    enum: ['en_cola', 'procesada'],
    description: 'en_cola hasta que el job matricula a quienes coinciden (P-143, #276).',
  })
  proceso: string;
  @ApiProperty({
    description:
      'Matrículas que creó, también las de quienes llegaron después (RN-RUT-02, P-111 #210).',
  })
  matriculas_creadas: number;
  @ApiProperty({ description: 'Omitidas en la primera corrida (RN-PRO-01, RN-RUT-03).' })
  matriculas_omitidas: number;
  @ApiProperty({
    type: [OmisionRutaRespuesta],
    description: 'Hasta 100 omitidas de la primera corrida, con su motivo (CP-RUT-06).',
  })
  omitidas: OmisionRutaRespuesta[];
}

export class ListaAsignacionesRespuesta {
  @ApiProperty({ type: [AsignacionRespuesta] }) datos: AsignacionRespuesta[];
  @ApiProperty() total: number;
}
