import { ApiProperty } from '@nestjs/swagger';

/** Notificaciones que devuelve la campana: las más recientes (P-126 #227, punto 1). */
export const NOTIFICACIONES_EN_CAMPANA = 20;

export class NotificacionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'vencimiento', description: 'Tipo corto del aviso (03 §4.10).' })
  tipo: string;
  @ApiProperty({ example: 'Tu certificado de Uso correcto de EPP vence en 12 días.' })
  titulo: string;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '/mis-certificados',
    description: 'Ruta interna de la web.',
  })
  enlace: string | null;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) leida_en: string | null;
}

export class CampanaRespuesta {
  @ApiProperty({
    type: [NotificacionRespuesta],
    description: `Las ${NOTIFICACIONES_EN_CAMPANA} más recientes, de la más nueva a la más antigua.`,
  })
  data: NotificacionRespuesta[];
  @ApiProperty({
    minimum: 0,
    description: 'Total de no leídas (también las que no vienen en data).',
  })
  no_leidas: number;
}
