import { ApiProperty } from '@nestjs/swagger';

export class CifraPrivadaRespuesta {
  @ApiProperty({ nullable: true, type: Number, description: 'Nulo si no se muestra.' })
  valor!: number | null;
  @ApiProperty({ example: 'Menos de 5 personas', description: 'Lo que se escribe en pantalla.' })
  texto!: string;
}

export class CifrasCursoRespuesta {
  @ApiProperty({ format: 'uuid' }) curso_id!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty({ type: CifraPrivadaRespuesta }) personas!: CifraPrivadaRespuesta;
  @ApiProperty({ type: CifraPrivadaRespuesta }) terminaron!: CifraPrivadaRespuesta;
}

export class CifrasPrivadasRespuesta {
  @ApiProperty({ enum: ['detalle', 'sensibles', 'cantidades'] }) nivel!: string;
  @ApiProperty({ example: 'Por privacidad, este curso muestra solo cantidades.' })
  mensaje!: string;
  @ApiProperty({ type: [CifrasCursoRespuesta] }) cursos!: CifrasCursoRespuesta[];
  @ApiProperty({
    type: CifraPrivadaRespuesta,
    nullable: true,
    description: 'Solo en una empresa cliente: familiares que llevan algún curso.',
  })
  familiares!: CifraPrivadaRespuesta | null;
}
