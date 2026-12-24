import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { DisenoCorreo, RolCorreo } from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ValidateBy,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { esBuzonValido } from '../../infraestructura/correo/modo-pruebas.js';

// T-135 (#562): DTO de /plantillas-correo (07 §12; RN-NOT-08, RN-NOT-09 y RN-NOT-10). Los textos y los
// rangos se validan en el servicio con las reglas de @novit/reglas, para dar el mismo 422 que la
// pantalla.

export const ROLES_PLANTILLA = [
  'trabajador',
  'supervisor',
  'admin_empresa',
  'admin_aseguradora',
  'superadmin',
  'todos',
] as const satisfies readonly RolCorreo[];
const TIPOS_CONFIG = ['dias', 'umbral', 'frecuencia'] as const;
const FRECUENCIAS = ['diaria', 'semanal', 'mensual'] as const;
const DISENOS = [
  'codigo',
  'curso',
  'avance',
  'cuenta',
  'ruta',
  'logro',
  'fecha',
  'resumen',
  'cifras',
  'cifra',
  'alerta',
  'encuesta',
  'archivo',
  'datos',
  'simple',
] as const satisfies readonly DisenoCorreo[];

/** Momento de envío (RN-NOT-09). */
export class ConfigCorreoDto {
  @ApiPropertyOptional({
    enum: TIPOS_CONFIG,
    description: 'El del correo; no cambia. Se puede omitir.',
  })
  @IsOptional()
  @IsIn(TIPOS_CONFIG, { message: 'Ese momento de envío no es el de este correo.' })
  tipo?: (typeof TIPOS_CONFIG)[number];

  @ApiPropertyOptional({
    description: 'Días (1 a 90) si tipo = dias; porcentaje (1 a 100) si tipo = umbral.',
    example: 3,
  })
  @IsOptional()
  @IsInt({ message: 'Debe ser un número entero.' })
  valor?: number;

  @ApiPropertyOptional({ enum: FRECUENCIAS, description: 'Con tipo = frecuencia.' })
  @IsOptional()
  @IsIn(FRECUENCIAS, { message: 'Elige si sale cada día, cada semana o cada mes.' })
  frecuencia?: (typeof FRECUENCIAS)[number];

  @ApiPropertyOptional({
    description: 'Semanal: 1 (lunes) a 5 (viernes). Mensual: 1 o 15. Diaria: no va. Sin él, 1.',
    example: 1,
  })
  @IsOptional()
  @IsInt({ message: 'Debe ser un número entero.' })
  dia?: number;

  @ApiPropertyOptional({ description: 'HH:MM de Lima, de 07:00 a 20:00.', example: '08:00' })
  @IsOptional()
  @IsString({ message: 'La hora va de 07:00 a 20:00.' })
  hora?: string;
}

export class ActualizarPlantillaCorreoDto {
  @ApiPropertyOptional({
    maxLength: 150,
    description: 'Solo NOVIT. De 1 a 150 caracteres; igual al original lo restablece.',
  })
  @IsOptional()
  @IsString({ message: 'Escribe el asunto.' })
  @MaxLength(5000, { message: 'El asunto lleva de 1 a 150 caracteres.' })
  asunto?: string;

  @ApiPropertyOptional({
    maxLength: 2000,
    description:
      'Solo NOVIT. De 1 a 2000 caracteres, sin saludo, botón ni pie. Solo admite las {{variables}} de la respuesta.',
  })
  @IsOptional()
  @IsString({ message: 'Escribe el mensaje.' })
  @MaxLength(20000, { message: 'El mensaje lleva de 1 a 2000 caracteres.' })
  mensaje?: string;

  @ApiPropertyOptional({
    maxLength: 40,
    description: 'Solo NOVIT, y solo si el original tiene botón. De 1 a 40 caracteres.',
  })
  @IsOptional()
  @IsString({ message: 'Escribe el botón.' })
  @MaxLength(5000, { message: 'El botón lleva de 1 a 40 caracteres.' })
  boton?: string;

  @ApiPropertyOptional({
    description: 'En el alcance de quien edita. Las 12 fijas no se desactivan (409).',
  })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  activa?: boolean;

  @ApiPropertyOptional({
    type: ConfigCorreoDto,
    description: 'Momento de envío, en el alcance de quien edita (RN-NOT-09).',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ConfigCorreoDto)
  config?: ConfigCorreoDto;
}

export class ActualizarRolPlantillasDto {
  @ApiProperty({ enum: ROLES_PLANTILLA, description: 'Correos que recibe este rol.' })
  @IsIn(ROLES_PLANTILLA, { message: 'Elige el rol.' })
  rol!: RolCorreo;

  @ApiProperty({ description: 'Activa o desactiva todos los correos del rol que no son fijos.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  activa!: boolean;
}

export class ActualizarModoPruebasDto {
  @ApiProperty({
    description: 'true: todo correo va solo al buzón de pruebas. false: llega a cada usuario.',
  })
  @IsDefined({ message: 'Debe ser verdadero o falso.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  activo!: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'email',
    description:
      'Buzón de pruebas. Sin él queda el que había; null vuelve al del entorno (CORREO_PRUEBAS).',
  })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @ValidateBy(
    { name: 'buzonValido', validator: { validate: esBuzonValido } },
    { message: 'Escribe un correo válido.' },
  )
  correo?: string | null;
}

export class ModoPruebasRespuesta {
  @ApiProperty({ description: 'RN-NOT-10: encendido, todo correo va solo al buzón de pruebas.' })
  activo!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Buzón de pruebas; enmascarado («j***@dominio») si no es NOVIT quien consulta.',
  })
  correo!: string | null;
  @ApiProperty({
    description:
      'Solo NOVIT, y solo con el dominio de correo verificado (CORREO_DOMINIO_VERIFICADO=1).',
  })
  se_puede_apagar!: boolean;
}

export class ConfigCorreoRespuesta extends ConfigCorreoDto {
  @ApiProperty({ enum: TIPOS_CONFIG })
  declare tipo: (typeof TIPOS_CONFIG)[number];
  @ApiPropertyOptional({ description: 'Texto que acompaña a los días o al porcentaje.' })
  etiqueta?: string;
}

export class OriginalPlantillaRespuesta {
  @ApiProperty() asunto!: string;
  @ApiProperty() mensaje!: string;
  @ApiProperty({ type: String, nullable: true }) boton!: string | null;
  @ApiProperty({ type: ConfigCorreoRespuesta, nullable: true })
  config!: ConfigCorreoRespuesta | null;
}

export class PuedePlantillaRespuesta {
  @ApiProperty({ description: 'Solo NOVIT.' }) editar_texto!: boolean;
  @ApiProperty() activar!: boolean;
  @ApiProperty() configurar!: boolean;
}

export class PlantillaCorreoRespuesta {
  @ApiProperty({ example: 'automatizacion_curso_por_vencer' }) clave!: string;
  @ApiProperty({ enum: ROLES_PLANTILLA }) rol!: RolCorreo;
  @ApiProperty({ example: 'Curso por vencer' }) nombre!: string;
  @ApiProperty() cuando!: string;
  @ApiProperty({ enum: DISENOS }) diseno!: DisenoCorreo;
  @ApiProperty() saludo!: boolean;
  @ApiProperty({ description: 'Seguridad y acceso: no se desactiva.' }) fija!: boolean;
  @ApiProperty() nueva!: boolean;
  @ApiProperty({ type: String, nullable: true }) nota!: string | null;
  @ApiProperty() asunto!: string;
  @ApiProperty() mensaje!: string;
  @ApiProperty({ type: String, nullable: true }) boton!: string | null;
  @ApiProperty({ type: OriginalPlantillaRespuesta }) original!: OriginalPlantillaRespuesta;
  @ApiProperty({ description: 'Estado vigente en el alcance de quien consulta.' })
  activa!: boolean;
  @ApiProperty({ type: ConfigCorreoRespuesta, nullable: true })
  config!: ConfigCorreoRespuesta | null;
  @ApiProperty({ type: [String], example: ['nombre', 'curso', 'fecha_limite', 'avance'] })
  variables!: string[];
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: 'Valores de la vista previa.',
  })
  ejemplo!: Record<string, string>;
  @ApiProperty({ type: PuedePlantillaRespuesta }) puede!: PuedePlantillaRespuesta;
}

export class ListaPlantillasCorreoRespuesta {
  @ApiProperty({ type: ModoPruebasRespuesta }) modo_pruebas!: ModoPruebasRespuesta;
  @ApiProperty({ type: [PlantillaCorreoRespuesta] }) plantillas!: PlantillaCorreoRespuesta[];
}

export class PruebaPlantillaRespuesta {
  @ApiProperty({ example: 'j***@novit.pe', description: 'A dónde salió, enmascarado.' })
  destino!: string;
  @ApiProperty({ example: 'Enviamos el correo de prueba a j***@novit.pe.' }) mensaje!: string;
}

export class CambioPlantillaRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'date-time' }) creado_en!: string;
  @ApiProperty({ example: 'plantilla_correo.editar' }) accion!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Quién hizo el cambio.' })
  usuario!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Empresa, si el cambio es de una.' })
  empresa!: string | null;
  @ApiProperty({ type: String, nullable: true }) clave!: string | null;
  @ApiProperty({ type: String, nullable: true }) nombre!: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  antes!: Record<string, unknown> | null;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  despues!: Record<string, unknown> | null;
}

export class HistorialPlantillasRespuesta {
  @ApiProperty({ type: [CambioPlantillaRespuesta] }) datos!: CambioPlantillaRespuesta[];
}
