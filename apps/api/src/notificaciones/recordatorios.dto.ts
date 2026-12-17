import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID } from 'class-validator';

// T-79 (#434): DTO de POST /recordatorios (07 §12; RN-NOT-07; P-178 #433, P-180 #443). El tamaño de
// la lista (1 a 500) se valida en el servicio con validarDestinatarios, para dar el mismo 422 que la
// pantalla.

export class CrearRecordatoriosDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: 500,
    description:
      'Trabajadores elegidos (1 a 500; los repetidos cuentan una vez). Todos deben estar en el alcance: uno de otra empresa responde 404 y no se envía nada.',
  })
  @IsArray({ message: 'Elige al menos un trabajador.' })
  @IsUUID('all', { each: true, message: 'Debe ser un identificador válido.' })
  usuario_ids: string[];
}

export class OmitidoRecordatorioRespuesta {
  @ApiProperty({ format: 'uuid' }) usuario_id: string;
  @ApiProperty({ example: 'Rosa Mamani Quispe' }) nombre: string;
  @ApiProperty({
    example: 'Ya recibió un recordatorio hoy.',
    description:
      '«Aún no activa su cuenta.», «Su cuenta está bloqueada.», «Está inactivo.», «No tiene cursos pendientes.» o «Ya recibió un recordatorio hoy.».',
  })
  motivo: string;
}

export class RecordatoriosRespuesta {
  @ApiProperty({
    example: 12,
    description: 'Recordatorios enviados (correo, WhatsApp o solo la app, RN-NOT-01).',
  })
  enviados: number;
  @ApiProperty({ type: [OmitidoRecordatorioRespuesta] }) omitidos: OmitidoRecordatorioRespuesta[];
  @ApiProperty({
    description: 'true de 21:00 a 07:00 de Lima: los mensajes salen a las 07:00 (RN-NOT-02).',
  })
  en_espera: boolean;
}
