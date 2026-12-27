import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ESTADOS_USUARIO,
  type EstadoUsuario,
  NIVELES_PUESTO,
  ROLES,
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const TEXTO = { message: 'Debe ser un texto.' };
const UUID_VALIDO = { message: 'Debe ser un identificador válido.' };
const BOOLEANO = { message: 'Debe ser verdadero o falso.' };
const ORIGENES = ['manual', 'importacion', 'emifast', 'sso', 'solicitud'] as const;

export class RolPedidoDto {
  @ApiProperty({ enum: ['trabajador', 'supervisor', 'admin_empresa'], example: 'trabajador' })
  @IsString(TEXTO)
  clave: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Obligatoria para supervisor.',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  sede_id?: string | null;

  @ApiPropertyOptional({
    description: 'Solo supervisor: aprueba solicitudes de acceso (RN-ACT-10).',
  })
  @IsOptional()
  @IsBoolean(BOOLEANO)
  aprueba_activacion?: boolean;
}

export class CrearUsuarioDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Solo superadmin: empresa del usuario.' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;

  @ApiProperty({ enum: TIPOS_DOCUMENTO, example: 'dni' })
  @IsIn(TIPOS_DOCUMENTO, { message: 'Elige DNI, CE o pasaporte.' })
  tipo_documento: TipoDocumento;

  @ApiProperty({ example: '41671945', description: 'RN-USR-01' })
  @IsString(TEXTO)
  @MaxLength(20, { message: 'El documento es demasiado largo.' })
  nro_documento: string;

  @ApiProperty({ example: 'Carlos', description: 'RN-USR-02' })
  @IsString(TEXTO)
  @MaxLength(200, { message: 'El texto es demasiado largo.' })
  nombres: string;

  @ApiProperty({ example: 'Ramos' })
  @IsString(TEXTO)
  @MaxLength(200, { message: 'El texto es demasiado largo.' })
  apellido_paterno: string;

  @ApiPropertyOptional({ example: 'Quispe', nullable: true })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200, { message: 'El texto es demasiado largo.' })
  apellido_materno?: string | null;

  @ApiPropertyOptional({
    example: 'carlos.ramos@andina.pe',
    nullable: true,
    description: 'Opcional para el nivel operativo; obligatorio para los demás (RN-USR-03).',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(320, { message: 'El texto es demasiado largo.' })
  email?: string | null;

  @ApiPropertyOptional({
    example: '987001001',
    nullable: true,
    description: '9 dígitos que empiezan con 9; obligatorio sin correo (RN-USR-04).',
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(20, { message: 'El texto es demasiado largo.' })
  celular?: string | null;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Elige una sede.' })
  sede_id: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('all', { message: 'Elige un área.' })
  area_id?: string | null;

  @ApiProperty({ format: 'uuid', description: 'Su nivel decide si el correo es obligatorio.' })
  @IsUUID('all', { message: 'Elige un puesto.' })
  puesto_id: string;

  @ApiPropertyOptional({
    description: '«El trabajador aceptó recibir WhatsApp» (RN-NOT-05, decisión #12).',
    default: false,
  })
  @IsOptional()
  @IsBoolean(BOOLEANO)
  acepta_whatsapp?: boolean;

  @ApiPropertyOptional({ type: [RolPedidoDto], description: 'Por defecto, trabajador.' })
  @IsOptional()
  @IsArray({ message: 'Debe ser una lista.' })
  @ValidateNested({ each: true })
  @Type(() => RolPedidoDto)
  roles?: RolPedidoDto[];
}

export class EditarUsuarioDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200, { message: 'El texto es demasiado largo.' })
  nombres?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200, { message: 'El texto es demasiado largo.' })
  apellido_paterno?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(200, { message: 'El texto es demasiado largo.' })
  apellido_materno?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(320, { message: 'El texto es demasiado largo.' })
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(20, { message: 'El texto es demasiado largo.' })
  celular?: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Elige una sede.' })
  sede_id?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID('all', { message: 'Elige un área.' })
  area_id?: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Elige un puesto.' })
  puesto_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean(BOOLEANO)
  acepta_whatsapp?: boolean;

  @ApiPropertyOptional({
    type: [RolPedidoDto],
    description: 'Reemplaza los roles (RN-USR-08, RN-USR-09, decisión #100).',
  })
  @IsOptional()
  @IsArray({ message: 'Debe ser una lista.' })
  @ValidateNested({ each: true })
  @Type(() => RolPedidoDto)
  roles?: RolPedidoDto[];
}

export class ReenviarInvitacionDto {
  @ApiPropertyOptional({
    enum: ['correo', 'copiar'],
    description:
      '«correo» la envía al correo del usuario; «copiar» devuelve el enlace para entregarlo. Por defecto, correo si lo tiene.',
  })
  @IsOptional()
  @IsIn(['correo', 'copiar'], { message: 'Elige correo o copiar.' })
  canal?: 'correo' | 'copiar';
}

export class FiltroUsuariosDto {
  @ApiPropertyOptional({ description: 'Busca por nombre, apellido, documento o correo.' })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(80, { message: 'El texto es demasiado largo.' })
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  sede_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  area_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  puesto_id?: string;

  @ApiPropertyOptional({ enum: ESTADOS_USUARIO })
  @IsOptional()
  @IsIn(ESTADOS_USUARIO, { message: 'Elige un estado válido.' })
  estado?: EstadoUsuario;

  @ApiPropertyOptional({ enum: ROLES })
  @IsOptional()
  @IsIn(ROLES, { message: 'Elige un rol válido.' })
  rol?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  @Max(100, { message: 'Hasta 100 por página.' })
  por_pagina?: number;
}

export class ImportarUsuariosDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Solo superadmin: empresa de destino.' })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;
}

// ── Respuestas ──────────────────────────────────────────────────────────────

class Referencia {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
}

class PuestoReferencia extends Referencia {
  @ApiProperty({ enum: NIVELES_PUESTO }) nivel: string;
}

export class RolRespuesta {
  @ApiProperty({ enum: ROLES }) clave: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) sede_id: string | null;
  @ApiProperty() aprueba_activacion: boolean;
}

export class UsuarioRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) empresa_id: string | null;
  @ApiProperty({ enum: TIPOS_DOCUMENTO }) tipo_documento: string;
  @ApiProperty() nro_documento: string;
  @ApiProperty() nombres: string;
  @ApiProperty() apellido_paterno: string;
  @ApiProperty({ nullable: true, type: String }) apellido_materno: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String, example: '+51987001001' }) celular: string | null;
  @ApiProperty({ enum: ESTADOS_USUARIO }) estado: string;
  @ApiProperty({ enum: ORIGENES, description: 'Los que llegan de Emifast muestran su origen.' })
  origen: string;
  @ApiProperty() acepta_whatsapp: boolean;
  @ApiProperty({ nullable: true, type: Referencia }) sede: Referencia | null;
  @ApiProperty({ nullable: true, type: Referencia }) area: Referencia | null;
  @ApiProperty({ nullable: true, type: PuestoReferencia }) puesto: PuestoReferencia | null;
  @ApiProperty({ type: [RolRespuesta] }) roles: RolRespuesta[];
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) ultimo_acceso: string | null;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
  @ApiProperty({
    description:
      '«Reenviar invitación» y «Copiar enlace» aplican: invitado, o admin_empresa activo sin contraseña (RN-USR-05, P-168 #368).',
  })
  puede_reenviar_invitacion: boolean;
}

/** Usuario con su avance (P-178 #433, punto 5; T-81 #436). */
export class UsuarioConAvanceRespuesta extends UsuarioRespuesta {
  @ApiProperty({
    nullable: true,
    type: Number,
    example: 72,
    description:
      'Promedio, en entero, del avance de sus cursos (los mismos de Calificaciones, sin las matrículas cerradas). Sin cursos: null («—»).',
  })
  avance_pct: number | null;
}

export class EstadoDeCursoRespuesta {
  @ApiProperty({
    enum: ['aprobado', 'por_vencer', 'vencido', 'desaprobado', 'en_curso', 'no_iniciado'],
    description: 'RN-CER-07, decisión #29.',
  })
  codigo: string;
  @ApiProperty({ example: 'En curso' }) etiqueta: string;
}

class CursoReferencia {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() titulo: string;
}

class RecertificacionRespuesta {
  @ApiProperty({ type: EstadoDeCursoRespuesta }) estado: EstadoDeCursoRespuesta;
  @ApiProperty() avance_pct: number;
}

/** Un curso de la persona: la misma fila de Calificaciones (RN-CER-07, P-96 #194). */
export class MatriculaDeUsuarioRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: CursoReferencia }) curso: CursoReferencia;
  @ApiProperty({ type: EstadoDeCursoRespuesta }) estado: EstadoDeCursoRespuesta;
  @ApiProperty({ description: 'Obligatorio para la persona (#154).' }) obligatorio: boolean;
  @ApiProperty({ description: 'Entero de 0 a 100 (RN-PRO-03).', example: 43 }) avance_pct: number;
  @ApiProperty({ nullable: true, type: Number, example: 16 }) nota_final: number | null;
  @ApiProperty({ nullable: true, type: String, format: 'date' }) fecha_limite: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date',
    description: 'Vencimiento del certificado más reciente del curso.',
  })
  vence_en: string | null;
  @ApiProperty({ description: 'El certificado más reciente está revocado (P-97, #195).' })
  certificado_revocado: boolean;
  @ApiProperty({
    nullable: true,
    type: RecertificacionRespuesta,
    description: 'Recertificación abierta: «Recertificación: {estado} · {avance} %» (P-96).',
  })
  recertificacion: RecertificacionRespuesta | null;
}

/** GET /usuarios/{id}: «Ver perfil», solo lectura (P-178 #433, punto 5; T-81 #436). */
export class PerfilUsuarioRespuesta extends UsuarioConAvanceRespuesta {
  @ApiProperty({ type: [MatriculaDeUsuarioRespuesta] })
  matriculas: MatriculaDeUsuarioRespuesta[];
  @ApiPropertyOptional({
    description:
      'Solo para una empresa cliente de una IAFAS, que no ve los cursos de cada persona (RN-SEG-15).',
  })
  cursos_asignados?: number;
  @ApiPropertyOptional({ description: 'De los asignados, terminados y vigentes.' })
  cursos_terminados?: number;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Foto de perfil con URL firmada de 15 minutos; null sin foto (P-185 #464).',
  })
  foto_url: string | null;
}

export class ListaUsuariosRespuesta {
  @ApiProperty({ type: [UsuarioConAvanceRespuesta] }) datos: UsuarioConAvanceRespuesta[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() por_pagina: number;
}

export class InvitacionRespuesta {
  @ApiProperty({ format: 'date-time' }) expira_en: string;
  @ApiProperty() enviada_por_correo: boolean;
  @ApiPropertyOptional({
    description:
      'Enlace para copiar y entregar; solo cuando no se envía por correo (decisión #12).',
  })
  enlace?: string;
}

export class AltaUsuarioRespuesta {
  @ApiProperty({ type: UsuarioRespuesta }) usuario: UsuarioRespuesta;
  @ApiProperty({ type: InvitacionRespuesta }) invitacion: InvitacionRespuesta;
}

export class CatalogoRolRespuesta {
  @ApiProperty() clave: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ type: [String] }) permisos: string[];
}

export class CatalogoPermisoRespuesta {
  @ApiProperty() clave: string;
  @ApiProperty() modulo: string;
  @ApiProperty() descripcion: string;
}
