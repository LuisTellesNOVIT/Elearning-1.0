import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { CifrasPrivadasRespuesta } from '../privacidad/privacidad.dto.js';
import { CumplimientoRespuesta } from './tablero.dto.js';

// HU-A10 (#74): DTO del reporte de avance (07 §13, P-100 #198, P-101 #199) y de los envíos
// programados (RN-REP-02, P-102 #200).

export class FiltroReporteDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo admin de aseguradora y superadmin: una empresa de su alcance; sin ella consolidan sus empresas (P-99). Otra empresa responde 404.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'empresa_id debe ser un identificador válido.' })
  empresa_id?: string;
}

export class ExportarReporteDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Obligatorio para admin de aseguradora y superadmin: el PDF y el Excel son de una empresa (P-99). Sin ella, 422 «Elige la empresa.».',
  })
  @IsOptional()
  @IsUUID('all', { message: 'empresa_id debe ser un identificador válido.' })
  empresa_id?: string;
}

export class EmpresaReporteRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Empresa Andina S.A.C.' }) razon_social!: string;
  @ApiProperty({ example: '20512345671' }) ruc!: string;
}

export class PeriodoRespuesta {
  @ApiProperty({ format: 'date', description: 'Primer día (día de Lima).' }) desde!: string;
  @ApiProperty({ format: 'date', description: 'Último día, incluido.' }) hasta!: string;
}

export class HorasRespuesta {
  @ApiProperty({ description: 'Horas de lo aprobado en el periodo, con un decimal.' })
  total!: number;
  @ApiProperty({ nullable: true, type: Number, description: 'Horas ÷ trabajadores activos.' })
  por_trabajador!: number | null;
}

export class IndicadoresAvanceRespuesta {
  @ApiProperty({ type: CumplimientoRespuesta }) cumplimiento!: CumplimientoRespuesta;
  @ApiProperty({
    description: '«X de N»: N son los trabajadores activos con al menos un curso obligatorio.',
    example: { trabajadores: 48, al_dia: 30 },
  })
  trabajadores!: { trabajadores: number; al_dia: number };
  @ApiProperty({ description: 'Trabajadores con algún curso obligatorio en «Vencido».' })
  con_cursos_vencidos!: number;
  @ApiProperty({ description: 'Los mismos del Tablero (RN-CER-04).' })
  vencimientos!: { vencidos: number; por_vencer: number };
  @ApiProperty({ type: HorasRespuesta }) horas!: HorasRespuesta;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: '«Promedio general» de Calificaciones (P-107).',
  })
  nota_promedio!: number | null;
  @ApiProperty({ example: { total: 6, obligatorios: 4 } })
  cursos_activos!: { total: number; obligatorios: number };
  @ApiProperty({ description: 'Vigentes y por vencer de los trabajadores activos.' })
  certificados_vigentes!: number;
}

export class GrupoReporteRespuesta extends CumplimientoRespuesta {
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) id!: string | null;
  @ApiProperty({ example: 'Operaciones' }) nombre!: string;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) empresa_id!: string | null;
  @ApiProperty({ nullable: true, type: String }) empresa!: string | null;
  @ApiProperty() trabajadores!: number;
  @ApiProperty() vencidos!: number;
  @ApiProperty({ nullable: true, type: Number }) nota_promedio!: number | null;
}

export class CursoReporteRespuesta extends CumplimientoRespuesta {
  @ApiProperty({ format: 'uuid' }) curso_id!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty() alto_riesgo!: boolean;
  @ApiProperty({ description: 'Trabajadores asignados.' }) inscritos!: number;
  @ApiProperty({ nullable: true, type: Number }) nota_promedio!: number | null;
}

export class EstadoTrabajadorRespuesta {
  @ApiProperty({ enum: ['al_dia', 'atrasado', 'vencido', 'sin_detalle'] }) codigo!: string;
  @ApiProperty({ enum: ['Al día', 'Atrasado', 'Vencido', '—'] }) etiqueta!: string;
}

export class TrabajadorReporteRespuesta {
  @ApiProperty({ format: 'uuid' }) usuario_id!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() nro_documento!: string;
  @ApiProperty({ nullable: true, type: String }) cargo!: string | null;
  @ApiProperty({ nullable: true, type: String }) sede!: string | null;
  @ApiProperty({ nullable: true, type: String }) area!: string | null;
  @ApiProperty({ nullable: true, type: String }) empresa!: string | null;
  @ApiProperty({ type: CumplimientoRespuesta, description: 'Cursos obligatorios que cumple.' })
  avance!: CumplimientoRespuesta;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Sus certificados por vencer; nulo para una empresa cliente (RN-SEG-15).',
  })
  por_vencer!: number | null;
  @ApiProperty({ nullable: true, type: Number }) nota_promedio!: number | null;
  @ApiProperty({ type: EstadoTrabajadorRespuesta }) estado!: EstadoTrabajadorRespuesta;
}

export class ReporteAvanceRespuesta {
  @ApiProperty({ format: 'date-time', description: 'Momento en que se generó.' })
  emitido_en!: string;
  @ApiProperty({ format: 'date', description: 'Fecha de corte, día de Lima.' })
  fecha_corte!: string;
  @ApiProperty({ type: PeriodoRespuesta }) periodo!: PeriodoRespuesta;
  @ApiProperty({ enum: ['sede', 'empresa', 'aseguradora', 'todo'] }) alcance!: string;
  @ApiProperty({ type: EmpresaReporteRespuesta, nullable: true })
  empresa!: EmpresaReporteRespuesta | null;
  @ApiProperty({ type: IndicadoresAvanceRespuesta }) indicadores!: IndicadoresAvanceRespuesta;
  @ApiProperty({ type: [GrupoReporteRespuesta], description: 'De mayor a menor cumplimiento.' })
  por_area!: GrupoReporteRespuesta[];
  @ApiProperty({ type: [GrupoReporteRespuesta], description: 'Ranking, de mayor a menor.' })
  por_sede!: GrupoReporteRespuesta[];
  @ApiProperty({ type: [CursoReporteRespuesta], description: 'Los 5 de RN-REP-04.' })
  cursos_criticos!: CursoReporteRespuesta[];
  @ApiProperty({
    type: [TrabajadorReporteRespuesta],
    description: 'Todos, de menor a mayor cumplimiento (el PDF muestra los 10 primeros).',
  })
  trabajadores!: TrabajadorReporteRespuesta[];
  @ApiPropertyOptional({
    type: CifrasPrivadasRespuesta,
    description: 'Solo si a quien consulta se le ocultan personas en algún curso (RN-SEG-15).',
  })
  privacidad?: CifrasPrivadasRespuesta;
}

// ── «Por curso» y «Certificados y vencimientos» (T-83 #438, P-178 #433) ───────

export class FilaCursoReporteRespuesta {
  @ApiProperty({ format: 'uuid' }) curso_id!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty({ description: 'curso.obligatorio; los demás se muestran «Opcional».' })
  obligatorio!: boolean;
  @ApiProperty() alto_riesgo!: boolean;
  @ApiProperty({
    description: 'Trabajadores no dados de baja con una matrícula no cerrada del curso.',
  })
  inscritos!: number;
  @ApiProperty({
    type: CumplimientoRespuesta,
    description: 'Cumplimiento del curso (RN-REP-04); porcentaje nulo sin asignación obligatoria.',
  })
  avance!: CumplimientoRespuesta;
  @ApiProperty({ description: 'Filas con nota de Calificaciones.' }) evaluaciones!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Con nota ≥ su nota mínima ÷ con nota, entero (RN-CER-07).',
  })
  aprobacion_pct!: number | null;
  @ApiProperty({ nullable: true, type: Number }) nota_promedio!: number | null;
}

export class ReporteCursosRespuesta {
  @ApiProperty({ format: 'date', description: 'Fecha de corte, día de Lima.' })
  fecha_corte!: string;
  @ApiProperty({
    type: [FilaCursoReporteRespuesta],
    description:
      'Primero los obligatorios, de menor a mayor avance; después los demás, por título.',
  })
  cursos!: FilaCursoReporteRespuesta[];
}

export class VencimientosMesRespuesta {
  @ApiProperty({ example: '2026-12', description: 'Mes de vence_en (AAAA-MM).' }) mes!: string;
  @ApiProperty() cantidad!: number;
}

export class ReporteCertificadosRespuesta {
  @ApiProperty({ format: 'date', description: 'Fecha de corte, día de Lima.' })
  fecha_corte!: string;
  @ApiProperty({ description: 'Certificados vigentes, incluidos los por vencer.' })
  vigentes!: number;
  @ApiProperty() por_vencer!: number;
  @ApiProperty() vencidos!: number;
  @ApiProperty({
    type: [VencimientosMesRespuesta],
    description: 'El mes en curso (Lima) y los 11 siguientes; sin vencimientos, 0.',
  })
  por_mes!: VencimientosMesRespuesta[];
  @ApiProperty({ description: 'Vigentes que vencen después del último mes.' }) despues!: number;
}

// ── Envíos programados ───────────────────────────────────────────────────────

export class CrearProgramadoDto {
  @ApiProperty({
    enum: ['avance', 'encuesta', 'calificaciones'],
    description: 'En la etapa 2 solo avance (P-102).',
  })
  @IsIn(['avance', 'encuesta', 'calificaciones'], { message: 'Elige el tipo de reporte.' })
  tipo!: 'avance' | 'encuesta' | 'calificaciones';

  @ApiProperty({ enum: ['semanal', 'mensual'] })
  @IsIn(['semanal', 'mensual'], { message: 'Elige la frecuencia.' })
  frecuencia!: 'semanal' | 'mensual';

  @ApiProperty({ enum: ['pdf', 'excel', 'pdf_excel'] })
  @IsIn(['pdf', 'excel', 'pdf_excel'], { message: 'Elige el formato.' })
  formato!: 'pdf' | 'excel' | 'pdf_excel';

  @ApiProperty({ enum: ['correo', 'whatsapp'] })
  @IsIn(['correo', 'whatsapp'], { message: 'Elige el canal.' })
  canal!: 'correo' | 'whatsapp';

  @ApiProperty({
    type: [String],
    description: '1 a 10 correos, o 1 a 10 celulares de usuarios que aceptaron WhatsApp.',
  })
  @IsArray({ message: 'Agrega al menos un destinatario.' })
  @ArrayMaxSize(50, { message: 'Puedes agregar hasta 10 destinatarios.' })
  @IsString({ each: true, message: 'Cada destinatario debe ser un texto.' })
  @MaxLength(120, { each: true, message: 'Cada destinatario tiene como máximo 120 caracteres.' })
  destinatarios!: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Solo el superadmin: la empresa de la programación (obligatoria para él).',
  })
  @IsOptional()
  @IsUUID('all', { message: 'empresa_id debe ser un identificador válido.' })
  empresa_id?: string;
}

export class ProgramadoRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) empresa_id!: string;
  @ApiProperty({ enum: ['avance'] }) tipo!: string;
  @ApiProperty({ enum: ['semanal', 'mensual'] }) frecuencia!: string;
  @ApiProperty({ enum: ['pdf', 'excel', 'pdf_excel'] }) formato!: string;
  @ApiProperty({ enum: ['correo', 'whatsapp'] }) canal!: string;
  @ApiProperty({ type: [String] }) destinatarios!: string[];
  @ApiProperty({ format: 'date-time', description: 'Próximo lunes o día 1, 08:00 de Lima.' })
  proxima_ejecucion!: string;
  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  ultima_ejecucion!: string | null;
  @ApiProperty({ nullable: true, enum: ['pendiente', 'procesando', 'lista', 'fallida'] })
  ultimo_estado!: string | null;
  @ApiProperty({ format: 'date-time' }) creado_en!: string;
}

export class ListaProgramadosRespuesta {
  @ApiProperty({ type: [ProgramadoRespuesta] }) datos!: ProgramadoRespuesta[];
}

export class FiltroProgramadosDto extends FiltroReporteDto {}
