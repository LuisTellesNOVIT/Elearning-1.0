import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ESTADOS_USUARIO,
  ROLES_DE_EQUIPO,
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '@novit/reglas';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { InvitacionRespuesta } from './usuarios.dto.js';

// «Equipo» de la consola (HU-S06 #325, P-157 #321; 07 §3, /consola/usuarios).

const TEXTO = { message: 'Debe ser un texto.' };
const LARGO = { message: 'El texto es demasiado largo.' };

export class CrearMiembroEquipoDto {
  @ApiProperty({ enum: TIPOS_DOCUMENTO, example: 'dni' })
  @IsIn(TIPOS_DOCUMENTO, { message: 'Elige DNI, CE o pasaporte.' })
  tipo_documento: TipoDocumento;

  @ApiProperty({ example: '41239876', description: 'RN-USR-01' })
  @IsString(TEXTO)
  @MaxLength(20, { message: 'El documento es demasiado largo.' })
  nro_documento: string;

  @ApiProperty({ example: 'Carla', description: 'RN-USR-02' })
  @IsString(TEXTO)
  @MaxLength(200, LARGO)
  nombres: string;

  @ApiProperty({ example: 'Rojas' })
  @IsString(TEXTO)
  @MaxLength(200, LARGO)
  apellido_paterno: string;

  @ApiPropertyOptional({ example: 'Salazar', nullable: true })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200, LARGO)
  apellido_materno?: string | null;

  @ApiProperty({
    example: 'carla.rojas@example.com',
    description: 'Obligatorio: la invitación sale por correo (RN-USR-03, RN-USR-05).',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(320, LARGO)
  email?: string | null;

  @ApiPropertyOptional({
    example: '987001001',
    nullable: true,
    description: 'Opcional: 9 dígitos que empiezan con 9 (RN-USR-04).',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(20, LARGO)
  celular?: string | null;

  @ApiProperty({ enum: ROLES_DE_EQUIPO, example: 'admin_aseguradora' })
  @IsIn(ROLES_DE_EQUIPO, { message: 'Elige admin de aseguradora o superadmin.' })
  rol: (typeof ROLES_DE_EQUIPO)[number];

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo para admin_aseguradora. Sin él se usa la única aseguradora activa; con más de una, 422 «Elige la aseguradora.».',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Elige la aseguradora.' })
  aseguradora_id?: string | null;
}

export class AseguradoraEquipo {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'FeSeguros S.A.' }) razon_social: string;
}

export class MiembroEquipoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: TIPOS_DOCUMENTO }) tipo_documento: string;
  @ApiProperty() nro_documento: string;
  @ApiProperty() nombres: string;
  @ApiProperty() apellido_paterno: string;
  @ApiProperty({ nullable: true, type: String }) apellido_materno: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Últimos 9 dígitos.' })
  celular: string | null;
  @ApiProperty({ enum: ROLES_DE_EQUIPO }) rol: string;
  @ApiProperty({ type: AseguradoraEquipo, nullable: true, description: 'Solo admin_aseguradora.' })
  aseguradora: AseguradoraEquipo | null;
  @ApiProperty({ enum: ESTADOS_USUARIO }) estado: string;
  @ApiProperty({
    description: 'Es la cuenta de quien consulta (no puede desactivarse, RN-USR-08).',
  })
  es_propio: boolean;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) ultimo_acceso: string | null;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
}

export class ListaEquipoRespuesta {
  @ApiProperty({ type: [MiembroEquipoRespuesta] }) datos: MiembroEquipoRespuesta[];
  @ApiProperty({
    type: [AseguradoraEquipo],
    description:
      'Aseguradoras activas para el alta de un admin_aseguradora; con una sola no se muestra selector.',
  })
  aseguradoras: AseguradoraEquipo[];
}

export class AltaMiembroEquipoRespuesta {
  @ApiProperty({ type: MiembroEquipoRespuesta }) usuario: MiembroEquipoRespuesta;
  @ApiProperty({ type: InvitacionRespuesta }) invitacion: InvitacionRespuesta;
}
