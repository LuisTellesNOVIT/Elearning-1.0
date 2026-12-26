import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

const UUID_VALIDO = { message: 'Debe ser un identificador válido.' };

export class FiltroTableroDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Admin de aseguradora y superadmin: una empresa de su alcance. Sin él consolidan todas (P-99). Fuera del alcance responde 404.',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  empresa_id?: string;
}

/** Cumplimiento de RN-REP-04: pares trabajador–curso obligatorio que cumplen ÷ asignados. */
export class CumplimientoRespuesta {
  @ApiProperty({ example: 120, description: 'Pares trabajador–curso obligatorio asignados.' })
  asignados: number;
  @ApiProperty({ example: 103, description: 'Con certificado vigente o por vencer.' })
  cumplen: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 86,
    description: 'Entero de 0 a 100; null sin asignados.',
  })
  porcentaje: number | null;
}

export class TrabajadoresAlDiaRespuesta {
  @ApiProperty({ example: 48, description: 'Trabajadores activos con algún curso obligatorio.' })
  trabajadores: number;
  @ApiProperty({
    example: 40,
    description:
      'Sin cursos obligatorios en Vencido o Desaprobado ni con la fecha límite pasada sin aprobar.',
  })
  al_dia: number;
}

export class VencimientosRespuesta {
  @ApiProperty({ example: 14, description: 'Pares trabajador–curso en «Vencido» (RN-CER-04).' })
  vencidos: number;
  @ApiProperty({ example: 14, description: 'Pares trabajador–curso en «Por vencer».' })
  por_vencer: number;
}

/** Usuarios de las empresas del alcance (T-169 #617; la definición de «activo» de P-127). */
export class UsuariosTableroRespuesta {
  @ApiProperty({ example: 165, description: 'No dados de baja, como en Clientes (P-127).' })
  activos: number;
  @ApiProperty({ example: 140, description: 'De ellos, los que ya activaron su cuenta.' })
  con_cuenta: number;
  @ApiProperty({ example: 22, description: 'De ellos, pre-matriculados e invitados.' })
  por_activar: number;
  @ApiProperty({ example: 3 }) bloqueados: number;
  @ApiProperty({ example: 60, description: 'De ellos, los que ingresaron en los últimos 7 días.' })
  ingreso_7d: number;
  @ApiProperty({ example: 98, description: 'De ellos, los que ingresaron en los últimos 30 días.' })
  ingreso_30d: number;
}

/** Cursos aprobados en el mes de la fecha de corte y en el anterior (T-169 #617). */
export class AprobacionesTableroRespuesta {
  @ApiProperty({ example: 34, description: 'Certificados emitidos en el mes, sin los revocados.' })
  mes: number;
  @ApiProperty({ example: 21 }) mes_anterior: number;
  @ApiProperty({ example: 12.5, description: 'Horas de los cursos aprobados en el mes.' })
  horas_mes: number;
}

export class EmpresaTableroRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Empresa Andina S.A.C.' }) razon_social: string;
}

export class SedeTableroRespuesta extends CumplimientoRespuesta {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Null: sin sede.' })
  sede_id: string | null;
  @ApiProperty({ example: 'Planta Lima', description: '«Sin sede» si el trabajador no tiene.' })
  nombre: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  empresa_id: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'Empresa Andina S.A.C.' })
  empresa: string | null;
  @ApiProperty({ type: TrabajadoresAlDiaRespuesta }) trabajadores: TrabajadoresAlDiaRespuesta;
  @ApiProperty({ type: VencimientosRespuesta }) vencimientos: VencimientosRespuesta;
}

export class CursoCriticoRespuesta extends CumplimientoRespuesta {
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty({ example: 'Trabajos en altura' }) titulo: string;
  @ApiProperty() alto_riesgo: boolean;
}

/** Cumplimiento de una empresa del consolidado (T-69 #410): la tabla del Tablero de la consola. */
export class EmpresaCumplimientoRespuesta extends CumplimientoRespuesta {
  @ApiProperty({ format: 'uuid' }) empresa_id: string;
  @ApiProperty({ example: 'Empresa Andina S.A.C.' }) razon_social: string;
  @ApiProperty({ type: TrabajadoresAlDiaRespuesta }) trabajadores: TrabajadoresAlDiaRespuesta;
  @ApiProperty({ type: VencimientosRespuesta }) vencimientos: VencimientosRespuesta;
  @ApiProperty({ type: UsuariosTableroRespuesta }) usuarios: UsuariosTableroRespuesta;
}

/** GET /tablero (HU-A01, #71): indicadores de RN-REP-04 en el alcance del usuario. */
export class TableroRespuesta {
  @ApiProperty({
    example: '2026-12-04',
    description: 'Fecha de corte: hoy en Lima. Los indicadores son una foto a esta fecha.',
  })
  fecha_corte: string;

  @ApiProperty({
    enum: ['sede', 'empresa', 'aseguradora', 'todo'],
    description: 'Alcance con el que se calcularon (RN-SEG-08).',
  })
  alcance: string;

  @ApiProperty({
    type: EmpresaTableroRespuesta,
    nullable: true,
    description: 'Empresa del tablero; null cuando consolida varias (AA o SA sin empresa_id).',
  })
  empresa: EmpresaTableroRespuesta | null;

  @ApiProperty({ type: UsuariosTableroRespuesta }) usuarios: UsuariosTableroRespuesta;
  @ApiProperty({ type: AprobacionesTableroRespuesta }) aprobaciones: AprobacionesTableroRespuesta;
  @ApiProperty({ type: CumplimientoRespuesta }) cumplimiento: CumplimientoRespuesta;
  @ApiProperty({ type: TrabajadoresAlDiaRespuesta }) trabajadores: TrabajadoresAlDiaRespuesta;
  @ApiProperty({ type: VencimientosRespuesta }) vencimientos: VencimientosRespuesta;

  @ApiProperty({
    type: [SedeTableroRespuesta],
    description: 'Avance por sede (usuario.sede_id), de mayor a menor cumplimiento.',
  })
  por_sede: SedeTableroRespuesta[];

  @ApiProperty({
    type: [CursoCriticoRespuesta],
    description:
      'Los 5 cursos obligatorios con menor cumplimiento; ante empate, primero los de alto riesgo.',
  })
  cursos_criticos: CursoCriticoRespuesta[];

  @ApiProperty({
    type: [EmpresaCumplimientoRespuesta],
    description:
      'Solo en el consolidado (AA o SA sin empresa_id; vacío en los demás): cada empresa del alcance con su cumplimiento, de mayor a menor; las que no tienen cursos obligatorios asignados van al final (T-69 #410).',
  })
  por_empresa: EmpresaCumplimientoRespuesta[];
}
