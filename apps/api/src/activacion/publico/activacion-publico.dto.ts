import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CANALES_ACTIVACION,
  CLAVE_MARCA_REGEX,
  MENSAJE_APELLIDO_INVALIDO,
  MENSAJE_CORREO_INVALIDO,
  MENSAJE_NOMBRE_INVALIDO,
  MENSAJES_ACTIVACION,
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '@novit/reglas';
import { LoginRespuesta } from '../../acceso/acceso.dto.js';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const OBLIGATORIO = 'Este campo es obligatorio.';
const TIPO_INVALIDO = 'Elige DNI, carné de extranjería o pasaporte.';

// ── Entradas ─────────────────────────────────────────────────────────────────

/** Documento de RN-USR-01 (decisión #39). El formato por tipo lo valida el servicio. */
export class DocumentoDto {
  @ApiProperty({ enum: TIPOS_DOCUMENTO, default: 'dni', example: 'dni' })
  @IsIn([...TIPOS_DOCUMENTO], { message: TIPO_INVALIDO })
  tipo_documento: TipoDocumento;

  @ApiProperty({ example: '45781236', maxLength: 12 })
  @IsString({ message: OBLIGATORIO })
  @MinLength(1, { message: OBLIGATORIO })
  @MaxLength(20, { message: OBLIGATORIO })
  nro_documento: string;
}

export class RecuperarPinDto extends DocumentoDto {
  @ApiPropertyOptional({
    example: 'feseguros',
    description:
      'Clave de la marca de la ruta `/{marca}/ingresar` (T-172): solo busca cuentas de esa aseguradora. El superadmin vale en cualquiera.',
  })
  @IsOptional()
  @Matches(CLAVE_MARCA_REGEX, { message: 'La marca no es válida.' })
  marca?: string;
}

export class IdentidadDto {
  @ApiProperty({
    description: 'Segundo apellido; si no tiene, el primero. Sin importar tildes ni mayúsculas.',
    example: 'mámani',
  })
  @IsString({ message: OBLIGATORIO })
  @MinLength(1, { message: 'Escribe tu segundo apellido.' })
  @MaxLength(60, { message: 'Escribe tu segundo apellido.' })
  segundo_apellido: string;
}

export class CorreoDto {
  @ApiProperty({ example: 'juan.quispe@example.com' })
  @IsString({ message: MENSAJE_CORREO_INVALIDO })
  @MaxLength(120, { message: MENSAJE_CORREO_INVALIDO })
  correo: string;
}

export class CodigoDto {
  @ApiProperty({ example: '482913' })
  @IsString({ message: OBLIGATORIO })
  @Matches(/^\d{6}$/, { message: 'Ingresa el código de 6 dígitos.' })
  codigo: string;
}

export class PinDto {
  @ApiProperty({ example: '274915' })
  @IsString({ message: OBLIGATORIO })
  @MaxLength(20, { message: 'Ingresa un PIN de 6 dígitos.' })
  pin: string;

  @ApiProperty({ description: 'Aceptación de la política de privacidad (Ley 29733, RN-ACT-08).' })
  @IsBoolean({ message: MENSAJES_ACTIVACION.privacidadObligatoria })
  acepta_privacidad: boolean;
}

export class CorreoSolicitudDto extends DocumentoDto {
  @ApiProperty({ example: 'carla.rojas@example.com' })
  @IsString({ message: MENSAJE_CORREO_INVALIDO })
  @MaxLength(120, { message: MENSAJE_CORREO_INVALIDO })
  correo: string;
}

export class SolicitudDto extends DocumentoDto {
  @ApiProperty({ example: 'Carla' })
  @IsString({ message: MENSAJE_NOMBRE_INVALIDO })
  @MaxLength(80, { message: MENSAJE_NOMBRE_INVALIDO })
  nombres: string;

  @ApiProperty({ example: 'Rojas' })
  @IsString({ message: MENSAJE_APELLIDO_INVALIDO })
  @MaxLength(40, { message: MENSAJE_APELLIDO_INVALIDO })
  apellido_paterno: string;

  @ApiPropertyOptional({ example: 'Vega' })
  @IsOptional()
  @IsString({ message: MENSAJE_APELLIDO_INVALIDO })
  @MaxLength(40, { message: MENSAJE_APELLIDO_INVALIDO })
  apellido_materno?: string;

  @ApiProperty({ example: 'Operario', maxLength: 60 })
  @IsString({ message: 'Escribe tu cargo.' })
  @MinLength(2, { message: 'Escribe tu cargo.' })
  @MaxLength(60, { message: 'Escribe un cargo de hasta 60 caracteres.' })
  cargo: string;

  @ApiProperty({ format: 'uuid', description: 'Sede elegida (decisión #58).' })
  @IsUUID('all', { message: 'Elige tu sede.' })
  sede_id: string;

  @ApiProperty({ format: 'uuid', description: 'De POST …/solicitudes/correo (P-124, #224).' })
  @IsUUID('all', { message: 'Verifica tu correo.' })
  verificacion_id: string;

  @ApiProperty({ example: '482913' })
  @IsString({ message: OBLIGATORIO })
  @Matches(/^\d{6}$/, { message: 'Ingresa el código de 6 dígitos.' })
  codigo: string;
}

export class RestablecerPinDto extends DocumentoDto {
  @ApiProperty({ example: '482913' })
  @IsString({ message: OBLIGATORIO })
  @Matches(/^\d{6}$/, { message: 'Ingresa el código de 6 dígitos.' })
  codigo: string;

  @ApiProperty({ example: '583920' })
  @IsString({ message: OBLIGATORIO })
  @MaxLength(20, { message: 'Ingresa un PIN de 6 dígitos.' })
  pin: string;
}

// ── Respuestas ───────────────────────────────────────────────────────────────

export class SedePublica {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Planta Lima' }) nombre: string;
}

export class EnlacePublicoRespuesta {
  @ApiProperty({ example: 'ANDINA' }) codigo: string;
  @ApiProperty({ example: 'Empresa Andina S.A.C.' }) empresa: string;
  @ApiProperty({ example: 'feseguros', description: 'Marca con la que se muestra (RN-ORG-07).' })
  marca: string;
  @ApiProperty({ nullable: true, type: String, description: 'Nombre visible de la empresa.' })
  nombre_portal: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'URL firmada de 15 minutos del logo de la empresa (P-117, #216).',
  })
  logo_url: string | null;
  @ApiProperty({ example: 'SCTR-2026-004512' }) poliza_numero: string;
  @ApiProperty({ example: '2026-12-31' }) vigencia_hasta: string;
  @ApiProperty({ enum: CANALES_ACTIVACION, description: 'Canal de origen según o= (RN-ACT-08).' })
  canal_origen: string;
  @ApiProperty({ type: [SedePublica], description: 'Sedes para la solicitud de acceso (#58).' })
  sedes: SedePublica[];
}

export class BusquedaRespuesta {
  @ApiProperty({ enum: ['encontrado', 'ya_activo', 'aprobado_por_solicitud', 'no_en_planilla'] })
  resultado: 'encontrado' | 'ya_activo' | 'aprobado_por_solicitud' | 'no_en_planilla';
  @ApiPropertyOptional({ format: 'uuid', description: 'activacion.id, solo con «encontrado».' })
  desafio_id?: string;
  @ApiPropertyOptional({ example: 'JUAN A. Q. M.' })
  nombre_enmascarado?: string;
}

export class MensajePublico {
  @ApiProperty() mensaje: string;
}

export class IdentidadRespuesta {
  @ApiProperty({ enum: ['correo', 'codigo', 'pin'], description: 'Paso en el que sigue.' })
  paso: 'correo' | 'codigo' | 'pin';
}

export class CorreoRespuesta {
  @ApiProperty({ example: 'ju•••@example.com' }) destino: string;
  @ApiProperty({ example: 10 }) vigencia_min: number;
}

export class EnlaceAprobadoRespuesta {
  @ApiProperty({ format: 'uuid' }) desafio_id: string;
  @ApiProperty({ example: 'CARLA R. V.' }) nombre_enmascarado: string;
}

export class PrimerCurso {
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty({ format: 'uuid' }) matricula_id: string;
  @ApiProperty({ example: 'Seguridad y Salud en el Trabajo (SST)' }) titulo: string;
}

export class ActivacionCompletaRespuesta extends LoginRespuesta {
  @ApiProperty({ type: PrimerCurso, nullable: true, description: 'Null: va a Inicio (P-123).' })
  primer_curso: PrimerCurso | null;
}

export class VerificacionRespuesta {
  @ApiProperty({ format: 'uuid' }) verificacion_id: string;
  @ApiProperty({ example: 'ca•••@example.com' }) destino: string;
  @ApiProperty({ example: 10 }) vigencia_min: number;
}

export class SolicitudCreadaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'pendiente' }) estado: 'pendiente';
}
