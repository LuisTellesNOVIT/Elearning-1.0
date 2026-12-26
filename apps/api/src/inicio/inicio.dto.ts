import { ApiProperty } from '@nestjs/swagger';
import { MatriculaRespuesta } from '../matricula/matricula.dto.js';
import { MiPractica } from '../practicas/practicas.dto.js';
import { RepasoPendiente } from '../repasos/repasos.dto.js';

export class ModuloDeLeccionRespuesta {
  @ApiProperty({ example: 'Módulo 2' }) titulo: string;
  @ApiProperty({ example: 2 }) orden: number;
}

/** Su siguiente lección (T-159 #598); el reproductor la reanuda donde quedó (RN-PRO-06). */
export class LeccionParaReanudarRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Casco de seguridad: inspección y uso' }) titulo: string;
  @ApiProperty({ enum: ['video', 'pdf', 'presentacion', 'scorm', 'texto', 'enlace'] })
  tipo: string;
  @ApiProperty({ type: ModuloDeLeccionRespuesta }) modulo: ModuloDeLeccionRespuesta;
  @ApiProperty({ example: 3, description: 'Minutos de la lección (T-159 #598).' })
  duracion_min: number;
}

/** Lo que lleva hecho del curso que continúa (T-159 #598). */
export class ResumenLeccionesRespuesta {
  @ApiProperty({ example: 9 }) lecciones: number;
  @ApiProperty({ example: 4 }) completadas: number;
  @ApiProperty({ example: 5, description: 'Suma de los minutos de las lecciones que faltan.' })
  minutos_faltan: number;
}

/** Curso por terminar en la ventana de «Cómo estoy» (T-168 #615). */
export class CursoPorTerminar {
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty() titulo: string;
  @ApiProperty({ example: 44 }) avance_pct: number;
  @ApiProperty({ type: String, format: 'date', nullable: true }) fecha_limite: string | null;
}

/** «Cómo estoy» (T-159 #598): cuenta solo lo propio. */
export class SituacionRespuesta {
  @ApiProperty({ type: [CursoPorTerminar], description: 'Cursos sin aprobar.' })
  por_terminar: CursoPorTerminar[];
  @ApiProperty({ example: 14, description: 'Certificados vigentes, sin los que están por vencer.' })
  certificados_vigentes: number;
  @ApiProperty({ type: String, format: 'date', nullable: true, example: '2027-12-10' })
  proximo_vencimiento: string | null;
}

export class ContinuarRespuesta {
  @ApiProperty({ type: MatriculaRespuesta }) matricula: MatriculaRespuesta;
  @ApiProperty({
    type: LeccionParaReanudarRespuesta,
    nullable: true,
    description: 'Null si aún no guardó avance en ninguna lección: «Reanudar» abre el curso.',
  })
  leccion: LeccionParaReanudarRespuesta | null;
  @ApiProperty({ type: ResumenLeccionesRespuesta }) resumen: ResumenLeccionesRespuesta;
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Última actividad: progreso_leccion.actualizado_en (o el inicio de la matrícula).',
  })
  actividad_en: string;
}

export class CursoPorVencerRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Primeros auxilios y RCP' }) titulo: string;
}

/** «Certificados por vencer» de Inicio (#155, P-103 #201 punto 7; HU-T08 #70). */
export class CertificadoPorVencerRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'FS-RCP-2025-7KQ2M9XA' }) codigo: string;
  @ApiProperty({ type: CursoPorVencerRespuesta }) curso: CursoPorVencerRespuesta;
  @ApiProperty({ type: String, format: 'date', example: '2026-12-20' }) vence_en: string;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Matrícula de recertificación que abre «Recertificar» (RN-CER-05); null si no hay.',
  })
  recertificacion_matricula_id: string | null;
}

/** Inicio del trabajador (#155): etapa 1 y «Certificados por vencer» de la etapa 2. */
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

  @ApiProperty({
    type: [CertificadoPorVencerRespuesta],
    description:
      'Certificados propios por vencer, del que vence antes al que vence después (P-103 #201, punto 7). Vacío: Inicio no muestra el bloque.',
  })
  certificados_por_vencer: CertificadoPorVencerRespuesta[];

  @ApiProperty({ type: SituacionRespuesta }) situacion: SituacionRespuesta;

  @ApiProperty({
    type: [RepasoPendiente],
    description:
      'Repasos propios por responder, del que vence antes al que vence después (T-160 #601; RN-RPS-05). Vacío: Inicio no muestra el bloque.',
  })
  repasos: RepasoPendiente[];

  @ApiProperty({
    type: [MiPractica],
    description:
      'Prácticas en el puesto propias, en cualquier estado (T-170 #621; RN-PRA-09). Vacío: Inicio no muestra el bloque.',
  })
  practicas: MiPractica[];
}
