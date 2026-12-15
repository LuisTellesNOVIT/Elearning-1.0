import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CANALES_ACTIVACION,
  ESTADOS_TRABAJADOR_ACTIVACION,
  type EstadoTrabajadorActivacion,
  LIMITES_PANEL,
  MENSAJES_PANEL,
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '@novit/reglas';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

const UUID_VALIDO = { message: 'Debe ser un identificador válido.' };
const ESTADOS_SOLICITUD = ['pendiente', 'aprobada', 'rechazada', 'vencida'] as const;
const CANALES_FILTRO = [...CANALES_ACTIVACION, 'charla'] as const;

// ── Entradas ─────────────────────────────────────────────────────────────────

/** AA y SA eligen la empresa (como el reporte de avance, P-99 #197); AE y SU, la suya. */
export class EmpresaActivacionDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Obligatorio para AA y SA: empresa del panel. AE y SU ven la suya.',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;
}

export class FiltroTrabajadoresActivacionDto extends EmpresaActivacionDto {
  @ApiPropertyOptional({ description: 'Busca por nombre, apellido o documento.' })
  @IsOptional()
  @IsString({ message: 'Escribe un texto.' })
  @MaxLength(80, { message: 'El texto es demasiado largo.' })
  q?: string;

  @ApiPropertyOptional({
    enum: ESTADOS_TRABAJADOR_ACTIVACION,
    description: 'sin_activar incluye a los bloqueados (RN-ACT-04).',
  })
  @IsOptional()
  @IsIn(ESTADOS_TRABAJADOR_ACTIVACION, { message: 'Elige un estado válido.' })
  estado?: EstadoTrabajadorActivacion;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'El supervisor solo ve su sede (RN-SEG-08).',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  sede?: string;

  @ApiPropertyOptional({ enum: CANALES_FILTRO, description: 'Canal de origen de la activación.' })
  @IsOptional()
  @IsIn(CANALES_FILTRO, { message: 'Elige un canal válido.' })
  canal?: (typeof CANALES_FILTRO)[number];

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  @Max(100, { message: 'Hasta 100 por página.' })
  por_pagina?: number;
}

export class FiltroSolicitudesDto extends EmpresaActivacionDto {
  @ApiPropertyOptional({ enum: ESTADOS_SOLICITUD })
  @IsOptional()
  @IsIn(ESTADOS_SOLICITUD, { message: 'Elige un estado válido.' })
  estado?: (typeof ESTADOS_SOLICITUD)[number];
}

export class RechazarSolicitudDto {
  @ApiPropertyOptional({
    maxLength: LIMITES_PANEL.motivoMaximo,
    description: 'Opcional (RN-ACT-10).',
  })
  @IsOptional()
  @IsString({ message: 'Escribe el motivo.' })
  @MaxLength(LIMITES_PANEL.motivoMaximo, { message: MENSAJES_PANEL.motivoLargo })
  motivo?: string;
}

export class KitDto extends EmpresaActivacionDto {
  @ApiPropertyOptional({
    enum: ['json', 'afiche', 'qr'],
    default: 'json',
    description:
      'json: mensaje, enlace y QR en SVG. afiche: PDF A4 con el QR (página 1) y la guía para el responsable (página 2). qr: PNG del QR de la constancia SCTR.',
  })
  @IsOptional()
  @IsIn(['json', 'afiche', 'qr'], { message: 'Elige json, afiche o qr.' })
  formato?: 'json' | 'afiche' | 'qr';
}

export class ReporteCumplimientoDto extends EmpresaActivacionDto {
  @ApiPropertyOptional({ enum: ['pdf', 'xlsx'], default: 'pdf' })
  @IsOptional()
  @IsIn(['pdf', 'xlsx'], { message: 'Elige pdf o xlsx.' })
  formato?: 'pdf' | 'xlsx';
}

// ── Respuestas ───────────────────────────────────────────────────────────────

export class SelloRespuesta {
  @ApiProperty({ enum: ['en_progreso', 'otorgado', 'perdido'] }) estado: string;
  @ApiProperty({ nullable: true, format: 'date-time', type: String }) otorgado_en: string | null;
  @ApiProperty({ description: 'Días seguidos por debajo del 80 % (RN-ACT-14).' })
  dias_bajo_umbral: number;
  @ApiProperty({ description: 'Trabajadores que faltan para el 80 %.' }) faltan: number;
  @ApiProperty() texto: string;
}

export class CanalRespuesta {
  @ApiProperty({ enum: [...CANALES_ACTIVACION, 'charla', 'cuenta_previa'] }) canal: string;
  @ApiProperty() etiqueta: string;
  @ApiProperty() cantidad: number;
}

export class EmbudoRespuesta {
  @ApiProperty({ description: 'Trabajadores de la planilla vigente (pre-matriculados).' })
  planilla: number;
  @ApiProperty({ description: 'Activados o registrados en charla (RN-ACT-13).' })
  activados: number;
  @ApiProperty({ description: 'Aprobaron el curso base de la aseguradora (decisión #16).' })
  curso_base_aprobado: number;
  @ApiProperty({ description: 'Con certificado vigente o por vencer del curso base.' })
  certificados: number;
}

export class ResumenActivacionRespuesta {
  @ApiProperty() empresa_id: string;
  @ApiProperty() empresa: string;
  @ApiProperty({ nullable: true, type: String }) poliza: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Enlace de la empresa (RN-ACT-02).' })
  enlace: string | null;
  @ApiProperty({ description: 'Activados de la planilla vigente o en charla (RN-ACT-13).' })
  activados: number;
  @ApiProperty() total: number;
  @ApiProperty({ description: 'Entero (RN-ACT-13).' }) porcentaje: number;
  @ApiProperty() pendientes: number;
  @ApiProperty({
    description:
      'Sello de la empresa (RN-ACT-14). Es de toda la empresa, aunque el supervisor vea su sede.',
    type: SelloRespuesta,
  })
  sello: SelloRespuesta;
  @ApiProperty({ type: EmbudoRespuesta }) embudo: EmbudoRespuesta;
  @ApiProperty({ nullable: true, type: String }) curso_base: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Curso de la charla en el piloto (#16).',
  })
  curso_base_id: string | null;
  @ApiProperty({ type: [CanalRespuesta] }) canales: CanalRespuesta[];
  @ApiProperty() solicitudes_pendientes: number;
  @ApiProperty({ description: 'Mensaje para reenviar a los pendientes (RN-ACT-15).' })
  recordatorio: string;
  @ApiProperty({ description: 'El supervisor ve solo sus sedes (RN-SEG-08).' })
  solo_sedes: boolean;
}

export class TrabajadorActivacionRespuesta {
  @ApiProperty() usuario_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ enum: TIPOS_DOCUMENTO }) tipo_documento: TipoDocumento;
  @ApiProperty() nro_documento: string;
  @ApiProperty({ nullable: true, type: String }) cargo: string | null;
  @ApiProperty({ nullable: true, type: String }) sede: string | null;
  @ApiProperty({ enum: ESTADOS_TRABAJADOR_ACTIVACION }) estado: EstadoTrabajadorActivacion;
  @ApiProperty() estado_etiqueta: string;
  @ApiProperty({ nullable: true, type: String, description: 'Canal por el que se activó.' })
  canal: string | null;
  @ApiProperty({ description: 'Tiene correo: «Reenviar enlace» lo envía; si no, se copia.' })
  tiene_correo: boolean;
}

export class ListaTrabajadoresActivacionRespuesta {
  @ApiProperty({ type: [TrabajadorActivacionRespuesta] }) datos: TrabajadorActivacionRespuesta[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() por_pagina: number;
  @ApiProperty({
    description: 'Trabajadores por estado en el alcance, sin el filtro de estado.',
    type: 'object',
    additionalProperties: { type: 'number' },
  })
  conteos: Record<EstadoTrabajadorActivacion, number>;
}

export class ReenvioEnlaceRespuesta {
  @ApiProperty({ description: 'Enlace para copiar y compartir (RN-ACT-15).' }) enlace: string;
  @ApiProperty({ nullable: true, type: String, description: 'Correo enmascarado si se envió.' })
  enviado_a: string | null;
}

export class SolicitudActivacionRespuesta {
  @ApiProperty() id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ enum: TIPOS_DOCUMENTO }) tipo_documento: TipoDocumento;
  @ApiProperty() nro_documento: string;
  @ApiProperty() cargo: string;
  @ApiProperty() sede_id: string;
  @ApiProperty() sede: string;
  @ApiProperty() correo: string;
  @ApiProperty({ enum: ESTADOS_SOLICITUD }) estado: string;
  @ApiProperty({ enum: ['no_aplica', 'pendiente', 'enviada_emifast', 'incluido', 'descartado'] })
  inclusion_sctr: string;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
  @ApiProperty({ format: 'date-time', description: 'RN-ACT-09: vence a los 7 días.' })
  vence_en: string;
  @ApiProperty({ nullable: true, format: 'date-time', type: String }) resuelto_en: string | null;
  @ApiProperty({ nullable: true, type: String }) motivo_rechazo: string | null;
  @ApiProperty({ nullable: true, type: String }) usuario_id: string | null;
  @ApiProperty({ description: 'Aprobada y aún sin crear su PIN: admite «Reenviar enlace».' })
  puede_reenviar: boolean;
}

export class ListaSolicitudesRespuesta {
  @ApiProperty({ type: [SolicitudActivacionRespuesta] }) datos: SolicitudActivacionRespuesta[];
  @ApiProperty() pendientes: number;
  @ApiProperty({ description: 'El usuario puede aprobar o rechazar (RN-ACT-10, decisión #58).' })
  puede_resolver: boolean;
}

export class SolicitudResueltaRespuesta {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ESTADOS_SOLICITUD }) estado: string;
  @ApiProperty({ nullable: true, type: String }) usuario_id: string | null;
  @ApiProperty({ enum: ['no_aplica', 'pendiente', 'enviada_emifast', 'incluido', 'descartado'] })
  inclusion_sctr: string;
}

export class KitRespuesta {
  @ApiProperty() empresa: string;
  @ApiProperty({ nullable: true, type: String }) poliza: string | null;
  @ApiProperty({ description: 'Enlace de la empresa con o=enlace_empresa (P-123 #222).' })
  enlace: string;
  @ApiProperty({ description: 'Mensaje para el grupo de la obra (RN-ACT-16).' }) mensaje: string;
  @ApiProperty({ description: 'QR del enlace (o=qr_constancia), en SVG.' }) qr_svg: string;
  @ApiProperty({ description: 'Trabajadores de la planilla vigente.' }) trabajadores: number;
}
