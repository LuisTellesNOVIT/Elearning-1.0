import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const OBLIGATORIO = 'Este campo es obligatorio.';

/**
 * PATCH /me (HU-T12 #89, P-135 #256): solo el correo y el celular. Cualquier otro campo (nombres,
 * apellidos, documento, sede, área, puesto…) responde 422 VALIDACION «Este campo no está permitido.»
 * por la validación global (whitelist) y no cambia nada (CP-USR-18).
 */
export class EditarPerfilDto {
  @ApiPropertyOptional({
    description:
      'Correo nuevo. No cambia el correo: guarda el pedido en cambio_correo, envía un código de 6 ' +
      'dígitos al correo nuevo y responde 202 (P-142 #271, P-155 #319).',
    example: 'norma.ruiz@andina.test',
  })
  @IsOptional()
  @IsString({ message: 'Ingresa un correo válido.' })
  @MaxLength(200, { message: 'Ingresa un correo válido.' })
  email?: string;

  @ApiPropertyOptional({
    description:
      'Celular de 9 dígitos que empieza con 9 (RN-USR-04). Si cambia, acepta_whatsapp vuelve a false ' +
      '(RN-NOT-05).',
    example: '912345678',
  })
  @IsOptional()
  @IsString({ message: 'Ingresa un celular de 9 dígitos que empiece con 9.' })
  @MaxLength(20, { message: 'Ingresa un celular de 9 dígitos que empiece con 9.' })
  celular?: string;
}

/** POST /me/correo/confirmar (P-142 #271). */
export class ConfirmarCorreoDto {
  @ApiProperty({ description: 'Código de 6 dígitos enviado al correo nuevo (RN-ACT-06).' })
  @IsString({ message: OBLIGATORIO })
  @MinLength(1, { message: OBLIGATORIO })
  @MaxLength(12, { message: 'Código incorrecto. Revisa tu correo (también Spam).' })
  codigo: string;
}

/** POST /me/pin (P-135 #256, RN-ACT-07). */
export class CambiarPinDto {
  @ApiProperty({ description: 'PIN actual.' })
  @IsString({ message: OBLIGATORIO })
  @MinLength(1, { message: OBLIGATORIO })
  @MaxLength(12, { message: 'El PIN actual no es correcto.' })
  pin_actual: string;

  @ApiProperty({ description: 'PIN nuevo de 6 dígitos (RN-ACT-07).' })
  @IsString({ message: OBLIGATORIO })
  @MaxLength(12, { message: 'Ese PIN es muy fácil de adivinar. Elige otro.' })
  pin_nuevo: string;
}

/** Respuesta 202 de PATCH /me con correo: el código salió al correo nuevo. */
export class CambioCorreoPedidoRespuesta {
  @ApiProperty({ description: 'Correo nuevo, en minúsculas, aún sin confirmar.' })
  correo_nuevo: string;

  @ApiProperty({ description: 'Minutos de vigencia del código (RN-ACT-06).', example: 10 })
  vigencia_min: number;
}

/** POST /me/foto (P-185 #464). */
export class FotoPerfilRespuesta {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'URL firmada de 15 minutos de la foto recién guardada.',
  })
  foto_url: string | null;
}
