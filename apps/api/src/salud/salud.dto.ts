import { ApiProperty } from '@nestjs/swagger';

export class SaludRespuesta {
  @ApiProperty({ example: 'ok', enum: ['ok'] })
  estado!: 'ok';

  @ApiProperty({ example: 'novit-learning-api' })
  servicio!: string;

  @ApiProperty({ example: '0.0.0' })
  version!: string;

  @ApiProperty({ example: 'local', enum: ['local', 'pruebas', 'produccion'] })
  entorno!: string;

  @ApiProperty({ example: '2026-12-12T15:00:00.000Z', format: 'date-time' })
  fecha!: string;
}
