import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LIMITES_EMPRESA, LIMITES_LOGO } from '@novit/reglas';
import { Allow, IsOptional, IsUUID } from 'class-validator';
import {
  AdminEmpresaRespuesta,
  IndicadoresClienteRespuesta,
  PolizaVigenteRespuesta,
} from './clientes.dto.js';

/**
 * PATCH /empresas/{id} (HU-A13, #83): solo la personalización (RN-ORG-06, RN-ORG-07). Los rangos se
 * validan en `validarConfiguracionEmpresa` (@novit/reglas). Cualquier otro campo (colores, logo o
 * nombre de la aseguradora, razón social…) responde 422 «Este campo no está permitido.» y no cambia
 * nada (CP-ORG-08).
 */
export class ConfigurarEmpresaDto {
  @ApiPropertyOptional({
    example: 14.0,
    minimum: LIMITES_EMPRESA.notaMinima,
    maximum: LIMITES_EMPRESA.notaMaxima,
    description:
      'Con un decimal (RN-ORG-06). Se copia en cada matrícula nueva; no cambia la de quien ya está cursando (RN-EVA-04, decisión #21).',
  })
  @Allow()
  nota_minima?: unknown;

  @ApiPropertyOptional({
    example: 12,
    minimum: LIMITES_EMPRESA.vigenciaMinima,
    maximum: LIMITES_EMPRESA.vigenciaMaxima,
    description: 'Meses de vigencia de los certificados nuevos (RN-ORG-06, RN-CER-02).',
  })
  @Allow()
  vigencia_certificado_meses?: unknown;

  @ApiPropertyOptional({
    example: 30,
    minimum: LIMITES_EMPRESA.alertaMinima,
    maximum: LIMITES_EMPRESA.alertaMaxima,
    description:
      'Días antes del vencimiento en que el certificado pasa a por vencer (RN-ORG-06, decisión #26).',
  })
  @Allow()
  alerta_vencimiento_dias?: unknown;

  @ApiPropertyOptional({
    example: 'Andina Segura',
    maxLength: LIMITES_EMPRESA.nombrePortalMaximo,
    nullable: true,
    type: String,
    description:
      'Nombre visible del portal, bajo «Escuela de Prevención». Vacío o null: se muestra la razón social (RN-ORG-07, decisión #42).',
  })
  @Allow()
  nombre_portal?: unknown;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: `Recurso del logo ya subido con POST /recursos/subidas (tipo logo) y confirmado. Se guarda la clave del archivo en empresa.logo_url; null quita el logo. PNG, JPG o WebP, hasta ${LIMITES_LOGO.bytes / 1024 / 1024} MB y de ${LIMITES_LOGO.ladoMinimo} a ${LIMITES_LOGO.ladoMaximo} px por lado (RN-ORG-07, P-117 #216).`,
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido.' })
  logo_recurso_id?: string | null;
}

export class EmpresaConfiguracionRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) aseguradora_id: string;
  @ApiProperty() razon_social: string;
  @ApiProperty({ type: String, nullable: true, description: 'Nulo en un plan de salud (T-172).' })
  ruc: string | null;
  @ApiProperty({
    enum: ['mineria', 'construccion', 'industria', 'servicios', 'otro'],
    nullable: true,
  })
  rubro: string | null;
  @ApiProperty({ enum: ['activa', 'suspendida', 'baja'] }) estado: string;
  @ApiProperty({ nullable: true, type: String }) nombre_portal: string | null;
  @ApiProperty({ description: 'nombre_portal o, si está vacío, la razón social (RN-ORG-07).' })
  nombre_visible: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'URL firmada del logo de la empresa, vence a los 15 minutos (P-117, #216).',
  })
  logo_url: string | null;
  @ApiProperty({ example: 14.0 }) nota_minima: number;
  @ApiProperty({ example: 12 }) vigencia_certificado_meses: number;
  @ApiProperty({ example: 30 }) alerta_vencimiento_dias: number;
}

/** GET /empresas/{id}: configuración y detalle de «Clientes» (HU-S01 #90, P-136 #257, P-156 #320). */
export class EmpresaDetalleRespuesta extends EmpresaConfiguracionRespuesta {
  @ApiProperty({ enum: ['manual', 'emifast', 'lead'] }) origen: string;
  @ApiProperty({ description: 'Fecha de alta.' }) creado_en: string;
  @ApiProperty({
    type: IndicadoresClienteRespuesta,
    description:
      'Los mismos indicadores de la consola; el cumplimiento es el del Tablero (RN-REP-04).',
  })
  indicadores: IndicadoresClienteRespuesta;
  @ApiProperty({
    type: [AdminEmpresaRespuesta],
    description: 'Admins de la empresa con su contacto.',
  })
  admins: AdminEmpresaRespuesta[];
  @ApiProperty({ type: PolizaVigenteRespuesta, nullable: true })
  poliza_vigente: PolizaVigenteRespuesta | null;
  @ApiProperty({
    description:
      '«Nombrar admin»: solo admin de aseguradora y superadmin, y solo si la empresa no tiene un admin_empresa activo o invitado (P-156 #320).',
  })
  puede_nombrar_admin: boolean;
}
