import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Esquemas de OpenAPI de la API de Emifast (07 §17, «Integración Emifast: ejemplos»). Los cuerpos de
 * entrada se validan en los servicios: una fila inválida no rechaza el lote (RN-INT-15).
 */

export class TokenEmifastDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…' }) access_token!: string;
  @ApiProperty({ example: 'Bearer' }) token_type!: 'Bearer';
  @ApiProperty({ example: 3600, description: 'RN-INT-17: 1 hora.' }) expires_in!: number;
  @ApiProperty({ example: 'emifast:write' }) scope!: string;
}

export class SolicitudTokenDto {
  @ApiProperty({ example: 'client_credentials' }) grant_type!: string;
  @ApiPropertyOptional({ description: 'O en Authorization: Basic.' }) client_id?: string;
  @ApiPropertyOptional({ description: 'O en Authorization: Basic.' }) client_secret?: string;
}

class PolizaEntradaDto {
  @ApiProperty({ example: 'SCTR-2026-004512' }) numero!: string;
  @ApiProperty({ example: '2026-01-01' }) vigencia_desde!: string;
  @ApiProperty({ example: '2026-12-31' }) vigencia_hasta!: string;
  @ApiPropertyOptional({ example: '2025-12-20' }) emitida_en?: string;
  @ApiPropertyOptional({ example: 'POL-77120' }) emifast_id?: string;
}

class AdminEntradaDto {
  @ApiPropertyOptional({ enum: ['dni', 'ce', 'pasaporte'], default: 'dni' })
  tipo_documento?: string;
  @ApiProperty({ example: '41234567' }) nro_documento!: string;
  @ApiProperty({ example: 'María' }) nombres!: string;
  @ApiProperty({ example: 'Fuentes' }) apellido_paterno!: string;
  @ApiPropertyOptional({ example: 'Ríos' }) apellido_materno?: string;
  @ApiPropertyOptional({ example: 'maria.fuentes@andina.test' }) email?: string;
  @ApiPropertyOptional({ example: '+51987654321' }) celular?: string;
}

export class EmpresaEntradaDto {
  @ApiProperty({ example: 'Empresa Andina S.A.C.' }) razon_social!: string;
  @ApiProperty({ enum: ['mineria', 'construccion', 'industria', 'servicios', 'otro'] })
  rubro!: string;
  @ApiProperty({ type: PolizaEntradaDto }) poliza_sctr!: PolizaEntradaDto;
  @ApiPropertyOptional({ example: 'EMP-88412' }) emifast_id?: string;
  @ApiPropertyOptional({ type: AdminEntradaDto }) admin?: AdminEntradaDto;
  @ApiPropertyOptional({ type: [String], example: ['Planta Lima', 'Unidad Minera Sur'] })
  sedes?: string[];
}

class AdminResultadoDto {
  @ApiProperty({ example: 'CORREO_LIMITE' }) codigo!: string;
  @ApiProperty() mensaje!: string;
}

export class EmpresaEmifastDto {
  @ApiProperty({ format: 'uuid' }) empresa_id!: string;
  @ApiProperty() creada!: boolean;
  @ApiPropertyOptional({
    type: AdminResultadoDto,
    description: 'Solo si la empresa quedó sin admin (sin correo, CORREO_LIMITE…, P-122 #221).',
  })
  admin?: AdminResultadoDto;
}

class TrabajadorEntradaDto {
  @ApiPropertyOptional({ enum: ['dni', 'ce', 'pasaporte'], default: 'dni' })
  tipo_documento?: string;
  @ApiProperty({ example: '45392423' }) nro_documento!: string;
  @ApiProperty({ example: 'Norma' }) nombres!: string;
  @ApiProperty({ example: 'Quispe' }) apellido_paterno!: string;
  @ApiPropertyOptional({ example: 'Huamán' }) apellido_materno?: string;
  @ApiPropertyOptional({ nullable: true }) email?: string | null;
  @ApiPropertyOptional({ nullable: true }) celular?: string | null;
  @ApiPropertyOptional({ example: 'Unidad Minera Sur' }) sede?: string;
  @ApiPropertyOptional({ example: 'Supervisor SST' }) puesto?: string;
  @ApiPropertyOptional({ enum: ['operativo', 'supervision', 'jefatura', 'gerencia'] })
  nivel?: string;
  @ApiPropertyOptional({ example: '2026-12-01' }) fecha_alta?: string;
  @ApiPropertyOptional({ type: [String], example: ['SST', 'ALT'] }) cursos?: string[];
}

export class PlanillaEntradaDto {
  @ApiProperty({ example: 'SCTR-2026-004512', description: 'Obligatorio (decisión #34).' })
  poliza_numero!: string;
  @ApiProperty({ type: [TrabajadorEntradaDto], maxItems: 1000 })
  trabajadores!: TrabajadorEntradaDto[];
}

export class LoteRecibidoDto {
  @ApiProperty({ format: 'uuid' }) lote_id!: string;
  @ApiProperty({ example: 2 }) recibidos!: number;
}

class ErrorFilaDto {
  @ApiProperty({ example: 2 }) fila!: number;
  @ApiProperty({ example: '4282888A' }) nro_documento!: string;
  @ApiProperty({ example: 'DOCUMENTO_INVALIDO' }) codigo!: string;
  @ApiProperty({ example: 'El DNI debe tener 8 dígitos.' }) mensaje!: string;
}

export class LoteEmifastDto {
  @ApiProperty({ format: 'uuid' }) lote_id!: string;
  @ApiProperty({ enum: ['empresa', 'trabajadores', 'bajas'] }) tipo!: string;
  @ApiProperty({
    enum: ['recibido', 'procesando', 'procesado', 'procesado_con_errores', 'rechazado'],
  })
  estado!: string;
  @ApiProperty() recibidos!: number;
  @ApiProperty() creados!: number;
  @ApiProperty({ description: 'En las bajas: trabajadores dados de baja.' }) actualizados!: number;
  @ApiProperty() matriculas!: number;
  @ApiProperty({ type: [ErrorFilaDto] }) errores!: ErrorFilaDto[];
}

class BajaEntradaDto {
  @ApiPropertyOptional({ enum: ['dni', 'ce', 'pasaporte'], default: 'dni' })
  tipo_documento?: string;
  @ApiProperty({ example: '45781236' }) nro_documento!: string;
}

export class BajasEntradaDto {
  @ApiProperty({ type: [BajaEntradaDto], maxItems: 1000 }) trabajadores!: BajaEntradaDto[];
}

export class ActivacionEmifastDto {
  @ApiProperty({ example: 'ANDINA' }) codigo!: string;
  @ApiProperty({ example: 'https://escuela.fesegurosperu.com/a/ANDINA' }) url!: string;
  @ApiProperty({ example: 'escuela.fesegurosperu.com/andina' }) url_corta!: string;
  @ApiProperty() qr_png_base64!: string;
  @ApiProperty() qr_svg!: string;
  @ApiProperty({ example: '2026-12-31' }) vigente_hasta!: string;
}

export class CumplimientoEmifastDto {
  @ApiProperty({ example: '20512345671' }) ruc!: string;
  @ApiProperty({ format: 'uuid' }) empresa_id!: string;
  @ApiProperty() razon_social!: string;
  @ApiProperty({ example: '2026-12-13' }) fecha!: string;
  @ApiProperty({ nullable: true, example: 70, description: 'RN-REP-04, como el tablero.' })
  cumplimiento_pct!: number | null;
  @ApiProperty() asignados!: number;
  @ApiProperty() cumplen!: number;
  @ApiProperty() trabajadores!: number;
  @ApiProperty() trabajadores_al_dia!: number;
  @ApiProperty() certificados_por_vencer!: number;
  @ApiProperty() certificados_vencidos!: number;
}

class ErrorSincronizacionDto {
  @ApiProperty({ example: 'trabajador' }) entidad!: string;
  @ApiProperty() referencia!: string;
  @ApiProperty() mensaje!: string;
  @ApiProperty() resuelto!: boolean;
}

export class SincronizacionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) integracion_id!: string;
  @ApiProperty({ enum: ['programada', 'manual', 'webhook'] }) origen!: string;
  @ApiProperty({ enum: ['pendiente', 'procesando', 'lista', 'fallida'] }) estado!: string;
  @ApiProperty() inicio!: string;
  @ApiProperty({ nullable: true }) fin!: string | null;
  @ApiProperty() empresas!: number;
  @ApiProperty() altas!: number;
  @ApiProperty() bajas!: number;
  @ApiProperty() certificados_enviados!: number;
  @ApiProperty() errores!: number;
}

export class SincronizacionManualDto extends SincronizacionDto {
  @ApiProperty({ description: 'Registros con error que quedaron resueltos.' }) resueltos!: number;
}

export class SincronizacionHistorialDto extends SincronizacionDto {
  @ApiProperty({ type: [ErrorSincronizacionDto] }) detalle_errores!: ErrorSincronizacionDto[];
}
