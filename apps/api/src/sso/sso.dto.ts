import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID, ValidateBy } from 'class-validator';
import {
  esDominioValido,
  MENSAJE_DOMINIO_INVALIDO,
  normalizarDominio,
  PROVEEDORES_SSO,
  type ProveedorSso,
} from './dominio.js';

const MENSAJE_PROVEEDOR = 'Elige Microsoft o Google.';
const MENSAJE_ACTIVA = 'Indica si la conexión está activa.';
const MENSAJE_EMPRESA = 'La empresa no es válida.';

const normalizar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizarDominio(value) : value;

/** RN-SEG-10: dominio permitido, normalizado a minúsculas y validado (VARCHAR(120)). */
function DominioPermitido(): PropertyDecorator {
  return (destino, propiedad) => {
    Transform(normalizar)(destino, propiedad);
    ValidateBy(
      {
        name: 'esDominio',
        validator: { validate: (v: unknown) => typeof v === 'string' && esDominioValido(v) },
      },
      { message: MENSAJE_DOMINIO_INVALIDO },
    )(destino, propiedad);
  };
}

export class CrearConexionSsoDto {
  @ApiProperty({ enum: PROVEEDORES_SSO })
  @IsIn(PROVEEDORES_SSO, { message: MENSAJE_PROVEEDOR })
  proveedor!: ProveedorSso;

  @ApiProperty({ example: 'andina.pe', maxLength: 120 })
  @DominioPermitido()
  dominio_permitido!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean({ message: MENSAJE_ACTIVA })
  activa?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Solo el superadmin: empresa de la conexión. El admin de empresa usa la suya.',
  })
  @IsOptional()
  @IsUUID('all', { message: MENSAJE_EMPRESA })
  empresa_id?: string;
}

export class ActualizarConexionSsoDto {
  @ApiPropertyOptional({ enum: PROVEEDORES_SSO })
  @IsOptional()
  @IsIn(PROVEEDORES_SSO, { message: MENSAJE_PROVEEDOR })
  proveedor?: ProveedorSso;

  @ApiPropertyOptional({ example: 'andina.pe', maxLength: 120 })
  @IsOptional()
  @DominioPermitido()
  dominio_permitido?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: MENSAJE_ACTIVA })
  activa?: boolean;
}

export class ListarConexionesSsoQuery {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por empresa (superadmin).' })
  @IsOptional()
  @IsUUID('all', { message: MENSAJE_EMPRESA })
  empresa_id?: string;
}

export class ConexionSsoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  empresa_id!: string;

  @ApiProperty({ enum: PROVEEDORES_SSO })
  proveedor!: ProveedorSso;

  @ApiProperty({ example: 'andina.pe' })
  dominio_permitido!: string;

  @ApiProperty()
  activa!: boolean;

  @ApiProperty({ format: 'date-time' })
  creado_en!: string;

  @ApiProperty({ format: 'date-time' })
  actualizado_en!: string;
}
