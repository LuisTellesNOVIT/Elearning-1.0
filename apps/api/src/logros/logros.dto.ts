import { ApiProperty } from '@nestjs/swagger';

const MOTIVOS = ['leccion', 'curso_aprobado', 'racha', 'comunidad'] as const;
const CLAVES_INSIGNIA = [
  'primer_certificado',
  'racha_6_semanas',
  'maratonista',
  'a_la_primera',
  'puntaje_perfecto',
  'mentor',
  'ruta_completa',
  'colaborador_destacado',
  'al_dia',
] as const;

// ── GET /me/logros (RN-LOG-01 a RN-LOG-08, P-133 #254) ──────────────────────

export class NivelRespuesta {
  @ApiProperty({ example: 4, description: 'N1 a N6 (RN-LOG-05).' }) numero: number;
  @ApiProperty({ example: 'Prevencionista' }) nombre: string;
  @ApiProperty({ example: 1200, description: 'Puntos acumulados desde los que se alcanza.' })
  desde: number;
}

export class InsigniaDeLogrosRespuesta {
  @ApiProperty({
    enum: CLAVES_INSIGNIA,
    description: 'insignia.clave: la web elige el ícono por ella (RN-LOG-06).',
  })
  clave: string;
  @ApiProperty({ example: 'Primer certificado' }) nombre: string;
  @ApiProperty({ example: 'Obtuviste tu primer certificado.' }) descripcion: string;
  @ApiProperty() obtenida: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  obtenida_en: string | null;
}

export class MovimientoPuntosRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: MOTIVOS }) motivo: string;
  @ApiProperty({ example: 50 }) puntos: number;
  @ApiProperty({ example: 'Completaste la lección «Casco de seguridad»' }) descripcion: string;
  @ApiProperty({ format: 'date-time' }) creado_en: string;
}

export class LogrosRespuesta {
  @ApiProperty({ example: 1250, description: 'Puntos acumulados (registro_puntos).' })
  puntos: number;
  @ApiProperty({ type: NivelRespuesta }) nivel: NivelRespuesta;
  @ApiProperty({ type: NivelRespuesta, nullable: true, description: 'Null en el N6.' })
  siguiente_nivel: NivelRespuesta | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 350,
    description: 'Puntos que faltan para el siguiente nivel (RN-LOG-05); null en el N6.',
  })
  faltan: number | null;
  @ApiProperty({
    example: 3,
    description:
      'Semanas activas seguidas que terminan en la semana en curso o en la anterior (RN-LOG-04).',
  })
  racha_semanas: number;
  @ApiProperty({
    description: 'La semana en curso ya tiene una lección completada (T-159 #598; RN-LOG-04).',
  })
  semana_activa: boolean;
  @ApiProperty({ type: [InsigniaDeLogrosRespuesta], description: 'Las 9 insignias (RN-LOG-06).' })
  insignias: InsigniaDeLogrosRespuesta[];
  @ApiProperty({ example: 3 }) insignias_obtenidas: number;
  @ApiProperty({ example: 9 }) insignias_total: number;
  @ApiProperty({
    type: [MovimientoPuntosRespuesta],
    description: 'Últimos 20 movimientos de puntos, del más reciente al más antiguo.',
  })
  movimientos: MovimientoPuntosRespuesta[];
}

// ── GET /me/rendimiento (RN-EVA-08, RN-CER-04, P-134 #255) ──────────────────

export class CertificadosRendimientoRespuesta {
  @ApiProperty({ example: 3 }) vigentes: number;
  @ApiProperty({ example: 1 }) por_vencer: number;
}

export class NotaEvolucionRespuesta {
  @ApiProperty({ example: 'Uso correcto de EPP' }) curso: string;
  @ApiProperty({ example: 16.5 }) nota: number;
  @ApiProperty({ example: 14 }) nota_minima: number;
  @ApiProperty({ format: 'date-time' }) fecha: string;
}

export class EstadoCursoRendimientoRespuesta {
  @ApiProperty({ example: 'aprobado' }) codigo: string;
  @ApiProperty({ example: 'Aprobado' }) etiqueta: string;
}

export class CursoRendimientoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Uso correcto de EPP' }) titulo: string;
}

export class NotaPorCursoRespuesta {
  @ApiProperty({ type: CursoRendimientoRespuesta }) curso: CursoRendimientoRespuesta;
  @ApiProperty({
    type: EstadoCursoRendimientoRespuesta,
    description: 'El estado de Mis cursos (RN-CER-07).',
  })
  estado: EstadoCursoRendimientoRespuesta;
  @ApiProperty({ type: Number, nullable: true, example: 16.5, description: 'RN-EVA-08.' })
  nota_final: number | null;
  @ApiProperty({ example: 1 }) intentos_usados: number;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Fecha de la nota final: el envío del intento que la dio.',
  })
  fecha: string | null;
}

export class HorasMesRespuesta {
  @ApiProperty({ example: '2026-12' }) mes: string;
  @ApiProperty({ example: 'Dic' }) etiqueta: string;
  @ApiProperty({ example: 2.5 }) horas: number;
}

export class SustentoAvanceRespuesta {
  @ApiProperty({ example: 'Uso correcto de EPP' }) curso: string;
  @ApiProperty({ example: 5 }) completadas: number;
  @ApiProperty({ example: 8 }) lecciones: number;
}

export class SustentoHorasRespuesta {
  @ApiProperty({ example: 'Uso correcto de EPP' }) curso: string;
  @ApiProperty({ example: 5, description: 'Lecciones que completó en el año.' }) lecciones: number;
  @ApiProperty({ example: 80, description: 'Suma de su duracion_min.' }) minutos: number;
}

export class SustentoCertificadoRespuesta {
  @ApiProperty({ example: 'Uso correcto de EPP' }) curso: string;
  @ApiProperty({ example: 'FS-EPP-2026-8GZ9RC5V' }) codigo: string;
  @ApiProperty({ enum: ['vigente', 'por_vencer'] }) estado: 'vigente' | 'por_vencer';
  @ApiProperty({ format: 'date' }) vence_en: string;
}

/** Los datos que suman cada indicador: el detalle que se abre al tocarlo. */
export class SustentoRendimientoRespuesta {
  @ApiProperty({ type: [SustentoAvanceRespuesta] }) avance: SustentoAvanceRespuesta[];
  @ApiProperty({ type: [NotaEvolucionRespuesta], description: 'Notas finales del año.' })
  notas: NotaEvolucionRespuesta[];
  @ApiProperty({ type: [SustentoHorasRespuesta] }) horas: SustentoHorasRespuesta[];
  @ApiProperty({ type: [SustentoCertificadoRespuesta] })
  certificados: SustentoCertificadoRespuesta[];
}

export class RendimientoRespuesta {
  @ApiProperty({ example: 2026, description: 'Año de Lima de los indicadores.' }) anio: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 68,
    description:
      'Lecciones completadas ÷ lecciones de sus matrículas que no están cerrado, entero; null sin lecciones.',
  })
  avance_general: number | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 16.4,
    description: 'Promedio de la nota final de sus matrículas con nota del año, un decimal.',
  })
  promedio_notas: number | null;
  @ApiProperty({ example: 4, description: 'Notas finales del año que forman el promedio.' })
  evaluaciones_del_anio: number;
  @ApiProperty({
    example: 12.5,
    description: 'Suma de duracion_min de las lecciones que completó en el año, en horas.',
  })
  horas_anio: number;
  @ApiProperty({ type: CertificadosRendimientoRespuesta })
  certificados: CertificadosRendimientoRespuesta;
  @ApiProperty({
    type: [NotaEvolucionRespuesta],
    description: 'Últimas 5 notas finales por fecha, de la más antigua a la más reciente.',
  })
  evolucion: NotaEvolucionRespuesta[];
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 14,
    description: 'Línea de la nota mínima del gráfico (la de la nota más reciente).',
  })
  nota_minima: number | null;
  @ApiProperty({ type: [NotaPorCursoRespuesta] }) notas_por_curso: NotaPorCursoRespuesta[];
  @ApiProperty({ type: [HorasMesRespuesta], description: 'Últimos 6 meses de Lima.' })
  horas_por_mes: HorasMesRespuesta[];
  @ApiProperty({ type: SustentoRendimientoRespuesta })
  sustento: SustentoRendimientoRespuesta;
}
