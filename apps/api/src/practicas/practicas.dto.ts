import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LARGO_NOTA_PRACTICA, MENSAJES_PRACTICA } from '@novit/reglas';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const QUIEN = ['supervisor_y_admin', 'supervisor'] as const;
const VIGENCIA = ['certificado', 'seis_meses'] as const;
const RESULTADO = ['demostrada', 'por_reforzar'] as const;
const ESTADO = ['pendiente', ...RESULTADO] as const;
const FILTRO = ['por_registrar', 'demostradas'] as const;
const FECHA = { type: String, format: 'date', nullable: true } as const;
const FECHA_HORA = { type: String, format: 'date-time', nullable: true } as const;

/** PUT /practicas/configuracion (RN-PRA-02). Los valores permitidos los valida @novit/reglas. */
export class GuardarConfigPracticaDto {
  @ApiProperty({ description: 'Desactivada, ningún trabajador tiene prácticas por demostrar.' })
  @IsBoolean()
  activa: boolean;

  @ApiProperty({
    type: [String],
    example: ['LOTO'],
    description: 'Códigos de curso con lista de pasos (RN-PRA-03).',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  cursos: string[];

  @ApiProperty({ enum: [7, 15, 30, 60] })
  @IsInt()
  plazo_dias: number;

  @ApiProperty({ enum: QUIEN })
  @IsIn(QUIEN)
  quien_registra: (typeof QUIEN)[number];

  @ApiProperty({ enum: [3, 7, 15] })
  @IsInt()
  repeticion_dias: number;

  @ApiProperty({ enum: VIGENCIA })
  @IsIn(VIGENCIA)
  vigencia: (typeof VIGENCIA)[number];

  @ApiProperty({ description: 'Falso: el aviso de los lunes sale solo en la campana.' })
  @IsBoolean()
  avisar_correo: boolean;
}

class CursoConLista {
  @ApiProperty({ example: 'LOTO' }) codigo: string;
  @ApiProperty() titulo: string;
  @ApiProperty({ description: 'Cuántos pasos tiene su lista.' }) pasos: number;
}

export class ConfigPracticaRespuesta extends GuardarConfigPracticaDto {
  @ApiProperty({
    enum: ['empresa', 'aseguradora', 'inicial'],
    description: 'De quién es la configuración vigente (RN-PRA-01).',
  })
  origen: 'empresa' | 'aseguradora' | 'inicial';

  @ApiProperty({
    description: 'Quien consulta edita la general (aseguradora) y no la de su empresa.',
  })
  general: boolean;

  @ApiProperty(FECHA_HORA) actualizado_en: string | null;

  @ApiProperty({ description: 'Empresas con su propia configuración (solo la general).' })
  empresas_con_propia: number;

  @ApiProperty({ type: [CursoConLista] }) cursos_disponibles: CursoConLista[];
}

export class FiltroPracticasDto {
  @ApiPropertyOptional({ description: 'Busca por nombre o apellido.' })
  @IsOptional()
  @IsString({ message: 'Escribe un texto.' })
  @MaxLength(80, { message: 'El texto es demasiado largo.' })
  q?: string;

  @ApiPropertyOptional({
    enum: FILTRO,
    description: 'por_registrar: pendientes y por reforzar. Sin él, todas.',
  })
  @IsOptional()
  @IsIn(FILTRO, { message: 'Elige un estado válido.' })
  estado?: (typeof FILTRO)[number];

  @ApiPropertyOptional({ example: 'LOTO' })
  @IsOptional()
  @IsString({ message: 'Elige un curso válido.' })
  @MaxLength(6, { message: 'Elige un curso válido.' })
  curso?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero.' })
  @Min(1, { message: 'Debe ser 1 o más.' })
  page?: number;
}

class CursoPractica {
  @ApiProperty({ example: 'LOTO' }) codigo: string;
  @ApiProperty() titulo: string;
}

export class FichaPractica {
  @ApiProperty({ format: 'uuid' }) usuario_id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ type: String, nullable: true }) puesto: string | null;
  @ApiProperty({ type: String, nullable: true }) sede: string | null;
  @ApiProperty({ type: CursoPractica }) curso: CursoPractica;
  @ApiProperty({ enum: ESTADO }) estado: (typeof ESTADO)[number];
  @ApiProperty({
    ...FECHA,
    description: 'Último día para demostrarla o para repetirla (RN-PRA-04 y RN-PRA-07).',
  })
  hasta: string | null;
  @ApiProperty() fuera_de_plazo: boolean;
  @ApiProperty({ ...FECHA, description: 'Solo demostrada: último día en que vale.' })
  vigente_hasta: string | null;
  @ApiProperty(FECHA_HORA) registrada_en: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Por qué quien consulta no puede registrarla (RN-PRA-05); null si puede.',
  })
  no_registra: string | null;
}

class CifrasPracticas {
  @ApiProperty() total: number;
  @ApiProperty() demostradas: number;
  @ApiProperty() por_reforzar: number;
  @ApiProperty() pendientes: number;
  @ApiProperty() fuera_de_plazo: number;
  @ApiProperty({ type: Number, nullable: true }) demostrada_pct: number | null;
}

export class ListaPracticasRespuesta {
  @ApiProperty({ type: [FichaPractica] }) datos: FichaPractica[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() por_pagina: number;
  @ApiProperty({ type: CifrasPracticas, description: 'Del curso y la búsqueda, sin el estado.' })
  resumen: CifrasPracticas;
  @ApiProperty({ description: 'Falso si la práctica está desactivada.' }) activa: boolean;
  @ApiProperty({ type: [CursoPractica] }) cursos: CursoPractica[];
  @ApiProperty({ type: [String], description: 'Sedes de los trabajadores a la vista.' })
  sedes: string[];
}

class PasoDeLista {
  @ApiProperty({ example: 'aisla' }) id: string;
  @ApiProperty() titulo: string;
  @ApiProperty() detalle: string;
  @ApiProperty() critico: boolean;
}

class PasoDeRegistro {
  @ApiProperty() id: string;
  @ApiProperty() titulo: string;
  @ApiProperty() critico: boolean;
  @ApiProperty() bien: boolean;
}

class UltimoRegistro {
  @ApiProperty({ enum: RESULTADO }) resultado: (typeof RESULTADO)[number];
  @ApiProperty({ format: 'date-time' }) registrado_en: string;
  @ApiProperty() registrado_por: string;
  @ApiProperty({ type: String, nullable: true }) nota: string | null;
  @ApiProperty({ type: [PasoDeRegistro] }) pasos: PasoDeRegistro[];
}

export class PracticaParaRegistrar extends FichaPractica {
  @ApiProperty({ type: [PasoDeLista] }) pasos: PasoDeLista[];
  @ApiProperty({ type: UltimoRegistro, nullable: true }) ultima: UltimoRegistro | null;
}

class PasoMarcadoDto {
  @ApiProperty({ example: 'aisla' })
  @IsString()
  @MaxLength(40)
  id: string;

  @ApiProperty({ description: 'true: «Lo hizo bien»; false: «A reforzar».' })
  @IsBoolean({ message: MENSAJES_PRACTICA.faltanPasos })
  bien: boolean;
}

/** POST /practicas (RN-PRA-06). */
export class RegistrarPracticaDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  usuario_id: string;

  @ApiProperty({ example: 'LOTO' })
  @IsString()
  @MaxLength(6)
  curso: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'La genera quien registra al abrir la lista; un reintento con la misma no duplica.',
  })
  @IsUUID()
  clave: string;

  @ApiProperty({ type: [PasoMarcadoDto], description: 'Todos los pasos de la lista.' })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PasoMarcadoDto)
  pasos: PasoMarcadoDto[];

  @ApiPropertyOptional({
    maxLength: LARGO_NOTA_PRACTICA,
    description: '«¿Qué debe mejorar?». Solo se guarda si queda por reforzar.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(LARGO_NOTA_PRACTICA, { message: MENSAJES_PRACTICA.nota })
  nota?: string;
}

export class PracticaRegistrada {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nombre: string;
  @ApiProperty({ enum: RESULTADO }) resultado: (typeof RESULTADO)[number];
  @ApiProperty({ description: 'Cuántos pasos tiene la lista.' }) pasos: number;
  @ApiProperty({ type: [String], description: 'Títulos de los pasos «A reforzar».' })
  reforzar: string[];
  @ApiProperty(FECHA) vigente_hasta: string | null;
  @ApiProperty(FECHA) proxima_en: string | null;
}

class SedeReporte extends CifrasPracticas {
  @ApiProperty() empresa: string;
  @ApiProperty() sede: string;
}

class PasoReforzado {
  @ApiProperty() id: string;
  @ApiProperty() titulo: string;
  @ApiProperty() detalle: string;
  @ApiProperty() veces: number;
  @ApiProperty({ description: 'Prácticas por reforzar del periodo.' }) de: number;
}

class CursoReporte extends CifrasPracticas {
  @ApiProperty({ type: CursoPractica }) curso: CursoPractica;
  @ApiProperty({ type: [SedeReporte] }) sedes: SedeReporte[];
  @ApiProperty({ type: PasoReforzado, nullable: true }) mas_reforzado: PasoReforzado | null;
}

export class ReportePracticasRespuesta {
  @ApiProperty({ description: 'Días que cuenta el paso que más se refuerza.' })
  periodo_dias: number;
  @ApiProperty({ description: 'Aseguradora y NOVIT: las sedes son de varias empresas.' })
  varias_empresas: boolean;
  @ApiProperty({ type: [CursoReporte] }) cursos: CursoReporte[];
}

class CursoMiPractica extends CursoPractica {
  @ApiProperty({ format: 'uuid' }) id: string;
}

class PasoMiPractica {
  @ApiProperty() titulo: string;
  @ApiProperty() reforzar: boolean;
}

export class MiPractica {
  @ApiProperty({ type: CursoMiPractica }) curso: CursoMiPractica;
  @ApiProperty({ enum: ESTADO }) estado: (typeof ESTADO)[number];
  @ApiProperty(FECHA) hasta: string | null;
  @ApiProperty() fuera_de_plazo: boolean;
  @ApiProperty(FECHA) vigente_hasta: string | null;
  @ApiProperty({ enum: ['supervisor', 'admin'], description: 'A quién se la muestra (RN-PRA-05).' })
  registra: 'supervisor' | 'admin';
  @ApiProperty({ type: [PasoMiPractica] }) pasos: PasoMiPractica[];
  @ApiProperty({ type: String, nullable: true }) nota: string | null;
  @ApiProperty(FECHA_HORA) registrado_en: string | null;
  @ApiProperty({ type: String, nullable: true }) registrado_por: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) leccion_id: string | null;
}

export class MisPracticasRespuesta {
  @ApiProperty({ type: [MiPractica] }) datos: MiPractica[];
}
