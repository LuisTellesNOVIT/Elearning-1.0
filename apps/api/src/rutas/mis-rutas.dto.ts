import { ApiProperty } from '@nestjs/swagger';
import {
  BloqueoRespuesta,
  CertificadoDeMatriculaRespuesta,
  EstadoVisibleRespuesta,
} from '../matricula/matricula.dto.js';

/** Curso de una ruta en «Mis rutas» (HU-T11, #85), en el orden de la ruta. */
export class CursoDeMiRutaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'SST' }) codigo: string;
  @ApiProperty() titulo: string;
  @ApiProperty({ description: 'Minutos.' }) duracion_min: number;
  @ApiProperty({ description: 'Posición en la ruta, desde 1.' }) orden: number;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Curso previo que exige la ruta (RN-RUT-04).',
  })
  prerrequisito_curso_id: string | null;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'Matrícula de la tarjeta de Mis cursos para este curso; null si no tiene una visible (P-147, #293).',
  })
  matricula_id: string | null;

  @ApiProperty({
    type: EstadoVisibleRespuesta,
    description:
      'Estado visible de RN-CER-07, como en Mis cursos. Sin matrícula visible: «No iniciado» (P-147, #293).',
  })
  estado_visible: EstadoVisibleRespuesta;

  @ApiProperty({ description: 'Avance de la matrícula, entero de 0 a 100 (RN-PRO-03).' })
  avance_pct: number;

  @ApiProperty({ nullable: true, type: String, format: 'date', example: '2027-02-04' })
  fecha_limite: string | null;

  @ApiProperty({
    type: CertificadoDeMatriculaRespuesta,
    nullable: true,
    description: '«Por vencer · vence el dd/mm/aaaa» (P-96, #194).',
  })
  certificado: CertificadoDeMatriculaRespuesta | null;

  @ApiProperty({
    type: BloqueoRespuesta,
    description: 'Candado y «Primero aprueba X» (RN-RUT-04, P-109 #208, P-143 #276).',
  })
  bloqueo: BloqueoRespuesta;
}

/** Ruta activa asignada al trabajador, con su avance (07 §5, DF §4.11). */
export class MiRutaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Inducción operativa' }) nombre: string;
  @ApiProperty({ nullable: true, type: String }) descripcion: string | null;
  @ApiProperty({ description: 'Suma de la duración de sus cursos, en minutos.' })
  duracion_min: number;
  @ApiProperty({
    description: 'Cursos en «Aprobado» o «Por vencer» (P-147, #293).',
    example: 1,
  })
  cursos_aprobados: number;
  @ApiProperty({ example: 2 }) cursos_total: number;
  @ApiProperty({
    description: 'cursos_aprobados ÷ cursos_total × 100, entero (DF §4.11).',
    example: 50,
  })
  avance_pct: number;
  @ApiProperty({ type: [CursoDeMiRutaRespuesta] }) cursos: CursoDeMiRutaRespuesta[];
}

export class ListaMisRutasRespuesta {
  @ApiProperty({ type: [MiRutaRespuesta] }) datos: MiRutaRespuesta[];
  @ApiProperty() total: number;
}
