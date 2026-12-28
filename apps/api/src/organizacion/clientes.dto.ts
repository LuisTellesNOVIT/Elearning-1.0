import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CLIENTES_POR_PAGINA_MAXIMO,
  ESTADOS_EMPRESA,
  ESTADOS_USUARIO,
  ORIGENES_EMPRESA,
  RUBROS_EMPRESA,
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  Allow,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

// Consola de clientes (HU-S01 #90; 07 §2, P-136 #257, P-156 #320, P-160 #330).

const TEXTO = { message: 'Debe ser un texto.' };
const LARGO = { message: 'El texto es demasiado largo.' };

/** GET /empresas: filtros, búsqueda y paginación (P-136). */
const TIPOS_EMPRESA = ['cliente', 'plan_salud'] as const;

export class ConsultaClientesDto {
  @ApiPropertyOptional({
    enum: TIPOS_EMPRESA,
    description: 'T-173 (#626): en una marca de salud, sus planes o sus empresas cliente.',
  })
  @IsOptional()
  @IsIn(TIPOS_EMPRESA, { message: 'Elige planes o empresas cliente.' })
  tipo?: (typeof TIPOS_EMPRESA)[number];

  @ApiPropertyOptional({ enum: ESTADOS_EMPRESA })
  @IsOptional()
  @IsIn(ESTADOS_EMPRESA, { message: 'Elige un estado válido.' })
  estado?: (typeof ESTADOS_EMPRESA)[number];

  @ApiPropertyOptional({ enum: RUBROS_EMPRESA })
  @IsOptional()
  @IsIn(RUBROS_EMPRESA, { message: 'Elige un rubro válido.' })
  rubro?: (typeof RUBROS_EMPRESA)[number];

  @ApiPropertyOptional({ enum: ORIGENES_EMPRESA })
  @IsOptional()
  @IsIn(ORIGENES_EMPRESA, { message: 'Elige un origen válido.' })
  origen?: (typeof ORIGENES_EMPRESA)[number];

  @ApiPropertyOptional({
    description: 'Busca en la razón social o el RUC, sin mayúsculas ni tildes.',
    example: 'andina',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(150, LARGO)
  q?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La página es un número.' })
  @Min(1, { message: 'La página es un número.' })
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: CLIENTES_POR_PAGINA_MAXIMO, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Indica cuántas empresas por página.' })
  @Min(1, { message: 'Indica cuántas empresas por página.' })
  @Max(CLIENTES_POR_PAGINA_MAXIMO, { message: 'Como máximo 100 empresas por página.' })
  por_pagina?: number;
}

/** Datos del admin inicial (RN-ORG-08): los de POST /empresas y POST /empresas/{id}/admin. */
export class AdminInicialDto {
  @ApiProperty({ enum: TIPOS_DOCUMENTO, example: 'dni' })
  @IsIn(TIPOS_DOCUMENTO, { message: 'Elige DNI, CE o pasaporte.' })
  tipo_documento: TipoDocumento;

  @ApiProperty({ example: '41239876', description: 'RN-USR-01' })
  @IsString(TEXTO)
  @MaxLength(20, { message: 'El documento es demasiado largo.' })
  nro_documento: string;

  @ApiProperty({ example: 'Carmen', description: 'RN-USR-02' })
  @IsString(TEXTO)
  @MaxLength(200, LARGO)
  nombres: string;

  @ApiProperty({ example: 'Quispe' })
  @IsString(TEXTO)
  @MaxLength(200, LARGO)
  apellido_paterno: string;

  @ApiPropertyOptional({ example: 'Huamán', nullable: true })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200, LARGO)
  apellido_materno?: string | null;

  @ApiProperty({
    example: 'carmen.quispe@example.com',
    description:
      'Obligatorio: la invitación sale por correo (RN-USR-03, RN-USR-05). Como máximo en 2 cuentas (RN-ACT-05).',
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
}

/** POST /empresas: alta manual con el admin inicial invitado (RN-ORG-01, RN-ORG-08). */
export class CrearClienteDto {
  @ApiProperty({ example: '20512345671', description: 'RN-ORG-01' })
  @Allow()
  ruc?: unknown;

  @ApiProperty({ example: 'Constructora Los Andes S.A.C.', maxLength: 150 })
  @Allow()
  razon_social?: unknown;

  @ApiProperty({ enum: RUBROS_EMPRESA, example: 'construccion' })
  @Allow()
  rubro?: unknown;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo el superadmin y solo si hay más de una aseguradora activa; el admin de aseguradora crea en la suya (RN-ORG-08).',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Elige la aseguradora.' })
  aseguradora_id?: string;

  @ApiProperty({ type: AdminInicialDto, description: 'Admin inicial: queda invitado (RN-ORG-08).' })
  @Allow()
  admin?: unknown;
}

/** POST /empresas/{id}/suspender (RN-ORG-03, P-136). */
export class SuspenderClienteDto {
  @ApiProperty({ enum: ['suspender', 'reactivar'] })
  @IsIn(['suspender', 'reactivar'], { message: 'Indica suspender o reactivar.' })
  accion: 'suspender' | 'reactivar';

  @ApiPropertyOptional({
    example: 'Solicitud del cliente',
    description: 'Obligatorio al suspender: de 5 a 300 caracteres. Queda en la auditoría.',
  })
  @Allow()
  motivo?: unknown;
}

export class CumplimientoClienteRespuesta {
  @ApiProperty() asignados: number;
  @ApiProperty() cumplen: number;
  @ApiProperty({ nullable: true, type: Number, description: 'Entero; null sin asignados.' })
  porcentaje: number | null;
}

export class IndicadoresClienteRespuesta {
  @ApiProperty({ description: 'Usuarios no dados de baja (P-127 #228).' })
  usuarios_activos: number;
  @ApiProperty({ description: 'De ellos, los que ingresaron en los últimos 30 días.' })
  usuarios_ingreso_30d: number;
  @ApiProperty({ nullable: true, type: Number })
  porcentaje_ingreso_30d: number | null;
  @ApiProperty({ type: CumplimientoClienteRespuesta, description: 'RN-REP-04, como el Tablero.' })
  cumplimiento: CumplimientoClienteRespuesta;
}

export class IndicadoresConsolaRespuesta extends IndicadoresClienteRespuesta {
  @ApiProperty({ description: 'Empresas del alcance con estado activa.' })
  clientes_activos: number;
}

export class ClienteFilaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: TIPOS_EMPRESA }) tipo: string;
  @ApiProperty() razon_social: string;
  @ApiProperty({ type: String, nullable: true, description: 'Nulo en un plan de salud (T-172).' })
  ruc: string | null;
  @ApiProperty({ enum: RUBROS_EMPRESA, nullable: true }) rubro: string | null;
  @ApiProperty({ enum: ORIGENES_EMPRESA }) origen: string;
  @ApiProperty({ enum: ESTADOS_EMPRESA }) estado: string;
  @ApiProperty() usuarios_activos: number;
  @ApiProperty({ nullable: true, type: Number }) porcentaje_ingreso_30d: number | null;
  @ApiProperty({ nullable: true, type: Number }) porcentaje_cumplimiento: number | null;
  @ApiProperty({ description: 'Fecha de alta (empresa.creado_en).' }) creado_en: string;
}

export class AseguradoraConsolaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() razon_social: string;
}

export class ListaClientesRespuesta {
  @ApiProperty({ type: IndicadoresConsolaRespuesta }) indicadores: IndicadoresConsolaRespuesta;
  @ApiProperty({ type: [ClienteFilaRespuesta] }) datos: ClienteFilaRespuesta[];
  @ApiProperty() total: number;
  @ApiProperty() pagina: number;
  @ApiProperty() por_pagina: number;
  @ApiProperty({
    type: [AseguradoraConsolaRespuesta],
    description:
      'Aseguradoras activas para el alta del superadmin (sin selector mientras haya una sola); vacío para el admin de aseguradora.',
  })
  aseguradoras: AseguradoraConsolaRespuesta[];
}

export class AdminEmpresaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombres: string;
  @ApiProperty() apellido_paterno: string;
  @ApiProperty({ nullable: true, type: String }) apellido_materno: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) celular: string | null;
  @ApiProperty({ enum: ESTADOS_USUARIO }) estado: string;
  @ApiProperty({
    description:
      '«Reenviar invitación» y «Copiar enlace» con POST /usuarios/{id}/reenviar-invitacion: invitado, o activo sin contraseña (RN-USR-05, P-168 #368).',
  })
  puede_reenviar_invitacion: boolean;
}

export class PolizaVigenteRespuesta {
  @ApiProperty() numero: string;
  @ApiProperty({ example: '2026-01-01' }) vigencia_desde: string;
  @ApiProperty({ example: '2026-12-31' }) vigencia_hasta: string;
  @ApiProperty() trabajadores_planilla: number;
}

/** Lo que el detalle de «Clientes» agrega a GET /empresas/{id} (P-136, P-156). */
export class DetalleClienteRespuesta {
  @ApiProperty({ enum: ORIGENES_EMPRESA }) origen: string;
  @ApiProperty() creado_en: string;
  @ApiProperty({ type: IndicadoresClienteRespuesta }) indicadores: IndicadoresClienteRespuesta;
  @ApiProperty({
    type: [AdminEmpresaRespuesta],
    description: 'admin_empresa no dados de baja, con su contacto.',
  })
  admins: AdminEmpresaRespuesta[];
  @ApiProperty({ type: PolizaVigenteRespuesta, nullable: true })
  poliza_vigente: PolizaVigenteRespuesta | null;
  @ApiProperty({
    description:
      '«Nombrar admin»: solo admin de aseguradora y superadmin, y solo si la empresa no tiene un admin_empresa activo o invitado (P-156 #320).',
  })
  puede_nombrar_admin: boolean;
}

export class InvitacionAdminRespuesta {
  @ApiProperty() expira_en: string;
  @ApiProperty() enviada_por_correo: boolean;
}

export class AdminNombradoRespuesta {
  @ApiProperty({ format: 'uuid' }) usuario_id: string;
  @ApiProperty({ enum: ESTADOS_USUARIO }) estado: string;
  @ApiProperty() email: string;
  @ApiProperty({
    description:
      'P-160 (#330): true si la persona ya tenía cuenta en la empresa (se le sumó el rol a su misma cuenta).',
  })
  cuenta_existente: boolean;
  @ApiProperty({
    type: InvitacionAdminRespuesta,
    nullable: true,
    description:
      'Enlace de invitación de 7 días (RN-USR-05). null si ya tenía contraseña: recibe solo un aviso por correo (P-160).',
  })
  invitacion: InvitacionAdminRespuesta | null;
}

export class ClienteCreadoRespuesta {
  @ApiProperty({ type: ClienteFilaRespuesta }) empresa: ClienteFilaRespuesta;
  @ApiProperty({ type: AdminNombradoRespuesta }) admin: AdminNombradoRespuesta;
}

export class SuspensionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ESTADOS_EMPRESA }) estado: string;
}
