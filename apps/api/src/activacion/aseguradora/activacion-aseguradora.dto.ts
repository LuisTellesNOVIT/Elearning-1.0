import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MAX_INCLUSIONES_POR_ENVIO, MENSAJES_INCLUSION } from '@novit/reglas';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

const ESTADOS_EMPRESA = ['con_sello', 'en_curso', 'sin_arranque'] as const;

/** GET /aseguradora/activacion: filtros «Sin arranque» y «Con sello» (RN-ACT-15). */
export class FiltroActivacionAseguradoraDto {
  @ApiPropertyOptional({
    enum: ESTADOS_EMPRESA,
    description: 'Solo las empresas en ese estado. Los indicadores y la alerta no cambian.',
  })
  @IsOptional()
  @IsIn(ESTADOS_EMPRESA, { message: 'Elige «Sin arranque», «Con sello» o «En curso».' })
  estado?: (typeof ESTADOS_EMPRESA)[number];
}

/** POST /aseguradora/inclusiones/enviar-emifast (RN-ACT-11, P-120 #219, P-149 #295). */
export class EnviarInclusionesDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: MAX_INCLUSIONES_POR_ENVIO,
    description: 'solicitud_acceso.id de las inclusiones pendientes seleccionadas.',
  })
  @IsArray({ message: MENSAJES_INCLUSION.sinSeleccion })
  @ArrayMinSize(1, { message: MENSAJES_INCLUSION.sinSeleccion })
  @ArrayMaxSize(MAX_INCLUSIONES_POR_ENVIO, { message: MENSAJES_INCLUSION.demasiadas })
  @ArrayUnique({ message: 'Hay inclusiones repetidas.' })
  @IsUUID('all', { each: true, message: 'Debe ser un identificador válido.' })
  ids!: string[];
}

/** POST /aseguradora/inclusiones/{id}/descartar (RN-ACT-11, P-120 #219, P-149 #295). */
export class DescartarInclusionDto {
  @ApiProperty({ minLength: 3, maxLength: 200, example: 'No renovará con FeSeguros' })
  @IsString({ message: MENSAJES_INCLUSION.motivo })
  motivo!: string;
}

export class AseguradoraResumenRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'FeSeguros' }) nombre!: string;
}

export class IndicadoresActivacionRespuesta {
  @ApiProperty({ example: 42, description: 'Empresas con póliza SCTR vigente hoy.' })
  empresas_con_poliza!: number;
  @ApiProperty({ example: 3, description: 'De ellas, pólizas emitidas en los últimos 7 días.' })
  emitidas_semana!: number;
  @ApiProperty({
    example: 3186,
    description:
      'Suma de poliza_sctr.trabajadores_planilla de las pólizas vigentes (decisión #34).',
  })
  pre_matriculados!: number;
  @ApiProperty({ example: 2039, description: 'Activados o en charla (RN-ACT-13).' })
  activados!: number;
  @ApiProperty({ example: 64, description: 'activados ÷ pre_matriculados × 100, entero.' })
  porcentaje!: number;
  @ApiProperty({ example: 17, description: 'Empresas con el sello otorgado (RN-ACT-14).' })
  empresas_con_sello!: number;
}

export class InclusionRespuesta {
  @ApiProperty({ format: 'uuid', description: 'solicitud_acceso.id' }) id!: string;
  @ApiProperty({ enum: ['pendiente', 'enviada_emifast'] }) estado!: string;
  @ApiProperty({ format: 'uuid' }) empresa_id!: string;
  @ApiProperty({ example: 'Empresa Andina S.A.C.' }) empresa!: string;
  @ApiProperty({ example: '20512345671' }) ruc!: string;
  @ApiProperty({ type: AseguradoraResumenRespuesta }) aseguradora!: AseguradoraResumenRespuesta;
  @ApiProperty({ enum: ['dni', 'ce', 'pasaporte'] }) tipo_documento!: string;
  @ApiProperty({ example: '70123456' }) nro_documento!: string;
  @ApiProperty({ example: 'Carla' }) nombres!: string;
  @ApiProperty({ example: 'Rojas' }) apellido_paterno!: string;
  @ApiProperty({ type: String, nullable: true, example: 'Vega' }) apellido_materno!: string | null;
  @ApiProperty({ example: 'Operaria' }) cargo!: string;
  @ApiProperty({ example: 'Planta Lima' }) sede!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) aprobada_en!: string | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Cuándo se envió a Emifast; null si sigue pendiente.',
  })
  enviada_en!: string | null;
}

export class ContactoEmpresaRespuesta {
  @ApiProperty({ example: 'María Fuentes' }) nombre!: string;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '987654321' }) celular!: string | null;
}

export class PolizaEmpresaRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'SCTR-2026-004512' }) numero!: string;
  @ApiProperty({
    format: 'date',
    description: 'emitida_en o, si Emifast no la envió, vigencia_desde (decisión #41).',
  })
  emitida_en!: string;
  @ApiProperty({ example: 9 }) dias_desde_emision!: number;
}

export class EmpresaActivacionRespuesta {
  @ApiProperty({ format: 'uuid' }) empresa_id!: string;
  @ApiProperty({ example: 'Empresa Andina S.A.C.' }) razon_social!: string;
  @ApiProperty({ example: '20512345671' }) ruc!: string;
  @ApiProperty({ type: AseguradoraResumenRespuesta }) aseguradora!: AseguradoraResumenRespuesta;
  @ApiProperty({ type: PolizaEmpresaRespuesta }) poliza!: PolizaEmpresaRespuesta;
  @ApiProperty({ example: 40, description: 'Denominador (poliza_sctr.trabajadores_planilla).' })
  trabajadores_planilla!: number;
  @ApiProperty({ example: 26 }) activados!: number;
  @ApiProperty({ example: 64, description: 'RN-ACT-13.' }) porcentaje!: number;
  @ApiProperty({ example: 3, description: 'Inclusiones pendientes o enviadas a Emifast.' })
  fuera_de_planilla!: number;
  @ApiProperty({ enum: ESTADOS_EMPRESA }) estado!: string;
  @ApiProperty({
    type: ContactoEmpresaRespuesta,
    nullable: true,
    description: 'Admin de la empresa.',
  })
  contacto!: ContactoEmpresaRespuesta | null;
  @ApiProperty({ description: '¿Tiene enlace de activación (para «Reenviar kit»)?' })
  tiene_enlace!: boolean;
}

export class ActivacionAseguradoraRespuesta {
  @ApiProperty({ format: 'date', description: 'Fecha de Lima del cálculo.' }) fecha_corte!: string;
  @ApiProperty({ enum: ['aseguradora', 'todo'] }) alcance!: string;
  @ApiProperty({ type: IndicadoresActivacionRespuesta })
  indicadores!: IndicadoresActivacionRespuesta;
  @ApiProperty({ type: [InclusionRespuesta], description: 'Fuera de planilla (RN-ACT-11).' })
  inclusiones!: InclusionRespuesta[];
  @ApiProperty({ type: [EmpresaActivacionRespuesta] }) empresas!: EmpresaActivacionRespuesta[];
}

export class InclusionDescartadaRespuesta {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['descartado'] }) estado!: string;
}

export class KitReenviadoRespuesta {
  @ApiProperty({ example: 1, description: 'Admins de la empresa que recibirán el correo.' })
  destinatarios!: number;
  @ApiProperty({ example: 'Kit de arranque reenviado por correo a María Fuentes.' })
  mensaje!: string;
}
