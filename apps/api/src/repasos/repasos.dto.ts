import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsUUID } from 'class-validator';

const ALCANCES = ['todos', 'alto_riesgo', 'elegidos'] as const;

/** PUT /repasos/configuracion (RN-RPS-02). Los valores permitidos los valida @novit/reglas. */
export class GuardarConfigRepasoDto {
  @ApiProperty({ description: 'Desactivado, no se crean repasos nuevos.' })
  @IsBoolean()
  activo: boolean;

  @ApiProperty({ type: [Number], example: [7, 30, 90], description: '1 a 5 valores de 1 a 365.' })
  @IsArray()
  @IsInt({ each: true })
  dias: number[];

  @ApiProperty({ enum: [1, 2, 3, 5] })
  @IsInt()
  preguntas: number;

  @ApiProperty({ enum: ALCANCES })
  @IsIn(ALCANCES)
  alcance: (typeof ALCANCES)[number];

  @ApiProperty({ type: [String], format: 'uuid', description: 'Solo con alcance «elegidos».' })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID(undefined, { each: true })
  curso_ids: string[];

  @ApiProperty({ enum: [3, 7, 15] })
  @IsInt()
  plazo_dias: number;

  @ApiProperty()
  @IsBoolean()
  avisar_correo: boolean;
}

export class CursoConfigurable {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty()
  titulo: string;
  @ApiProperty()
  alto_riesgo: boolean;
}

export class ConfigRepasoRespuesta extends GuardarConfigRepasoDto {
  @ApiProperty({
    enum: ['empresa', 'aseguradora', 'inicial'],
    description: 'De quién es la configuración vigente (RN-RPS-01).',
  })
  origen: 'empresa' | 'aseguradora' | 'inicial';

  @ApiProperty({
    description: 'Quien consulta edita la general (aseguradora) y no la de su empresa.',
  })
  general: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  actualizado_en: string | null;

  @ApiProperty({
    type: Number,
    description: 'Empresas con su propia configuración (solo la general).',
  })
  empresas_con_propia: number;

  @ApiProperty({ type: [CursoConfigurable] })
  cursos: CursoConfigurable[];
}

class CursoRepaso {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty()
  titulo: string;
}

export class RepasoPendiente {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty({ type: CursoRepaso })
  curso: CursoRepaso;
  @ApiProperty({ description: 'Días después de aprobar.' })
  dia: number;
  @ApiProperty()
  preguntas: number;
  @ApiProperty()
  respondidas: number;
  @ApiProperty({ format: 'date-time' })
  vence_en: string;
}

class AlternativaRepaso {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty()
  texto: string;
}

/** Lo que se ve de una pregunta ya respondida. */
export class CorreccionRepaso {
  @ApiProperty()
  correcta: boolean;
  @ApiProperty({ type: [String] })
  marcadas: string[];
  @ApiProperty({ type: [String] })
  correctas: string[];
  @ApiProperty({ type: String, nullable: true })
  explicacion: string | null;
}

class PreguntaRepaso {
  @ApiProperty({ format: 'uuid' })
  pregunta_id: string;
  @ApiProperty({ enum: ['unica', 'multiple', 'verdadero_falso'] })
  tipo: string;
  @ApiProperty()
  enunciado: string;
  @ApiProperty({ type: [AlternativaRepaso] })
  alternativas: AlternativaRepaso[];
  @ApiProperty({ type: CorreccionRepaso, nullable: true, description: 'Nulo hasta responderla.' })
  correccion: CorreccionRepaso | null;
}

export class RepasoRespuesta {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty({ type: CursoRepaso })
  curso: CursoRepaso;
  @ApiProperty()
  dia: number;
  @ApiProperty({ enum: ['pendiente', 'respondido', 'no_respondido'] })
  estado: 'pendiente' | 'respondido' | 'no_respondido';
  @ApiProperty({ format: 'date-time' })
  vence_en: string;
  @ApiProperty({ type: [CursoRepaso], description: 'Lecturas del curso, para repasar.' })
  lecturas: CursoRepaso[];
  @ApiProperty({ type: [PreguntaRepaso] })
  preguntas: PreguntaRepaso[];
}

export class ResponderRepasoDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  pregunta_id: string;

  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID(undefined, { each: true })
  alternativas: string[];
}

class CifrasRepasoDto {
  @ApiProperty()
  enviados: number;
  @ApiProperty()
  respondidos: number;
  @ApiProperty()
  pendientes: number;
  @ApiProperty()
  no_respondidos: number;
  @ApiProperty({ type: Number, nullable: true })
  aciertos_pct: number | null;
}

class CursoResultadoRepaso extends CifrasRepasoDto {
  @ApiProperty({ type: CursoRepaso })
  curso: CursoRepaso;
}

class PreguntaFalladaDto {
  @ApiProperty({ format: 'uuid' })
  pregunta_id: string;
  @ApiProperty()
  curso: string;
  @ApiProperty()
  enunciado: string;
  @ApiProperty({ type: String, nullable: true })
  explicacion: string | null;
  @ApiProperty()
  respuestas: number;
  @ApiProperty()
  fallas: number;
}

export class ResultadosRepasoRespuesta {
  @ApiProperty({ description: 'Repasos creados en estos últimos días.' })
  periodo_dias: number;
  @ApiProperty({ type: CifrasRepasoDto })
  resumen: CifrasRepasoDto;
  @ApiProperty({ type: [CursoResultadoRepaso] })
  cursos: CursoResultadoRepaso[];
  @ApiProperty({
    type: [PreguntaFalladaDto],
    description: 'Las que más se fallan, para la charla.',
  })
  mas_falladas: PreguntaFalladaDto[];
}
