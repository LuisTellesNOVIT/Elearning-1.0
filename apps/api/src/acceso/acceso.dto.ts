import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CLAVE_MARCA_REGEX, MENSAJES_ACCESO, TIPOS_ASEGURADORA } from '@novit/reglas';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const OBLIGATORIO = 'Este campo es obligatorio.';

// ── Entradas ─────────────────────────────────────────────────────────────────

export class LoginDto {
  @ApiProperty({
    description: 'Correo, DNI de 8 dígitos o número de CE o pasaporte (RN-SEG-01, decisión #39).',
    example: '45392423',
  })
  @IsString({ message: OBLIGATORIO })
  @MinLength(1, { message: OBLIGATORIO })
  @MaxLength(120, { message: MENSAJES_ACCESO.identificadorInvalido })
  identificador: string;

  @ApiProperty({ description: 'Contraseña, o PIN del trabajador autoactivado (RN-ACT-07).' })
  @IsString({ message: OBLIGATORIO })
  @MinLength(1, { message: OBLIGATORIO })
  @MaxLength(128, { message: MENSAJES_ACCESO.credencialesInvalidas })
  clave: string;

  @ApiPropertyOptional({
    description:
      'Empresa elegida en el selector cuando la clave coincide en más de una (decisiones #4 y #116). ' +
      'null elige la cuenta sin empresa (superadmin o admin_aseguradora).',
    nullable: true,
    format: 'uuid',
  })
  @IsOptional()
  @ValidateIf((o: LoginDto) => o.empresa_id !== null)
  @IsUUID('all', { message: 'La empresa no es válida.' })
  empresa_id?: string | null;

  @ApiPropertyOptional({
    example: 'feseguros',
    description:
      'Clave de la marca de la ruta `/{marca}/ingresar` (T-172): solo busca cuentas de esa aseguradora. El superadmin vale en cualquiera.',
  })
  @IsOptional()
  @Matches(CLAVE_MARCA_REGEX, { message: 'La marca no es válida.' })
  marca?: string;
}

export class Verificar2faDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'El desafío no es válido.' })
  desafio_id: string;

  @ApiProperty({
    description:
      'Código de 6 a 8 dígitos según el token de seguridad (RN-SEG-05, RN-INT-07) o, para la app autenticadora, un código de recuperación XXXX-XXXX (decisión #7).',
    example: '482913',
  })
  @IsString({ message: OBLIGATORIO })
  @Matches(/^(\d{6,8}|[A-Za-z0-9]{4}-?[A-Za-z0-9]{4})$/, {
    message: 'Ingresa el código de verificación.',
  })
  codigo: string;

  @ApiPropertyOptional({ description: 'Recordar este dispositivo 30 días (RN-SEG-07).' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso.' })
  recordar_dispositivo?: boolean;
}

export class Reenviar2faDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'El desafío no es válido.' })
  desafio_id: string;
}

export class RecuperarDto {
  @ApiProperty({ example: 'm.fuentes@andina.pe' })
  @IsEmail({}, { message: 'Ingresa un correo válido.' })
  @MaxLength(120, { message: 'Ingresa un correo válido.' })
  correo: string;

  @ApiPropertyOptional({
    example: 'feseguros',
    description:
      'Clave de la marca de la ruta `/{marca}/ingresar` (T-172): solo busca cuentas de esa aseguradora. El superadmin vale en cualquiera.',
  })
  @IsOptional()
  @Matches(CLAVE_MARCA_REGEX, { message: 'La marca no es válida.' })
  marca?: string;
}

export class RestablecerDto {
  @ApiProperty({ description: 'Token del enlace de recuperación (RN-SEG-13).' })
  @IsString({ message: OBLIGATORIO })
  @Length(20, 100, { message: MENSAJES_ACCESO.enlaceRecuperacionVencido })
  token: string;

  @ApiProperty({ description: 'Nueva contraseña (RN-SEG-02).' })
  @IsString({ message: OBLIGATORIO })
  password: string;
}

/** POST /auth/activar (RN-USR-05, RN-SEG-02, RN-SEG-13; #306). */
export class ActivarInvitacionDto {
  @ApiProperty({
    description:
      'Token del enlace de invitación {WEB_ORIGEN}/activar/{token} (RN-SEG-13). Un token ' +
      'inexistente o con otro formato responde 410 ENLACE_VENCIDO, como el vencido (P-152, #310).',
  })
  @IsString({ message: OBLIGATORIO })
  token: string;

  @ApiProperty({ description: 'Contraseña que define la persona (RN-SEG-02).' })
  @IsString({ message: OBLIGATORIO })
  password: string;
}

export class CambiarPasswordDto {
  @ApiProperty()
  @IsString({ message: OBLIGATORIO })
  @MinLength(1, { message: OBLIGATORIO })
  @MaxLength(128, { message: MENSAJES_ACCESO.passwordActualIncorrecta })
  password_actual: string;

  @ApiProperty({ description: 'Nueva contraseña (RN-SEG-02).' })
  @IsString({ message: OBLIGATORIO })
  password_nueva: string;
}

// ── Respuestas ───────────────────────────────────────────────────────────────

export class TokensRespuesta {
  @ApiProperty({ description: 'JWT de acceso; vence a los 15 minutos (RN-SEG-09).' })
  access_token: string;

  @ApiProperty({ example: 'Bearer' })
  token_type: 'Bearer';

  @ApiProperty({ description: 'Segundos de vigencia del token de acceso.', example: 900 })
  expira_en: number;

  @ApiProperty({ description: 'Primer ingreso: debe cambiar la contraseña (POST /me/password).' })
  debe_cambiar_password: boolean;

  @ApiProperty({ enum: ['trabajador', 'admin', 'consola'], description: 'Portal de entrada.' })
  portal: 'trabajador' | 'admin' | 'consola';
}

export class RegistroTotpRespuesta {
  @ApiProperty({ description: 'Secreto base32 para escribirlo a mano en la app.' })
  secreto: string;

  @ApiProperty({ description: 'URL otpauth:// del QR.' })
  otpauth_url: string;

  @ApiProperty({ description: 'QR en SVG para escanearlo con la app autenticadora.' })
  qr_svg: string;
}

export class EmpresaOpcion {
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  id: string | null;

  @ApiProperty({ example: 'Empresa Andina' })
  nombre: string;
}

export class LoginRespuesta {
  @ApiPropertyOptional({ description: 'El rol exige código 2FA (RN-SEG-04). No trae tokens.' })
  requiere_2fa?: boolean;

  @ApiPropertyOptional({ enum: ['correo', 'whatsapp', 'app'] })
  canal?: 'correo' | 'whatsapp' | 'app';

  @ApiPropertyOptional({ format: 'uuid' })
  desafio_id?: string;

  @ApiPropertyOptional({ description: 'Correo enmascarado al que se envió el código.' })
  destino?: string;

  @ApiPropertyOptional({ description: 'Dígitos del código enviado (RN-INT-07, de 6 a 8).' })
  digitos?: number;

  @ApiPropertyOptional({ description: 'Minutos de vigencia del código (RN-INT-07, de 3 a 10).' })
  vigencia_min?: number;

  @ApiPropertyOptional({
    type: RegistroTotpRespuesta,
    description: 'Primer ingreso del superadmin: registra la app autenticadora (decisión #7).',
  })
  registro_app?: RegistroTotpRespuesta;

  @ApiPropertyOptional({
    description: 'La clave coincide en más de una empresa: elegir una (decisiones #4 y #116).',
  })
  requiere_empresa?: boolean;

  @ApiPropertyOptional({ type: [EmpresaOpcion] })
  empresas?: EmpresaOpcion[];

  @ApiPropertyOptional() access_token?: string;
  @ApiPropertyOptional() token_type?: 'Bearer';
  @ApiPropertyOptional() expira_en?: number;
  @ApiPropertyOptional() debe_cambiar_password?: boolean;
  @ApiPropertyOptional({ enum: ['trabajador', 'admin', 'consola'] })
  portal?: 'trabajador' | 'admin' | 'consola';
}

export class Verificar2faRespuesta extends TokensRespuesta {
  @ApiPropertyOptional({
    type: [String],
    description:
      'Solo al registrar la app: 10 códigos de recuperación de un solo uso. Se muestran una vez (decisión #7).',
  })
  codigos_recuperacion?: string[];
}

export class Reenviar2faRespuesta {
  @ApiProperty({ format: 'uuid' })
  desafio_id: string;
}

export class MensajeRespuesta {
  @ApiProperty()
  mensaje: string;
}

export class EmpresaPerfil {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() razon_social: string;
  @ApiProperty({
    enum: ['cliente', 'plan_salud'],
    description: 'Con la marca, decide los nombres del portal (RN-ORG-10).',
  })
  tipo: string;
  @ApiProperty({ nullable: true, type: String }) nombre_portal: string | null;
  @ApiProperty({ nullable: true, type: String }) logo_url: string | null;
}

/** T-172 (#625): la marca con la que trabaja la cuenta. */
export class AseguradoraPerfil {
  @ApiProperty({ example: 'feseguros' }) clave: string;
  @ApiProperty({ enum: TIPOS_ASEGURADORA }) tipo: string;
  @ApiProperty() razon_social: string;
  @ApiProperty() nombre_portal: string;
}

export class IntegranteFamilia {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({
    enum: ['conyuge', 'hijo', 'padre_madre', 'otro'],
    nullable: true,
    description: 'Nulo en el titular.',
  })
  parentesco: string | null;
  @ApiProperty() cursos_aprobados: number;
  @ApiProperty() cursos_en_curso: number;
}

export class FamiliaPerfil {
  @ApiProperty() titular: boolean;
  @ApiProperty({
    type: [IntegranteFamilia],
    description: 'El titular se ve a sí mismo y a su familia; los demás, solo a sí mismos.',
  })
  integrantes: IntegranteFamilia[];
}

export class PerfilRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombres: string;
  @ApiProperty() apellido_paterno: string;
  @ApiProperty({ nullable: true, type: String }) apellido_materno: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ enum: ['dni', 'ce', 'pasaporte'] }) tipo_documento: string;
  @ApiProperty() nro_documento: string;
  @ApiProperty({ type: [String] }) roles: string[];
  @ApiProperty({ enum: ['propio', 'sede', 'empresa', 'aseguradora', 'todo'] }) alcance: string;
  @ApiProperty({
    type: [String],
    description: 'Claves de permiso que conceden sus roles (RN-SEG-08).',
  })
  permisos: string[];
  @ApiProperty({ enum: ['trabajador', 'admin', 'consola'] }) portal: string;
  @ApiProperty({ type: EmpresaPerfil, nullable: true }) empresa: EmpresaPerfil | null;
  @ApiProperty({ type: AseguradoraPerfil, nullable: true, description: 'Nulo en el superadmin.' })
  aseguradora: AseguradoraPerfil | null;
  @ApiProperty({
    type: FamiliaPerfil,
    nullable: true,
    description: 'Solo si la cuenta es de una familia (T-172); si no, nulo.',
  })
  familia: FamiliaPerfil | null;
  @ApiProperty() debe_cambiar_password: boolean;
  // «Perfil › Mis datos» (HU-T12 #89, P-135 #256): sin editar salvo el correo y el celular.
  @ApiProperty({ nullable: true, type: String, description: '+519XXXXXXXX (RN-USR-04).' })
  celular: string | null;
  @ApiProperty({ nullable: true, type: String }) sede: string | null;
  @ApiProperty({ nullable: true, type: String }) area: string | null;
  @ApiProperty({ nullable: true, type: String }) puesto: string | null;
  @ApiProperty({
    enum: ['password', 'pin'],
    description:
      'Cómo ingresa: «Cambiar contraseña» solo en las cuentas con contraseña y «Cambiar PIN» solo ' +
      'en las cuentas con PIN (RN-ACT-07, P-135 #256).',
  })
  ingreso: 'password' | 'pin';
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Correo nuevo pedido con PATCH /me cuyo código sigue vigente, aún sin confirmar (P-155 #319).',
  })
  correo_pendiente: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Foto de perfil con URL firmada de 15 minutos; null sin foto (se muestran las iniciales) (P-185 #464).',
  })
  foto_url: string | null;
}
