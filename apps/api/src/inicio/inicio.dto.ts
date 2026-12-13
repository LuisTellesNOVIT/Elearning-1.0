import { ApiProperty } from '@nestjs/swagger';
import { MatriculaRespuesta } from '../matricula/matricula.dto.js';

export class ModuloDeLeccionRespuesta {
  @ApiProperty({ example: 'Módulo 2' }) titulo: string;
  @ApiProperty({ example: 2 }) orden: number;
}

/** La lección que abrió por última vez; el reproductor la reanuda donde quedó (RN-PRO-06). */
export class LeccionParaReanudarRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Casco de seguridad: inspección y uso' }) titulo: string;
  @ApiProperty({ enum: ['video', 'pdf', 'presentacion', 'scorm', 'texto', 'enlace'] })
  tipo: string;
  @ApiProperty({ type: ModuloDeLeccionRespuesta }) modulo: ModuloDeLeccionRespuesta;
}

export class ContinuarRespuesta {
  @ApiProperty({ type: MatriculaRespuesta }) matricula: MatriculaRespuesta;
  @ApiProperty({
    type: LeccionParaReanudarRespuesta,
    nullable: true,
    description: 'Null si aún no guardó avance en ninguna lección: «Reanudar» abre el curso.',
  })
  leccion: LeccionParaReanudarRespuesta | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Última actividad: progreso_leccion.actualizado_en (o el inicio de la matrícula).',
  })
  actividad_en: string;
}

/** Inicio del trabajador en la etapa 1 (#155). */
export class InicioRespuesta {
  @ApiProperty({
    type: [MatriculaRespuesta],
    description:
      'Cursos obligatorios pendientes (#154): obligatorios asignados por la empresa que no están aprobados, por fecha límite; sin fecha, al final.',
  })
  pendientes: MatriculaRespuesta[];

  @ApiProperty({
    type: ContinuarRespuesta,
    nullable: true,
    description:
      '«Continúa donde lo dejaste»: la matrícula en_curso con actividad más reciente. Null si no tiene ninguna en curso.',
  })
  continuar: ContinuarRespuesta | null;
}
