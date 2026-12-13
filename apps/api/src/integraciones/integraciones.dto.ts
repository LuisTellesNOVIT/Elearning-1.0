import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class CambioFlujoDto {
  @ApiProperty({ example: 'emifast.leads_cotizacion', maxLength: 60 })
  @IsString({ message: 'Indica el flujo.' })
  @MaxLength(60, { message: 'Indica el flujo.' })
  clave!: string;

  @ApiProperty()
  @IsBoolean({ message: 'Indica si el flujo está activo.' })
  activo!: boolean;
}

/** PATCH /integraciones/{tipo}: activa, desactiva o edita configuración y flujos (RN-INT-01). */
export class ActualizarIntegracionDto {
  @ApiPropertyOptional({
    description:
      'true activa con la prueba de conexión correcta (08: desactivada → conectada); false desactiva y cancela los mensajes en cola (RN-INT-04).',
  })
  @IsOptional()
  @IsBoolean({ message: 'Indica si la integración está activa.' })
  activa?: boolean;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      'Parámetros no secretos que cambian. Correo: remitente_administrador, remitente_trabajador, selector_dkim. WhatsApp: numero, numero_id, waba_id. Emifast: url_base, client_id. Token: vigencia_min (3 a 10) y digitos (6 a 8).',
  })
  @IsOptional()
  @IsObject({ message: 'La configuración no es válida.' })
  config?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [CambioFlujoDto] })
  @IsOptional()
  @IsArray({ message: 'Los flujos no son válidos.' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CambioFlujoDto)
  flujos?: CambioFlujoDto[];
}

export class AseguradoraQuery {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Emifast: aseguradora de la fila (por defecto, la única que hay).',
  })
  @IsOptional()
  @IsUUID('all', { message: 'La aseguradora no es válida.' })
  aseguradora_id?: string;
}

/** POST /integraciones/{tipo}/rotar (RN-INT-02, decisión #105). */
export class RotarSecretoDto {
  @ApiProperty({ example: 'api_key', maxLength: 40 })
  @IsString({ message: 'Indica la clave que rotas.' })
  @MaxLength(40, { message: 'Indica la clave que rotas.' })
  campo!: string;

  @ApiPropertyOptional({
    description:
      'Correo y WhatsApp: la clave nueva que emitió el proveedor. Se prueba antes de reemplazar la anterior. Emifast y el token de verificación del webhook no la llevan: se generan.',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString({ message: 'Pega la clave nueva.' })
  @Length(1, 2000, { message: 'Pega la clave nueva.' })
  valor?: string;
}

/** POST /integraciones/{tipo}/revelar (RN-SEG-11). */
export class RevelarSecretoDto {
  @ApiProperty({ example: 'token_acceso', maxLength: 40 })
  @IsString({ message: 'Indica la clave que quieres ver.' })
  @MaxLength(40, { message: 'Indica la clave que quieres ver.' })
  campo!: string;

  @ApiPropertyOptional({
    description:
      'Código de la app autenticadora. Obligatorio si el último 2FA de la cuenta es de hace 10 minutos o más.',
    example: '482913',
  })
  @IsOptional()
  @IsString({ message: 'Escribe el código de verificación.' })
  @Length(6, 9, { message: 'Escribe el código de verificación.' })
  codigo?: string;
}

export class CampoIntegracionDto {
  @ApiProperty() clave!: string;
  @ApiProperty() etiqueta!: string;
  @ApiProperty({ nullable: true, type: String, description: 'Los secretos llegan como «••••».' })
  valor!: string | null;
  @ApiProperty() editable!: boolean;
  @ApiProperty({ enum: ['texto', 'numero', 'correo', 'url'] }) tipo!: string;
  @ApiProperty() secreto!: boolean;
  @ApiPropertyOptional({ enum: ['proveedor', 'generado'] }) origen?: string;
  @ApiPropertyOptional() ayuda?: string;
}

export class FlujoIntegracionDto {
  @ApiProperty() clave!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty() detalle!: string;
  @ApiProperty() activo!: boolean;
  @ApiProperty() editable!: boolean;
}

export class VerificacionIntegracionDto {
  @ApiProperty() etiqueta!: string;
  @ApiProperty({ nullable: true, type: Boolean }) ok!: boolean | null;
}

export class IndicadorIntegracionDto {
  @ApiProperty() titulo!: string;
  @ApiProperty() valor!: string;
}

export class ActividadIntegracionDto {
  @ApiProperty() fecha!: string;
  @ApiProperty({ enum: ['ok', 'alerta'] }) tono!: 'ok' | 'alerta';
  @ApiProperty() mensaje!: string;
}

export class IntegracionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['correo', 'whatsapp', 'emifast', 'token_2fa'] }) tipo!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() proveedor!: string;
  @ApiProperty() descripcion!: string;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) aseguradora_id!: string | null;
  @ApiProperty() activa!: boolean;
  @ApiProperty({ enum: ['conectada', 'requiere_revision', 'desactivada'] }) estado!: string;
  @ApiProperty({ description: 'Tiene interruptor (el token de seguridad no se desactiva).' })
  interruptor!: boolean;
  @ApiProperty({ nullable: true, type: String }) ultima_prueba_en!: string | null;
  @ApiProperty({ nullable: true, type: Boolean }) ultima_prueba_ok!: boolean | null;
  @ApiProperty({ type: [CampoIntegracionDto] }) campos!: CampoIntegracionDto[];
  @ApiProperty({ type: [VerificacionIntegracionDto] })
  verificaciones!: VerificacionIntegracionDto[];
  @ApiProperty() titulo_flujos!: string;
  @ApiProperty({ type: [FlujoIntegracionDto] }) flujos!: FlujoIntegracionDto[];
  @ApiProperty({ type: [IndicadorIntegracionDto] }) indicadores!: IndicadorIntegracionDto[];
  @ApiProperty({ type: [ActividadIntegracionDto] }) actividad!: ActividadIntegracionDto[];
  @ApiProperty({ description: '«Probar conexión» disponible.' }) puede_probar!: boolean;
  @ApiProperty({ description: '«Sincronizar ahora» disponible (Emifast, con HU-E01).' })
  puede_sincronizar!: boolean;
  @ApiProperty({ nullable: true, type: String }) aviso!: string | null;
}

export class ResultadoPruebaDto {
  @ApiProperty() ok!: boolean;
  @ApiProperty() mensaje!: string;
  @ApiProperty() probada_en!: string;
  @ApiProperty({ enum: ['conectada', 'requiere_revision', 'desactivada'] }) estado!: string;
}

export class ResultadoRotarDto {
  @ApiProperty() mensaje!: string;
  @ApiPropertyOptional({ nullable: true, type: String })
  anterior_vence_en?: string | null;
}

export class SecretoReveladoDto {
  @ApiProperty() campo!: string;
  @ApiProperty() valor!: string;
}
