import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NIVELES_PUESTO, type NivelPuesto } from '@novit/reglas';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

const TEXTO = { message: 'Debe ser un texto.' };
const UUID_VALIDO = { message: 'Debe ser un identificador válido.' };

/** El superadmin indica la empresa; el admin_empresa usa la suya (RN-SEG-08). */
class ConEmpresa {
  @ApiPropertyOptional({ format: 'uuid', description: 'Solo superadmin: empresa de destino.' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;
}

export class CrearSedeDto extends ConEmpresa {
  @ApiProperty({ example: 'Planta Lima', minLength: 2, maxLength: 80 })
  @IsString(TEXTO)
  nombre: string;

  @ApiPropertyOptional({ example: 'Lima', maxLength: 40 })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(40, { message: 'Usa hasta 40 caracteres.' })
  region?: string;

  @ApiPropertyOptional({ example: 'Av. Argentina 1234, Callao', maxLength: 200 })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200, { message: 'Usa hasta 200 caracteres.' })
  direccion?: string;
}

export class EditarSedeDto {
  @ApiPropertyOptional({ example: 'Planta Lima', minLength: 2, maxLength: 80 })
  @IsOptional()
  @IsString(TEXTO)
  nombre?: string;

  @ApiPropertyOptional({ maxLength: 40, nullable: true })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(40, { message: 'Usa hasta 40 caracteres.' })
  region?: string | null;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200, { message: 'Usa hasta 200 caracteres.' })
  direccion?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  activa?: boolean;
}

export class CrearAreaDto extends ConEmpresa {
  @ApiProperty({ example: 'Operaciones', minLength: 2, maxLength: 80 })
  @IsString(TEXTO)
  nombre: string;
}

export class EditarAreaDto {
  @ApiProperty({ example: 'Operaciones', minLength: 2, maxLength: 80 })
  @IsString(TEXTO)
  nombre: string;
}

export class CrearPuestoDto extends ConEmpresa {
  @ApiProperty({ example: 'Soldador', minLength: 2, maxLength: 80 })
  @IsString(TEXTO)
  nombre: string;

  @ApiProperty({
    enum: NIVELES_PUESTO,
    description: 'Decide si el correo es obligatorio (RN-USR-03).',
  })
  @IsIn(NIVELES_PUESTO, { message: 'Elige un nivel válido.' })
  nivel: NivelPuesto;

  @ApiProperty()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  alto_riesgo: boolean;
}

export class EditarPuestoDto {
  @ApiPropertyOptional({ example: 'Soldador', minLength: 2, maxLength: 80 })
  @IsOptional()
  @IsString(TEXTO)
  nombre?: string;

  @ApiPropertyOptional({ enum: NIVELES_PUESTO })
  @IsOptional()
  @IsIn(NIVELES_PUESTO, { message: 'Elige un nivel válido.' })
  nivel?: NivelPuesto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  alto_riesgo?: boolean;
}

export class FiltroEstructuraDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Admin de aseguradora y superadmin.' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;
}

export class SedeRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) empresa_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ nullable: true, type: String }) region: string | null;
  @ApiProperty({ nullable: true, type: String }) direccion: string | null;
  @ApiProperty() activa: boolean;
  @ApiProperty({ description: 'Usuarios asignados que no están inactivos (RN-ORG-05).' })
  usuarios_asignados: number;
}

export class AreaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) empresa_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty() usuarios_asignados: number;
}

export class PuestoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) empresa_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ enum: NIVELES_PUESTO }) nivel: NivelPuesto;
  @ApiProperty() alto_riesgo: boolean;
  @ApiProperty() usuarios_asignados: number;
}
