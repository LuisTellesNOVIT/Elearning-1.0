import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { CursoDeCertificadoRespuesta, EstadoCertificadoRespuesta } from './certificados.dto.js';

// Certificados del admin (HU-A09 #73; 07 §9; P-97 #195 y P-98 #196).

const ESTADOS = ['vigente', 'por_vencer', 'vencido', 'revocado'] as const;
const UUID_MENSAJE = 'Debe ser un identificador válido.';

/** Filtros de GET /certificados (P-98, punto 1). */
export class ConsultaCertificadosDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Empresa (consola del superadmin, T-71 #412). Sin él, todo el alcance; una empresa fuera del alcance o inexistente responde 404.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'empresa_id debe ser un identificador válido.' })
  empresa_id?: string;

  @ApiPropertyOptional({ enum: ESTADOS, description: 'Estado del certificado (RN-CER-04).' })
  @IsOptional()
  @IsIn(ESTADOS, { message: 'Elige un estado de la lista.' })
  estado?: (typeof ESTADOS)[number];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  curso_id?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Sede del trabajador. Ajena: 404.' })
  @IsOptional()
  @IsUUID('all', { message: UUID_MENSAJE })
  sede_id?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Nombre, documento o código, sin mayúsculas ni tildes.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto.' })
  @MaxLength(100, { message: 'La búsqueda admite hasta 100 caracteres.' })
  q?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1, description: '50 por página.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;
}

/** Cuerpo de POST /certificados/{id}/revocar (RN-CER-06). */
export class RevocarCertificadoDto {
  @ApiProperty({
    minLength: 10,
    maxLength: 500,
    example: 'Emitido por error en la carga',
    description: 'Obligatorio: si falta, 422 «Escribe el motivo de la revocación.».',
  })
  @IsOptional()
  motivo?: unknown;
}

// ── Respuestas ──────────────────────────────────────────────────────────────

export class TrabajadorDeCertificadoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Norma Quispe Huamán' }) nombre: string;
  @ApiProperty({ example: 'dni' }) tipo_documento: string;
  @ApiProperty({ example: '45392423' }) nro_documento: string;
}

export class ReferenciaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Planta Lima' }) nombre: string;
}

export class CertificadoAdminRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'FS-SST-2026-7KQ2M9XA' }) codigo: string;
  @ApiProperty({ type: EstadoCertificadoRespuesta }) estado: EstadoCertificadoRespuesta;
  @ApiProperty({ type: TrabajadorDeCertificadoRespuesta })
  trabajador: TrabajadorDeCertificadoRespuesta;
  @ApiProperty({ type: ReferenciaRespuesta, nullable: true }) sede: ReferenciaRespuesta | null;
  @ApiProperty({ type: ReferenciaRespuesta, description: 'Empresa (útil para el superadmin).' })
  empresa: ReferenciaRespuesta;
  @ApiProperty({ type: CursoDeCertificadoRespuesta }) curso: CursoDeCertificadoRespuesta;
  @ApiProperty({ example: 16.0 }) nota: number;
  @ApiProperty({ type: String, format: 'date' }) emitido_en: string;
  @ApiProperty({ type: String, format: 'date' }) vence_en: string;
  @ApiProperty({ description: '«Descargar PDF» y «Reenviar»: false si está revocado (P-97).' })
  descargable: boolean;
  @ApiProperty({ example: '/verificar/FS-SST-2026-7KQ2M9XA' }) enlace_verificacion: string;
}

export class ConteoEstadoCertificadoRespuesta {
  @ApiProperty({ enum: ['todos', ...ESTADOS] }) estado: string;
  @ApiProperty({ example: 'Por vencer' }) etiqueta: string;
  @ApiProperty() cantidad: number;
}

export class ListaCertificadosAdminRespuesta {
  @ApiProperty({ type: [CertificadoAdminRespuesta] }) datos: CertificadoAdminRespuesta[];
  @ApiProperty({ description: 'Certificados con todos los filtros.' }) total: number;
  @ApiProperty() page: number;
  @ApiProperty({ example: 50 }) por_pagina: number;
  @ApiProperty({
    type: [ConteoEstadoCertificadoRespuesta],
    description: 'Chips por estado: conteo con los demás filtros (q, curso_id, sede_id).',
  })
  estados: ConteoEstadoCertificadoRespuesta[];
  @ApiProperty({
    type: [ReferenciaRespuesta],
    description: 'Cursos con certificados, para el filtro.',
  })
  cursos: ReferenciaRespuesta[];
  @ApiProperty({
    type: [ReferenciaRespuesta],
    description: 'Sedes con certificados, para el filtro.',
  })
  sedes: ReferenciaRespuesta[];
}

export class ReenvioCertificadoRespuesta {
  @ApiProperty({ format: 'uuid' }) certificado_id: string;
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description: 'Envío en la bitácora (envio_mensaje); null si no sale por correo (RN-NOT-01).',
  })
  envio_id: string | null;
  @ApiProperty({ example: 1, description: 'Reenvíos de este certificado hoy (máximo 3).' })
  reenvios_hoy: number;
  @ApiProperty({ example: 'Reenviamos el certificado a Norma Quispe Huamán.' }) mensaje: string;
}

export class RevocacionCertificadoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'FS-SST-2026-7KQ2M9XA' }) codigo: string;
  @ApiProperty({ type: EstadoCertificadoRespuesta }) estado: EstadoCertificadoRespuesta;
}
